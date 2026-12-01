#!/usr/bin/env node
/**
 * หน้า /login ตอนยังไม่ login (inbox 2026-12-01-final-qa-r5 ข้อ 6) — browser ใหม่ ไม่มี cookie ไม่มี ?_preview
 *   1) /login ตอบ 200 อยู่ที่ /login (ไม่เด้ง) · h1 หน้าละ 1 ตัว · ส่วนตาม brief ครบ (hero, ปุ่ม Google, สิ่งที่สมาชิกเปิดดูได้, ผลตรวจ, วิธีทำงาน)
 *      ไม่มีลิงก์ในเนื้อหาไปหน้าที่ต้อง login (จะเด้งกลับมาหน้านี้)
 *   2) ทุกความกว้าง 1440 1280 1024 768 390 360 + สุ่ม N ค่า 320–1600 (seed คงที่): ไม่ล้นแนวนอน · ปุ่ม Google เห็นทั้งปุ่มในจอแรก สูง ≥ 44px
 *      · ข้อความไม่เล็กกว่า 12px · ไม่มี console error
 *   3) ปุ่ม Google พาเข้า flow OAuth จริง: กดแล้วคำขอถัดไปต้องไป accounts.google.com พร้อม response_type=code,
 *      client_id (ไม่พิมพ์ค่า), redirect_uri = <base>/api/auth/callback/google, state/PKCE — คำขอไป Google ถูกตัดทิ้งในเทส (ไม่ login จริง)
 *   4) callbackUrl: หน้าที่ต้อง login (/stocks) → /login?callbackUrl=/stocks · callbackUrl ภายนอก (//evil) ไม่ถูกส่งต่อเป็น redirectTo
 *   5) login แล้วเข้า /login → กลับหน้าแรก (ตั้งใจ) — cookie ทดสอบบัญชี .invalid (scripts/test-web-lib.mjs)
 *
 * ใช้: node scripts/test-login-loggedout.mjs --base http://localhost:3100 [--seed 20261201] [--random 10] [--shots outbox/<dir>]
 * exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ROOT, baseUrl, browserPath, memberCookie, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
let seed = Number(opt("seed", "20261201"));
const N_RANDOM = Number(opt("random", "10"));
const SHOTS = opt("shots", null);
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const WIDTHS = [1440, 1280, 1024, 768, 390, 360, ...Array.from({ length: N_RANDOM }, () => 320 + Math.floor(rnd() * 1281))];

const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
  console.log(`${cond ? "ok  " : "FAIL"} ${msg}`);
};

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
console.log(`base=${BASE} ความกว้าง: ${WIDTHS.join(", ")}`);
const browser = await chromium.launch({ executablePath: exe, headless: true });

/** context ใหม่ ไม่มี cookie — คำขอไป Google ถูกตัดทิ้งและเก็บ URL ไว้ตรวจ */
async function fresh(width, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await blockAccessLog(ctx);
  const google = [];
  await ctx.route(/^https:\/\/accounts\.google\.com\//, (route) => {
    google.push(route.request().url());
    return route.abort();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon\.ico/.test(m.location()?.url ?? "")) errors.push(m.text().slice(0, 160));
  });
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  return { ctx, page, google, errors };
}

