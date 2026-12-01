#!/usr/bin/env node
/**
 * สถานะโหลด + หน้าไม่พบ (inbox 2026-12-01-final-qa-r5 ข้อ 3) — browser จริง (playwright-core)
 *   1) สถานะ HTTP: หน้าจริงตอบ 200 · ticker/slug/path ที่ไม่มีจริงตอบ 404 (เดิม /stock/ZZZZ, /insights/<ไม่มี> ตอบ 200 เพราะ app/loading.tsx ที่ root)
 *      หน้า 404 มี h1 ตัวเดียว ("ไม่พบหน้านี้") และลิงก์กลับ
 *   2) โหลดตรง (เปิด URL ใหม่) และกดลิงก์ภายในเว็บ (client navigation — ตอนนี้ skeleton จาก loading.tsx โผล่):
 *      วัดเวลาจนโครงหน้า (.page-loading / .sk) หายและเนื้อหาจริง (h1) ขึ้น ต้องไม่เกิน --limit วินาที (ค่าเริ่มต้น 8)
 *      · h1 ของหน้า (นอกเนื้อหา markdown รายงาน .md) ต้องมีตัวเดียว · h1 ในเนื้อหา markdown นับแยกเป็นคำเตือน (QA r5 ข้อ 2 ดูแลอยู่)
 *   3) --db-down: เซิร์ฟเวอร์ที่ชี้ DB ไปที่ที่ไม่ตอบ (สำเนา scratch เท่านั้น ไม่แตะข้อมูลจริง) → ทุกหน้าต้องจบที่ข้อความบอกสถานะ
 *      (หน้า "โหลดข้อมูลไม่สำเร็จ" ของ app/error.tsx หรือหน้าที่มีเนื้อหา/ข้อความว่าง) ภายในเวลา ไม่ค้างที่ skeleton ไม่เป็นหน้าเปล่า
 * สถานะ: guest (?_preview=) + login (cookie ทดสอบบัญชี .invalid — scripts/test-web-lib.mjs)
 *
 * ใช้: node scripts/test-loading.mjs --base http://localhost:3100 [--limit 8] [--db-down] [--states guest,member] [--shots outbox/<dir>]
 * exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import path from "node:path";
import { chromium } from "playwright-core";
import { ROOT, baseUrl, redact, withTok, browserPath, memberCookie, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const LIMIT = Number(opt("limit", "8")) * 1000;
const DB_DOWN = args.includes("--db-down");
const SHOTS = opt("shots", null);

process.on("unhandledRejection", (e) => {
  console.error(redact(String(e?.message || e)).slice(0, 300));
  process.exit(2);
});

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}

const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
  console.log(`${cond ? "ok  " : "FAIL"} ${redact(msg)}`);
};

// หน้าจริง (14 หน้าของ test-responsive · insight เลือกจากหน้า /insights ตอนรัน) — admin ไม่ใส่ (คนทั่วไปได้ 404 โดยตั้งใจ)
const REAL = ["/", "/stocks", "/stock/NVDA", "/track-record", "/insights", "/research/ai-financing-web", "/watchlist", "/best-price", "/request", "/connect", "/donate", "/methodology"];
const MISSING = ["/stock/ZZZZ", "/stock/zzzz-not-a-ticker", "/insights/no-such-slug", "/random-path", "/stocks/foo/bar", "/research/no-such-report"];

const browser = await chromium.launch({ executablePath: exe, headless: true });
const MEMBER = await memberCookie(BASE);

async function context(state, width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await blockAccessLog(ctx);
  if (state === "member" && MEMBER) await ctx.addCookies([MEMBER]);
  return ctx;
}
const url = (state, p) => BASE + (state === "guest" ? withTok(p) : p);

/** รอจน skeleton หายและมี h1 ที่มองเห็น — คืนเวลา ms หรือ null ถ้าเกินเวลา */
async function settle(page, t0) {
  try {
    await page.waitForFunction(
      () => {
        const vis = (el) => {
          const b = el.getBoundingClientRect();
          return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== "hidden";
        };
        const sk = [...document.querySelectorAll(".page-loading, .sk")].some(vis);
        const h1 = [...document.querySelectorAll("main h1")].some((h) => vis(h) && h.textContent.trim());
        return !sk && h1;
      },
      null,
      { timeout: LIMIT, polling: 50 }
    );
    return Date.now() - t0;
  } catch {
    return null;
  }
}

/** h1 ของหน้า (นอก markdown) + h1 ใน markdown + มีข้อความบนหน้าไหม */
const pageInfo = (page) =>
  page.evaluate(() => {
    const h1 = [...document.querySelectorAll("h1")];
    return {
      h1: h1.filter((h) => !h.closest(".md")).map((h) => h.textContent.trim().slice(0, 40)),
      mdH1: h1.filter((h) => h.closest(".md")).length,
      text: (document.querySelector("main")?.innerText || "").trim().length,
      error: !!document.querySelector(".st-page[role='alert']"),
      notFound: /ไม่พบหน้านี้/.test(document.querySelector("main h1")?.textContent || ""),
      skeleton: !!document.querySelector(".page-loading"),
    };
  });

