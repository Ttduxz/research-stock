#!/usr/bin/env node
/**
 * ตรวจหน้าแรก (Home) แบบ responsive ด้วย browser จริง (headless Chrome/Edge ผ่าน playwright-core)
 * inbox 2026-11-30-home-review-r3 ข้อ 3 — กฎตรวจเก็บไว้ที่นี่ให้รันซ้ำได้ · ไม่แตะ DB / pipeline (อ่านหน้าเว็บอย่างเดียว)
 *
 * ใช้: เปิดเว็บ (next start / next dev) ที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-responsive.mjs --base http://localhost:3300 [--seed 20261130] [--random 10]
 *        [--shots outbox/2026-11-30-home-review-r3] [--header-sweep] [--sweep-only] [--no-links] [--widths 390,1024]
 *
 * ตรวจทุกความกว้าง: 1440 1280 1024 768 390 360 + สุ่ม N ค่าในช่วง 320–1600 (seed คงที่ = รันซ้ำได้ผลเดิม · พิมพ์ค่าที่สุ่มเสมอ)
 *   1) หน้าล้นแนวนอน (องค์ประกอบเลยขอบจอ ที่ไม่ได้อยู่ในกล่องเลื่อน)
 *   2) ข้อความถูกตัด/ล้นกล่อง (scrollWidth > clientWidth) ยกเว้นกล่องที่ตั้งใจเลื่อน (overflow-x: auto|scroll)
 *   3) ตัวอักษรเล็กกว่า 12px (ยกเว้นสัญลักษณ์ตกแต่ง aria-hidden และข้อความสำหรับ screen reader)
 *   4) คอลัมน์ข้อความแคบกว่า 200px (บล็อกข้อความ ≥ 30 ตัวอักษร ที่ถูกบีบจนขึ้นหลายบรรทัด — บรรทัดเดียวไม่นับ)
 *   5) หัวเว็บ (≥1248px ต้องตรงแนวซ้าย/ขวากับเนื้อหา main.container): ไม่ล้น · ไม่ชนกัน (ช่องว่างระหว่างกลุ่ม ≥ 8px) · ช่องค้นหาเห็นและกว้าง ≥ 120px · ลิงก์ "สำรวจหุ้น" เห็นเสมอ
 *      · ลิงก์ที่ถูกซ่อนต้องมีปุ่มเมนูที่เปิด/ปิดด้วยคีย์บอร์ดได้ (Enter เปิด, aria-expanded, Esc ปิด + โฟกัสกลับปุ่ม)
 *   6) console error ใหม่ (favicon.ico 404 เดิมแยกรายงาน ไม่นับ)
 *   7) ลิงก์ทุกอันบนหน้าแรก (หัว/เนื้อหา/ท้าย/เมนูที่พับ) ต้องไม่ 4xx/5xx · ลิงก์ #anchor ต้องมี id ปลายทาง
 * สถานะ: guest (preview) ทุกความกว้าง + login (session cookie ของ Auth.js จริงที่สร้างเฉพาะตอนเทส — ดู scripts/test-web-lib.mjs)
 * --header-sweep: ไล่ 1600→320 ทีละ 20px บังคับเมนูแบบเต็ม (desktop) เพื่อหาจุดที่เริ่มเบียด → ใช้ตั้ง breakpoint ใน app/nav.css
 *
 * token preview: env PREVIEW_ACCESS_TOKEN หรือบรรทัดเดียวกันใน .env ของโปรเจค — ไม่พิมพ์ค่าออกมา (URL ใน log ถูกปิดเป็น ***)
 * browser: env CHROME_PATH หรือหา Chrome / Edge ที่ติดตั้งในเครื่องเอง
 * exit 0 = ผ่านทั้งหมด · 1 = มีจุดไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ROOT, baseUrl, redact, withTok, browserPath, memberCookie, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const flag = (name) => args.includes(`--${name}`);

const BASE = baseUrl(opt("base", null));
const SEED = Number(opt("seed", "20261130"));
const N_RANDOM = Number(opt("random", "10"));
const SHOTS = opt("shots", null);
const FIXED = [1440, 1280, 1024, 768, 390, 360];
/** หน้าที่ตรวจ (--path /stocks) — ค่าเริ่มต้นหน้าแรก · ส่วนที่ต้องมีและชื่อไฟล์ภาพแยกตามหน้า */
const PAGE = opt("path", "/");
const PAGES = {
  "/": { name: "home", sections: ["header.gn", ".hp-hero", "#read", "#record", "#stocks", "#insights", "#updates", "#how"] },
  "/stocks": { name: "stocks", sections: ["header.gn", ".xs-hero", ".xs-tools", ".xs-chips", ".xs-table"] },
  "/track-record": { name: "track-record", sections: ["header.gn", ".rec-hero", ".rec-toc", "#summary", "#method", "#weekly", "#industry", "#misses", "#claims"] },
  "/insights": { name: "insights", sections: ["header.gn", ".ins-hero", ".ins-tools", ".ins-chips", ".ins-grid"] },
  // งานวิจัยพิเศษ — brief PAGE 4 ไม่ตรงกับหน้านี้ ใช้รูปแบบรายงาน insight
  "/research/ai-financing-web": { name: "research", sections: ["header.gn", ".rs-hero", ".rs-stats", ".rs-toc", "#deal", "#opinion", "#sources"] },
  // หน้า login: คนที่ login แล้วถูก middleware พากลับหน้าแรก → ตรวจเฉพาะ guest
  "/login": { name: "login", guestOnly: true, logoOnly: true, sections: ["header.gn", ".lg-hero", ".lg-cta", ".lg-access", "#record", "#how"] },
  // หน้าเครื่องมือ/บัญชี (brief ไม่ระบุ — ใช้หัวแถบ ut-hero ชุดเดียวกัน · app/utility.css) · guest = preview ไม่มีข้อมูลผูกอีเมล (หน้าว่าง)
  "/watchlist": { name: "watchlist", sections: ["header.gn", ".ut-hero", ".ut-sec"] },
  "/best-price": { name: "best-price", sections: ["header.gn", ".ut-hero", "#bp-top", "#bp-rest", "#bp-method"] },
  "/request": { name: "request", sections: ["header.gn", ".ut-hero", "#rq-form", "#rq-mine"] },
  "/connect": { name: "connect", sections: ["header.gn", ".ut-hero", "#cn-steps", "#cn-mine", "#cn-more"] },
  "/donate": { name: "donate", sections: ["header.gn", ".ut-hero", "#dn-qr", "#dn-how"] },
  "/methodology": { name: "methodology", sections: ["header.gn", ".mt-hero", ".mt-toc", "#steps", "#read", "#rate", "#mt-example", "#limits"] },
};
// หน้าหุ้น (/stock/NVDA, /stock/AAPL?run=3 …) — brief PAGE 3 · ชื่อภาพ stock-<ticker>-<กว้าง>.png
const STOCK = PAGE.match(/^\/stock\/([A-Za-z0-9.\-]+)/);
if (STOCK) PAGES[PAGE] = { name: `stock-${STOCK[1].toLowerCase()}`, sections: ["header.gn", ".sd-hero", ".sd-toc", "#summary", "#company", "#raw"] };
// รายงาน insight (/insights/<slug>) — brief PAGE 6 · ชื่อภาพ insight-<slug>-<กว้าง>.png
const INSIGHT = PAGE.match(/^\/insights\/([a-z0-9-]+)/);
if (INSIGHT) PAGES[PAGE] = { name: `insight-${INSIGHT[1]}`, sections: ["header.gn", ".ins-dhero", ".ins-toc", "#report", "#hint-content"] };
const PAGE_CFG = PAGES[PAGE] ?? { name: PAGE.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "page", sections: ["header.gn", "main.container"] };

