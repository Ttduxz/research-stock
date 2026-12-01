#!/usr/bin/env node
/**
 * วัดเวลา skeleton หน้าแรก (inbox 2026-12-01-polish-r6 ข้อ 2) — browser จริง (playwright-core) บน production build
 *   โหลดตรง: เปิด URL ใหม่ N ครั้ง (ครั้งแรก = ตอนเซิร์ฟเวอร์เพิ่งสตาร์ต ถ้าสั่งรันทันทีหลัง start)
 *   client nav: เปิด /stocks ก่อนแล้วกดโลโก้/ลิงก์ "/" ในเมนู N ครั้ง
 *   ต่อครั้ง: เวลาที่ .page-loading โผล่ครั้งแรก → หายไป (ms นับจากเริ่ม navigate) · เนื้อหาจริง (h1) ขึ้นเมื่อไหร่ · โผล่หรือไม่ · ค้างเกิน --limit หรือไม่
 * ใช้: node scripts/measure-home-skeleton.mjs --base http://localhost:3100 [--n 20] [--states guest,member] [--limit 0.5]
 * exit 0 = ทุกครั้งหาย · 1 = มีครั้งที่ค้าง/ไม่มีเนื้อหา · 2 = ตั้งค่าไม่ได้ · ไม่พิมพ์ token
 */
import { chromium } from "playwright-core";
import { baseUrl, redact, withTok, browserPath, memberCookie, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const N = Number(opt("n", "20"));
const STATES = opt("states", "guest,member").split(",");
const LIMIT = Number(opt("limit", "0.5")) * 1000;

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}

// ติดตามใน browser: เวลา skeleton โผล่/หาย และ h1 จริงขึ้น (performance.now() นับจากเริ่ม navigation)
const tracker = () => {
  const t = (window.__sk = { shown: null, gone: null, h1: null, ever: false });
  const check = () => {
    const now = performance.now();
    const sk = document.querySelector(".page-loading");
    if (sk && t.shown === null) t.shown = now;
    if (sk) t.ever = true;
    if (!sk && t.shown !== null && t.gone === null) t.gone = now;
    if (!sk && t.h1 === null && document.querySelector("main h1, h1")) t.h1 = now;
  };
  new MutationObserver(check).observe(document, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", check);
  window.addEventListener("load", check);
};

const stat = (xs) => {
  if (!xs.length) return "-";
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return `min ${Math.round(s[0])} · เฉลี่ย ${Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)} · p50 ${Math.round(q(0.5))} · สูงสุด ${Math.round(s[s.length - 1])} ms`;
};

const browser = await chromium.launch({ executablePath: exe, headless: true });
const MEMBER = STATES.includes("member") ? await memberCookie(BASE) : null;
let bad = 0;
try {
  for (const state of STATES) {
    if (state === "member" && !MEMBER) continue;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    await blockAccessLog(ctx);
    if (state === "member") await ctx.addCookies([MEMBER]);
    await ctx.addInitScript(tracker);
    const url = BASE + (state === "guest" ? withTok("/") : "/");
    const direct = [];
    for (let i = 0; i < N; i++) {
      const page = await ctx.newPage();
      const t0 = Date.now();
      await page.goto(url, { waitUntil: "load", timeout: 60000 }).catch(() => {});
      await page.waitForSelector("h1", { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => ({ ...window.__sk, still: !!document.querySelector(".page-loading"), h1: !!document.querySelector("h1") }));
      direct.push({ ...r, wall: Date.now() - t0 });
      await page.close();
    }
    const nav = [];
    for (let i = 0; i < N; i++) {
      const page = await ctx.newPage();
      await page.goto(BASE + (state === "guest" ? withTok("/stocks") : "/stocks"), { waitUntil: "load", timeout: 60000 }).catch(() => {});
      await page.waitForSelector("h1", { timeout: 20000 }).catch(() => {});
      await page.evaluate(() => { Object.assign(window.__sk, { shown: null, gone: null, h1: null, ever: false }); });
      const link = page.locator('header a[href="/"], nav a[href="/"]').first();
      if (!(await link.count())) { nav.push({ missing: true }); await page.close(); continue; }
      await link.click();
      await page.waitForFunction(() => location.pathname === "/", null, { timeout: 20000 }).catch(() => {});
      await page.waitForSelector(".hp-hero, main h1", { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const t = window.__sk;
        return { ever: t.ever, shown: t.shown, gone: t.gone, still: !!document.querySelector(".page-loading"), h1: !!document.querySelector("h1") };
      });
      nav.push(r);
      await page.close();
    }
    const rep = (name, rows) => {
      const ok = rows.filter((r) => !r.missing);
      const shown = ok.filter((r) => r.ever);
      const dur = shown.filter((r) => r.gone !== null).map((r) => r.gone - r.shown);
      const stuck = ok.filter((r) => r.still || !r.h1).length;
      const slow = dur.filter((d) => d > LIMIT).length;
      bad += stuck;
      console.log(
        `${state} ${name}: ${ok.length}/${rows.length} ครั้ง · เห็น skeleton ${shown.length} · ค้าง/ไม่มีเนื้อหา ${stuck} · นาน >${LIMIT} ms ${slow}\n  ช่วง skeleton: ${stat(dur)}` +
          (name === "โหลดตรง" ? `\n  ครั้งแรก: ${rows[0].ever ? Math.round((rows[0].gone ?? 0) - rows[0].shown) + " ms" : "ไม่เห็น"} · ครั้งที่ 2-${rows.length}: ${stat(dur.slice(rows[0].ever ? 1 : 0))}` : "")
      );
    };
    rep("โหลดตรง", direct);
    rep("กดลิงก์ในเว็บ", nav);
    await ctx.close();
  }
} catch (e) {
  console.error(redact(String(e?.message || e)).slice(0, 300));
  process.exit(2);
} finally {
  await browser.close();
}
process.exit(bad ? 1 : 0);