try {
  // ---- 1 + 2: หน้า + responsive ----
  for (const w of WIDTHS) {
    const { ctx, page, errors } = await fresh(w);
    const r = await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 180000 });
    const where = `@${w}`;
    const cookiesBefore = (await ctx.cookies()).filter((c) => /session-token/.test(c.name)).length;
    const m = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const over = [];
      for (const el of document.querySelectorAll("body *")) {
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        let p = el.parentElement, scroller = false;
        while (p && p !== document.body) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === "auto" || ox === "scroll" || ox === "hidden") { scroller = true; break; }
          p = p.parentElement;
        }
        if (!scroller && (b.right > vw + 1 || b.left < -1)) over.push(el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""));
      }
      const small = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n; (n = walker.nextNode()); ) {
        const el = n.parentElement;
        if (!n.textContent.trim() || !el || el.closest("[aria-hidden=true], .sr-only, .visually-hidden")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || !el.getClientRects().length) continue;
        if (parseFloat(cs.fontSize) < 12) small.push(`${el.tagName.toLowerCase()}:${cs.fontSize}:${n.textContent.trim().slice(0, 20)}`);
      }
      const btn = document.querySelector(".lg-cta button[type=submit]");
      const bb = btn?.getBoundingClientRect();
      const main = document.querySelector("main") ?? document.body;
      const gated = [...main.querySelectorAll("a[href^='/']")]
        .map((a) => a.getAttribute("href"))
        .filter((h) => !/^\/(login|api\/auth|methodology|#)/.test(h) && !h.startsWith("/#"));
      return {
        docOver: document.documentElement.scrollWidth - vw,
        over: over.slice(0, 5),
        small: small.slice(0, 5),
        h1: document.querySelectorAll("h1").length,
        sections: [".lg-hero", ".lg-cta", ".lg-access", "#record", "#how"].filter((s) => !document.querySelector(s)),
        btnText: btn?.textContent?.trim() ?? "",
        btn: bb ? { top: bb.top, bottom: bb.bottom, left: bb.left, right: bb.right, h: bb.height } : null,
        vh: window.innerHeight,
        vw,
        gated,
      };
    });
    check(r.status() === 200 && new URL(page.url()).pathname === "/login", `${where} /login ตอบ 200 ไม่เด้ง (${r.status()} ${new URL(page.url()).pathname})`);
    check(cookiesBefore === 0, `${where} ไม่มี session cookie`);
    check(m.docOver <= 0 && m.over.length === 0, `${where} ไม่ล้นแนวนอน (เกิน ${m.docOver}px${m.over.length ? ` · ${m.over.join(", ")}` : ""})`);
    check(m.small.length === 0, `${where} ตัวอักษร ≥ 12px${m.small.length ? ` (${m.small.join(" | ")})` : ""}`);
    check(m.h1 === 1, `${where} h1 = 1 (${m.h1})`);
    check(m.sections.length === 0, `${where} ส่วนตาม brief ครบ${m.sections.length ? ` (ขาด ${m.sections.join(", ")})` : ""}`);
    check(
      !!m.btn && /Google/i.test(m.btnText) && m.btn.h >= 44 && m.btn.top >= 0 && m.btn.bottom <= m.vh && m.btn.left >= 0 && m.btn.right <= m.vw,
      `${where} ปุ่ม Google เห็นทั้งปุ่มในจอแรก สูง ≥44px (${m.btn ? `${Math.round(m.btn.h)}px y=${Math.round(m.btn.top)}–${Math.round(m.btn.bottom)}/${m.vh}` : "ไม่พบ"})`,
    );
    check(m.gated.length === 0, `${where} ไม่มีลิงก์ไปหน้าที่ต้อง login${m.gated.length ? ` (${m.gated.slice(0, 5).join(", ")})` : ""}`);
    check(errors.length === 0, `${where} ไม่มี console error${errors.length ? ` (${errors.slice(0, 2).join(" | ")})` : ""}`);
    if (SHOTS && (w === 390 || w === 768) && WIDTHS.indexOf(w) < 6) {
      const out = path.resolve(ROOT, SHOTS);
      fs.mkdirSync(out, { recursive: true });
      await page.screenshot({ path: path.join(out, `item6-login-loggedout-${w}.png`), fullPage: true });
      console.log(`     ภาพ ${path.relative(ROOT, path.join(out, `item6-login-loggedout-${w}.png`))}`);
    }
    await ctx.close();
  }

  // ---- 3: ปุ่ม Google → flow OAuth (ตัดคำขอไป Google ทิ้ง) ----
  for (const [w, cb] of [[390, "/stocks"], [1280, null]]) {
    const { ctx, page, google } = await fresh(w);
    const authReqs = [];
    page.on("request", (q) => {
      const u = new URL(q.url());
      if (u.origin === BASE && (u.pathname.startsWith("/api/auth/") || u.pathname === "/login") && q.method() === "POST") authReqs.push(u.pathname);
    });
    await page.goto(`${BASE}/login${cb ? `?callbackUrl=${encodeURIComponent(cb)}` : ""}`, { waitUntil: "networkidle", timeout: 180000 });
    await page.locator(".lg-cta button[type=submit]").click();
    const t0 = Date.now();
    while (!google.length && Date.now() - t0 < 30000) await page.waitForTimeout(200);
    const where = `google@${w}${cb ? ` callbackUrl=${cb}` : ""}`;
    check(google.length > 0, `${where}: กดปุ่มแล้วไป accounts.google.com (${google.length ? new URL(google[0]).origin + new URL(google[0]).pathname : "ไม่มีคำขอใน 30 วินาที"})`);
    check(authReqs.length > 0, `${where}: ผ่าน server action / Auth.js ของเว็บก่อน (${authReqs.join(", ") || "ไม่พบ"})`);
    if (google.length) {
      const g = new URL(google[0]);
      const q = g.searchParams;
      check(/\/o\/oauth2\/(v2\/)?auth$/.test(g.pathname), `${where}: endpoint authorize ของ Google`);
      check(q.get("response_type") === "code", `${where}: response_type=code`);
      check(!!q.get("client_id"), `${where}: มี client_id (ไม่พิมพ์ค่า)`);
      check(q.get("redirect_uri") === `${BASE}/api/auth/callback/google`, `${where}: redirect_uri = ${BASE}/api/auth/callback/google (${q.get("redirect_uri")})`);
      check(/openid/.test(q.get("scope") ?? "") && /email/.test(q.get("scope") ?? ""), `${where}: scope มี openid email`);
      check(!!q.get("code_challenge") || !!q.get("state"), `${where}: มี state/PKCE`);
    }
    const cbCookie = (await ctx.cookies()).find((c) => /authjs\.callback-url/.test(c.name));
    if (cb) check(!!cbCookie && decodeURIComponent(cbCookie.value).endsWith(cb), `${where}: จำ callbackUrl ไว้กลับมาหลัง login (${cbCookie ? new URL(decodeURIComponent(cbCookie.value)).pathname : "ไม่พบ cookie"})`);
    await ctx.close();
  }

  // ---- 4: หน้าที่ต้อง login → /login?callbackUrl=... · callbackUrl ภายนอกไม่ถูกใช้ ----
  {
    const { ctx, page, google } = await fresh(390);
    await page.goto(`${BASE}/stocks`, { waitUntil: "networkidle", timeout: 180000 });
    const u = new URL(page.url());
    check(u.pathname === "/login" && u.searchParams.get("callbackUrl") === "/stocks", `ไม่มี cookie เปิด /stocks → /login?callbackUrl=/stocks (${u.pathname}${u.search})`);
    await page.goto(`${BASE}/login?callbackUrl=${encodeURIComponent("//evil.example")}`, { waitUntil: "networkidle", timeout: 180000 });
    await page.locator(".lg-cta button[type=submit]").click();
    const t0 = Date.now();
    while (!google.length && Date.now() - t0 < 30000) await page.waitForTimeout(200);
    const cbCookie = (await ctx.cookies()).find((c) => /authjs\.callback-url/.test(c.name));
    const v = cbCookie ? decodeURIComponent(cbCookie.value) : "";
    check(google.length > 0 && !/evil\.example/.test(v), `callbackUrl ภายนอก (//evil.example) ไม่ถูกใช้ (กลับ ${v ? new URL(v).pathname : "ไม่พบ"})`);
    await ctx.close();
  }

  // ---- 5: login แล้ว → /login กลับหน้าแรก (ตั้งใจ) ----
  {
    const c = await memberCookie(BASE);
    if (!c) console.log("skip login แล้ว: ไม่มี AUTH_SECRET");
    else {
      const { ctx, page } = await fresh(390);
      await ctx.addCookies([c]);
      await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 180000 });
      check(new URL(page.url()).pathname === "/", `login แล้วเปิด /login → กลับหน้าแรก (${new URL(page.url()).pathname})`);
      await ctx.close();
    }
  }
} catch (e) {
  console.error(`ตั้งค่า/เชื่อมต่อไม่ได้: ${String(e.message ?? e).slice(0, 300)}`);
  await browser.close();
  process.exit(2);
}

await browser.close();
console.log(failures.length ? `\nไม่ผ่าน ${failures.length} ข้อ` : "\nผ่านทั้งหมด");
process.exit(failures.length ? 1 : 0);