/** PRNG แบบมี seed (mulberry32) — ค่าสุ่มเดิมทุกครั้งที่ใช้ seed เดิม */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(SEED);
const RANDOM = [];
while (RANDOM.length < N_RANDOM) {
  const w = 320 + Math.floor(rand() * (1600 - 320 + 1));
  if (!FIXED.includes(w) && !RANDOM.includes(w)) RANDOM.push(w);
}

// ---------------- ตัวตรวจที่รันในหน้า ----------------
/* eslint-disable no-undef */
function auditPage() {
  const vw = window.innerWidth;
  const out = { overflow: [], clipped: [], small: [], narrow: [] };
  const label = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
    const sec = el.closest("section[id], header, footer, nav");
    const where = sec ? (sec.id ? `#${sec.id}` : sec.tagName.toLowerCase()) : "";
    const txt = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `${where} ${el.tagName.toLowerCase()}${cls ? "." + cls : ""} "${txt}"`;
  };
  const visible = (el) => {
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  };
  const inScroller = (el) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const o = getComputedStyle(a).overflowX;
      if (o === "auto" || o === "scroll") return true;
    }
    return false;
  };
  const srOnly = (el) => !!el.closest(".u-sr, [aria-hidden='true']");
  const ownText = (el) =>
    [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join("")
      .trim();

  for (const el of document.querySelectorAll("body *")) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    const tag = el.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "svg" || el.closest("svg")) continue;
    // 1) ล้นจอแนวนอน
    if ((b.right > vw + 1 || b.left < -1) && !inScroller(el) && cs.position !== "fixed") out.overflow.push(`${label(el)} l=${Math.round(b.left)} r=${Math.round(b.right)}`);
    if (srOnly(el)) continue;
    const text = ownText(el);
    // 2) ข้อความถูกตัด / ล้นกล่อง
    if (!["INPUT", "TEXTAREA", "SELECT"].includes(tag) && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
      const ox = cs.overflowX;
      const hasText = (el.textContent || "").trim().length > 0;
      if (ox !== "auto" && ox !== "scroll" && hasText && (text || ox === "hidden" || ox === "clip"))
        out.clipped.push(`${label(el)} sw=${el.scrollWidth} cw=${el.clientWidth} (${ox}${cs.textOverflow === "ellipsis" ? ", ellipsis" : ""})`);
    }
    if (!text) continue;
    // 3) ตัวอักษรเล็ก
    const fs = parseFloat(cs.fontSize);
    if (fs < 12) out.small.push(`${label(el)} ${fs}px`);
    // 4) คอลัมน์ข้อความแคบ
    // บรรทัดเดียว (ไม่ถูกบีบจนตัดบรรทัด) ไม่นับ — เช่นป้ายแหล่งข่าวสั้นๆ หรือเซลล์ตัวเลขที่ nowrap (หน้าหุ้น)
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.6;
    const pad = ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((a, k) => a + (parseFloat(cs[k]) || 0), 0);
    const oneLine = b.height - pad <= lh * 1.5;
    // ป้ายในภาพประกอบ (.hv — ป้ายเครื่องหมายบนสเกล ค่า 1 บรรทัด + ชื่อ 1 บรรทัด) ไม่ใช่คอลัมน์ข้อความ — ไม่นับ
    if (cs.display !== "inline" && !oneLine && !el.closest(".hv") && (el.textContent || "").trim().length >= 30 && b.width < 200) out.narrow.push(`${label(el)} w=${Math.round(b.width)}`);
  }
  return out;
}