let fatal = false;
try {
  // insight จริงตัวแรกจากหน้ารายการ (ไม่เดา slug) — โหมด DB ล่มใช้ slug ปลอม (ยังต้องจบที่ข้อความสถานะ)
  {
    const ctx = await context("guest");
    const page = await ctx.newPage();
    const r = await page.goto(url("guest", "/insights"), { waitUntil: "networkidle", timeout: 120000 }).catch(() => null);
    if (!r) {
      console.error("เปิดเว็บไม่ได้");
      process.exit(2);
    }
    const href = await page.$eval(".ins-card-title a", (a) => a.getAttribute("href")).catch(() => null);
    REAL.splice(5, 0, href ?? "/insights/any-slug-db-down");
    await ctx.close();
  }

  for (const state of opt("states", "guest,member").split(",")) {
    if (state === "member" && !MEMBER) {
      console.log("skip login: ไม่มี AUTH_SECRET");
      continue;
    }
    // ---- 1) สถานะ HTTP + หน้า 404 ----
    if (!DB_DOWN) {
      for (const p of MISSING) {
        const ctx = await context(state);
        const page = await ctx.newPage();
        const r = await page.goto(url(state, p), { waitUntil: "networkidle", timeout: 120000 });
        await settle(page, Date.now());
        const info = await pageInfo(page);
        check(r.status() === 404, `${p} [${state}] ตอบ ${r.status()} (ต้อง 404)`);
        check(info.notFound && info.h1.length === 1, `${p} [${state}] หน้า not-found h1 ${info.h1.length} ตัว "${info.h1[0] ?? ""}"`);
        check(!info.skeleton, `${p} [${state}] ไม่มี skeleton ค้าง`);
        await ctx.close();
      }
    }

    // ---- 2) โหลดตรง ----
    for (const p of REAL) {
      const ctx = await context(state);
      const page = await ctx.newPage();
      const t0 = Date.now();
      const r = await page.goto(url(state, p), { waitUntil: "commit", timeout: 120000 });
      const ms = await settle(page, t0);
      const info = await pageInfo(page);
      if (!DB_DOWN) check(r.status() === 200, `${p} [${state}] ตอบ ${r.status()} (ต้อง 200)`);
      check(ms !== null, `${p} [${state}] โหลดตรง: skeleton หาย + h1 ขึ้นใน ${ms ?? `>${LIMIT}`}ms`);
      check(info.h1.length === 1, `${p} [${state}] h1 ของหน้า ${info.h1.length} ตัว`);
      if (info.mdH1) console.log(`warn ${p} [${state}] h1 ในเนื้อหา markdown ${info.mdH1} ตัว (ข้อ 2)`);
      check(info.text > 40, `${p} [${state}] มีข้อความบนหน้า (${info.text} ตัวอักษร)`);
      if (DB_DOWN) console.log(`     ${p} [${state}] ${info.error ? "หน้าโหลดไม่สำเร็จ" : "แสดงหน้า (ส่วนที่อ่าน DB ไม่ได้เป็นข้อความว่าง)"} · "${info.h1[0] ?? ""}"`);
      await ctx.close();
    }

    // ---- 2b) กดลิงก์ภายใน (client navigation จากหน้าแรก) ----
    {
      const ctx = await context(state);
      const page = await ctx.newPage();
      await page.goto(url(state, "/donate"), { waitUntil: "networkidle", timeout: 120000 });
      for (const p of [...REAL, ...(DB_DOWN ? [] : ["/stock/ZZZZ"])]) {
        const t0 = Date.now();
        // router ของ Next (app router เปิดไว้ที่ window.next.router) = เหมือนกด <Link>
        const pushed = await page.evaluate((to) => {
          if (!window.next?.router) return false;
          window.next.router.push(to);
          return true;
        }, p);
        if (!pushed) {
          check(false, `client navigation ใช้ไม่ได้ (ไม่มี window.next.router)`);
          break;
        }
        await page.waitForURL((u) => u.pathname === p.split("?")[0], { timeout: LIMIT }).catch(() => {});
        const ms = await settle(page, t0);
        const info = await pageInfo(page);
        check(ms !== null, `→ ${p} [${state}] กดลิงก์: skeleton หาย + h1 ขึ้นใน ${ms ?? `>${LIMIT}`}ms`);
        if (p === "/stock/ZZZZ") check(info.notFound, `→ ${p} [${state}] กดลิงก์ไปหุ้นที่ไม่มี: หน้า not-found`);
        else check(info.h1.length === 1 && !info.notFound, `→ ${p} [${state}] h1 ${info.h1.length} ตัว "${info.h1[0] ?? ""}"`);
      }
      await ctx.close();
    }
  }

  // ---- ภาพหน้า 404 (390/768) ----
  if (SHOTS && !DB_DOWN) {
    for (const w of [390, 768]) {
      const ctx = await context("guest", w);
      const page = await ctx.newPage();
      await page.goto(url("guest", "/stock/ZZZZ"), { waitUntil: "networkidle", timeout: 120000 });
      const f = path.join(ROOT, SHOTS, `not-found-${w}.png`);
      await page.screenshot({ path: f, fullPage: true });
      console.log(`shot ${path.relative(ROOT, f)}`);
      await ctx.close();
    }
  }
  if (SHOTS && DB_DOWN) {
    for (const w of [390, 768]) {
      const ctx = await context("guest", w);
      const page = await ctx.newPage();
      await page.goto(url("guest", "/stocks"), { waitUntil: "networkidle", timeout: 120000 });
      await settle(page, Date.now());
      const f = path.join(ROOT, SHOTS, `db-down-stocks-${w}.png`);
      await page.screenshot({ path: f, fullPage: true });
      console.log(`shot ${path.relative(ROOT, f)}`);
      await ctx.close();
    }
  }
} catch (e) {
  console.error(redact(String(e?.message || e)).slice(0, 300));
  fatal = true;
} finally {
  await browser.close();
}
console.log(`\n${failures.length ? `ไม่ผ่าน ${failures.length} ข้อ` : "ผ่านทั้งหมด"}`);
process.exit(fatal ? 2 : failures.length ? 1 : 0);