/** หัวเว็บ: ล้น/ชน/ค้นหา/ทางไปสำรวจหุ้น/เมนูที่พับ */
function auditHeader() {
  const vis = (el) => {
    if (!el) return false;
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return b.width > 0 && b.height > 0 && cs.display !== "none" && cs.visibility !== "hidden";
  };
  const res = { problems: [], info: {} };
  const inner = document.querySelector("header.gn .gn-in");
  if (!inner) return { problems: ["ไม่พบ header.gn"], info: {} };
  if (inner.scrollWidth > inner.clientWidth + 1) res.problems.push(`header ล้น sw=${inner.scrollWidth} cw=${inner.clientWidth}`);
  // ชิ้นที่เห็นในแถบ (ระดับลูกของ .gn-main / .gn-right + โลโก้)
  const items = [
    inner.querySelector(".gn-logo"),
    ...inner.querySelectorAll(".gn-main > *"),
    ...inner.querySelectorAll(".gn-right > *"),
  ].filter(vis);
  const boxes = items.map((el) => ({ el, b: el.getBoundingClientRect() })).sort((a, b) => a.b.left - b.b.left);
  let minGap = Infinity;
  for (let i = 1; i < boxes.length; i++) {
    const gap = boxes[i].b.left - boxes[i - 1].b.right;
    // ลิงก์เมนูหลักติดกันโดยตั้งใจ (ขอบคลิกต่อกัน มี padding ในตัว) → วัดเฉพาะรอยต่อระหว่างกลุ่ม
    const sameGroup = boxes[i].el.parentElement === boxes[i - 1].el.parentElement && boxes[i].el.closest(".gn-main");
    if (!sameGroup) minGap = Math.min(minGap, gap);
    if (gap < -0.5) res.problems.push(`ชิ้นในหัวเว็บทับกัน: ${boxes[i - 1].el.className} / ${boxes[i].el.className}`);
  }
  res.info.minGap = Math.round(minGap);
  if (minGap < 8) res.problems.push(`หัวเว็บเบียด: ช่องว่างระหว่างกลุ่ม ${Math.round(minGap)}px`);
  // ลิงก์ในแถบที่ข้อความถูกตัด
  for (const el of inner.querySelectorAll("a, button")) if (vis(el) && el.scrollWidth > el.clientWidth + 1) res.problems.push(`ข้อความในหัวเว็บถูกตัด: ${el.textContent.trim()}`);
  const search = document.querySelector("header.gn .gn-search input");
  res.info.searchW = vis(search) ? Math.round(search.getBoundingClientRect().width) : 0;
  if (!vis(search)) res.problems.push("ช่องค้นหาไม่แสดง");
  else if (search.getBoundingClientRect().width < 120) res.problems.push(`ช่องค้นหาแคบ ${res.info.searchW}px`);
  const explore = [...document.querySelectorAll("header.gn a[href='/stocks'], nav.gn-bottom a[href='/stocks']")].find(vis);
  if (!explore) res.problems.push('ไม่เห็นลิงก์ "สำรวจหุ้น"');
  // ลิงก์หลักที่ถูกซ่อน → ต้องมีปุ่มเมนู
  const hiddenMain = [...inner.querySelectorAll(".gn-main a.gn-link")].filter((a) => !vis(a)).length;
  const toggle = [...document.querySelectorAll("header.gn .gn-menu-btn, nav.gn-bottom button[aria-controls]")].find(vis);
  res.info.toggle = toggle ? (toggle.closest("nav.gn-bottom") ? "bottom" : "header") : "none";
  if ((hiddenMain > 0 || !vis(inner.querySelector(".gn-main"))) && !toggle) res.problems.push("ลิงก์ถูกซ่อนแต่ไม่มีปุ่มเมนู");
  res.info.account = vis(document.querySelector("header.gn .gn-account")) || !!document.querySelector("#gn-sheet .gn-email");
  return res;
}
/* eslint-enable no-undef */

// ---------------- ตัวรัน ----------------
const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
const browser = await chromium.launch({ executablePath: exe, headless: true });
const MEMBER_COOKIE = await memberCookie(BASE);
const failures = [];
const fail = (where, msg) => failures.push(`${where}: ${msg}`);
const errors = [];
const knownErrors = [];

async function newPage(state, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await blockAccessLog(ctx);
  if (state === "member") {
    if (!MEMBER_COOKIE) throw new Error("ไม่มี AUTH_SECRET — สร้าง session ทดสอบไม่ได้");
    await ctx.addCookies([MEMBER_COOKIE]);
  }
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const url = m.location()?.url || "";
    const line = redact(`[${state}@${width}] ${m.text().slice(0, 200)} ${url}`);
    if (/favicon\.ico/.test(url)) knownErrors.push(line);
    else errors.push(line);
  });
  page.on("pageerror", (e) => errors.push(redact(`[${state}@${width} pageerror] ${String(e).slice(0, 200)}`)));
  return { ctx, page };
}

async function gotoHome(page, state = "guest") {
  // login จริงไม่ต้องใช้ preview token
  const r = await page.goto(BASE + (state === "member" ? PAGE : withTok(PAGE)), { waitUntil: "networkidle", timeout: 180000 });
  if (!r || r.status() >= 400) throw new Error(`${PAGE} ตอบ ${r && r.status()}`);
  await page.waitForTimeout(300);
}

/** เมนูพับ: คลิกเปิด/คลิกซ้ำปิด · คีย์บอร์ด Enter เปิด → aria-expanded=true + แผงเห็น → Esc ปิด + โฟกัสกลับปุ่ม */
async function keyboardMenu(page) {
  // ปุ่มที่พับลิงก์ไว้ในขนาดนั้น: แท็บเล็ต = "เมนู" · มือถือ = ปุ่มเมนูแถบล่าง · desktop = "เพิ่มเติม"
  const cands = ["header.gn .gn-menu-btn", "nav.gn-bottom button[aria-controls]", "header.gn .gn-more"];
  let sel = null;
  for (const c of cands) if (await page.locator(c).isVisible()) { sel = c; break; }
  if (!sel) return "ไม่มีปุ่มเมนู";
  const btn = page.locator(sel);
  const panelId = await btn.getAttribute("aria-controls");
  // คลิก/แตะ: เปิด → คลิกซ้ำปิด
  await btn.click();
  await page.waitForTimeout(150);
  if ((await btn.getAttribute("aria-expanded")) !== "true" || !(await page.locator(`#${panelId}`).isVisible())) return "คลิกแล้วเมนูไม่เปิด";
  await btn.click();
  await page.waitForTimeout(150);
  if ((await btn.getAttribute("aria-expanded")) !== "false") return "คลิกซ้ำแล้วเมนูไม่ปิด";
  await btn.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
  if ((await btn.getAttribute("aria-expanded")) !== "true") return "Enter แล้ว aria-expanded ไม่เป็น true";
  if (!(await page.locator(`#${panelId}`).isVisible())) return "Enter แล้วแผงเมนูไม่แสดง";
  const links = await page.locator(`#${panelId} a[href]`).count();
  if (links < 3) return `แผงเมนูมีลิงก์แค่ ${links}`;
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  if ((await btn.getAttribute("aria-expanded")) !== "false") return "Esc แล้วเมนูไม่ปิด";
  const back = await page.evaluate((s) => document.activeElement === document.querySelector(s), sel);
  if (!back) return "Esc แล้วโฟกัสไม่กลับปุ่มเมนู";
  return null;
}

/** ศัพท์ใน Insights: แตะ/Enter เปิดคำอธิบาย · Esc ปิด */
async function glossaryCheck(page) {
  const term = page.locator("#insights .gl-term").first();
  if ((await term.count()) === 0) return { msg: null, terms: [] };
  const terms = await page.locator("#insights .gl-term").allTextContents();
  await term.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  const id = await term.getAttribute("aria-controls");
  const shown = await page.locator(`[id="${id}"]`).isVisible();
  if (!shown) return { msg: "กดศัพท์แล้วคำอธิบายไม่แสดง", terms };
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  if (await page.locator(`[id="${id}"]`).isVisible()) return { msg: "Esc แล้วคำอธิบายไม่ปิด", terms };
  return { msg: null, terms };
}

const SECTIONS = PAGE_CFG.sections;

async function checkWidth(width, state) {
  const { ctx, page } = await newPage(state, width);
  const where = `${state}@${width}`;
  try {
    await gotoHome(page, state);
    if (state === "member" && !(await page.evaluate(() => !!document.querySelector("header.gn .gn-account, #gn-sheet .gn-email")))) {
      return "member-off";
    }
    const present = await page.evaluate((s) => s.filter((q) => document.querySelector(q)), SECTIONS);
    const a = await page.evaluate(auditPage);
    for (const k of ["overflow", "clipped", "small", "narrow"]) for (const m of a[k].slice(0, 8)) fail(where, `${k}: ${m}`);
    const h = await page.evaluate(auditHeader);
    // หน้า /login: หัวเว็บมีแค่โลโก้โดยออกแบบ (components/nav/GlobalNav.tsx) — ตรวจว่ามีโลโก้และไม่มีเมนู/ค้นหา แทนกฎหัวเว็บเต็ม
    if (PAGE_CFG.logoOnly) {
      const lo = await page.evaluate(() => ({
        logo: !!document.querySelector("header.gn a[href='/']"),
        extra: document.querySelectorAll("header.gn input, header.gn nav a").length,
      }));
      h.problems = [];
      if (!lo.logo) h.problems.push("ไม่มีโลโก้กลับหน้าแรก");
      if (lo.extra) h.problems.push(`หัวเว็บหน้า login มีเมนู/ค้นหา ${lo.extra} จุด (ควรมีแค่โลโก้)`);
    }
    for (const m of h.problems) fail(where, `header: ${m}`);
    // หัวเว็บตรงแนวเนื้อหา (จอ ≥1248px): ขอบซ้าย/ขวาของเนื้อหาในหัวเว็บ = ของ main.container
    if (width >= 1248) {
      const al = await page.evaluate(() => {
        const box = (el) => {
          const b = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return { l: b.left + parseFloat(cs.paddingLeft), r: b.right - parseFloat(cs.paddingRight) };
        };
        const h = document.querySelector("header.gn .gn-in");
        const m = document.querySelector("main.container");
        return h && m ? { h: box(h), m: box(m) } : null;
      });
      if (!al) fail(where, "align: ไม่พบ header .gn-in หรือ main.container");
      else if (Math.abs(al.h.l - al.m.l) > 1 || Math.abs(al.h.r - al.m.r) > 1)
        fail(where, `align: หัวเว็บ ${Math.round(al.h.l)}–${Math.round(al.h.r)} ไม่ตรงเนื้อหา ${Math.round(al.m.l)}–${Math.round(al.m.r)}`);
    }
    const kb = PAGE_CFG.logoOnly ? null : await keyboardMenu(page);
    if (kb) fail(where, `menu-keyboard: ${kb}`);
    let gl = { msg: null, terms: [] };
    if (state === "guest") {
      gl = await glossaryCheck(page);
      if (gl.msg) fail(where, `glossary: ${gl.msg}`);
    }
    const n = a.overflow.length + a.clipped.length + a.small.length + a.narrow.length + h.problems.length + (kb ? 1 : 0) + (gl.msg ? 1 : 0);
    console.log(
      `${n === 0 ? "ok  " : "FAIL"} ${where.padEnd(13)} gap=${h.info.minGap}px search=${h.info.searchW}px menu=${h.info.toggle} sections=${present.length}/${SECTIONS.length}` +
        (gl.terms.length ? ` terms=${[...new Set(gl.terms)].join(",")}` : "")
    );
    return "ok";
  } finally {
    await ctx.close();
  }
}

async function headerSweep(state) {
  const { ctx, page } = await newPage(state, 1600);
  await gotoHome(page, state);
  // บังคับเมนูแบบเต็ม (desktop) ทุกความกว้าง เพื่อดูว่าแบบเต็มเริ่มเบียดตรงไหน
  await page.addStyleTag({
    content: `@media (min-width: 761px){ header.gn .gn-full{display:flex!important} header.gn .gn-compact{display:none!important}
      header.gn .gn-search{flex:0 1 240px!important;max-width:none!important;min-width:150px!important}
      header.gn .gn-watch span{display:inline!important} header.gn .gn-in{gap:var(--sp-6)!important} }`,
  });
  let first = null;
  const rows = [];
  for (let w = 1600; w >= 780; w -= 20) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(60);
    const h = await page.evaluate(auditHeader);
    const crowded = h.info.searchW < 200 || h.info.minGap < 16 || h.problems.some((p) => /ล้น|ทับ/.test(p));
    rows.push(`${w}:${h.info.searchW}/${h.info.minGap}${crowded ? "*" : ""}`);
    if (crowded && first == null) first = w;
  }
  await ctx.close();
  console.log(`header-sweep ${state} (กว้าง:ช่องค้นหา/ช่องว่างต่ำสุด, * = เบียด): ${rows.join(" ")}`);
  console.log(`header-sweep ${state}: เมนูแบบเต็มเริ่มเบียดที่ ${first ?? "ไม่เบียด"}px`);
  return first;
}

async function checkLinks() {
  const { ctx, page } = await newPage("guest", 1440);
  await gotoHome(page);
  // เปิดเมนูที่พับทุกอันให้ลิงก์ข้างในอยู่ใน DOM ที่เห็นได้ (ลิงก์อยู่ใน DOM อยู่แล้วแม้ซ่อน — เก็บจาก DOM ทั้งหมด)
  const hrefs = await page.evaluate(() => [...new Set([...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")))]);
  const ids = await page.evaluate(() => [...document.querySelectorAll("[id]")].map((e) => e.id));
  const internal = hrefs.filter((h) => h.startsWith("/") || h.startsWith("#"));
  const external = hrefs.filter((h) => /^https?:/.test(h));
  let bad = 0;
  for (const h of internal) {
    if (h.startsWith("#")) {
      if (!ids.includes(decodeURIComponent(h.slice(1)))) {
        fail("links", `anchor ${h} ไม่มี id ปลายทาง`);
        bad++;
      }
      continue;
    }
    const [p, hash] = h.split("#");
    const r = await page.request.get(BASE + withTok(p || "/"), { maxRedirects: 0, timeout: 180000 });
    const st = r.status();
    if (st >= 400) {
      fail("links", `${h} → ${st}`);
      bad++;
    }
    if (hash && st < 300) {
      const html = await r.text();
      if (!html.includes(`id="${hash}"`)) {
        fail("links", `${h} → ไม่มี id="${hash}" ในหน้า`);
        bad++;
      }
    }
  }
  await ctx.close();
  console.log(`links: ภายใน ${internal.length} ลิงก์ ผิด ${bad} · ภายนอก ${external.length} (ไม่ได้ยิงทดสอบ)`);
}

async function shots(dir) {
  const out = path.resolve(ROOT, dir);
  fs.mkdirSync(out, { recursive: true });
  for (const w of [1440, 1024, 768, 390, 360]) {
    const { ctx, page } = await newPage("guest", w);
    await gotoHome(page);
    await page.screenshot({ path: path.join(out, `${PAGE_CFG.name}-${w}.png`), fullPage: true });
    await ctx.close();
  }
  // หัวเว็บตอนเมนูเปิด: มือถือ 390 (guest + login จำลอง) และแท็บเล็ต 1024 — ถ่ายเฉพาะตอนตรวจหน้าแรก
  for (const [state, w] of PAGE === "/" ? [["guest", 390], ["member", 390], ["guest", 1024]] : []) {
    const { ctx, page } = await newPage(state, w);
    await gotoHome(page, state);
    const sel = w <= 760 ? "nav.gn-bottom button[aria-controls]" : "header.gn .gn-menu-btn";
    await page.locator(sel).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, `header-menu-${state}-${w}.png`) });
    await ctx.close();
  }
  // ศัพท์เปิดคำอธิบายบนมือถือ
  if (PAGE === "/") {
    const { ctx, page } = await newPage("guest", 390);
    await gotoHome(page);
    const t = page.locator("#insights .gl-term").first();
    if (await t.count()) {
      await t.scrollIntoViewIfNeeded();
      await t.click();
      await page.waitForTimeout(200);
      await page.locator("#insights").screenshot({ path: path.join(out, "insights-glossary-390.png") });
    }
    await ctx.close();
  }
  console.log(`shots → ${path.relative(ROOT, out)}`);
}

// ---------------- main ----------------
try {
  console.log(`path=${PAGE}`);
  console.log(`base=${BASE} browser=${path.basename(exe)} seed=${SEED}`);
  console.log(`ความกว้างที่ตรวจ: คงที่ ${FIXED.join(", ")} · สุ่ม ${RANDOM.join(", ")}`);
  if (flag("header-sweep")) {
    await headerSweep("guest");
    await headerSweep("member");
  }
  let memberOk = true;
  const widths = opt("widths", null) ? opt("widths").split(",").map(Number) : [...FIXED, ...RANDOM];
  for (const w of flag("sweep-only") ? [] : widths) {
    await checkWidth(w, "guest");
    if (PAGE_CFG.guestOnly) {
      if (memberOk) console.log("member: ข้าม — หน้านี้สำหรับคนที่ยังไม่ login (login แล้วถูกพาไปหน้าแรก)");
      memberOk = false;
    } else if (!MEMBER_COOKIE) {
      if (memberOk) console.log("member: ตรวจไม่ได้ — ไม่มี AUTH_SECRET ใน env/.env · ตรวจเฉพาะ guest");
      memberOk = false;
    } else if (memberOk && (await checkWidth(w, "member")) === "member-off") {
      memberOk = false;
      fail(`member@${w}`, "ส่ง session cookie แล้วแต่หัวเว็บไม่แสดงบัญชี (AUTH_SECRET ของเว็บกับเทสไม่ตรงกัน?)");
    }
  }
  if (!flag("no-links") && !flag("sweep-only")) await checkLinks();
  if (SHOTS) await shots(SHOTS);
} catch (e) {
  console.error(redact(`ตั้งค่า/เชื่อมต่อไม่ได้: ${e?.message ?? e}`));
  await browser.close();
  process.exit(2);
}
await browser.close();

for (const e of errors) fail("console", e);
if (knownErrors.length) console.log(`console (เดิม ไม่นับ): favicon.ico 404 × ${knownErrors.length}`);
if (failures.length) {
  console.log(`\nไม่ผ่าน ${failures.length} จุด:`);
  for (const f of failures) console.log("  - " + f);
  process.exit(1);
}
console.log("\nผ่านทั้งหมด");
