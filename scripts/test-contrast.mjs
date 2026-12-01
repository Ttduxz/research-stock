#!/usr/bin/env node
/**
 * คอนทราสต์ข้อความทุกหน้า (inbox 2026-12-01-final-qa-r5 ข้อ 1) — วัดจาก computed style จริงใน browser
 *   ทุกองค์ประกอบที่มีข้อความของตัวเอง (text node ตรง ๆ) + placeholder ของช่องกรอกที่ว่าง ที่มองเห็นบนจอ
 *   สีพื้นจริง = ไล่ขึ้นบรรพบุรุษหาพื้นที่ไม่โปร่งใส (ผสมชั้นโปร่งแสงทับกันตามลำดับ) จนถึง body/html
 *   เกณฑ์ WCAG 2.x: ตัวเล็ก ≥ 4.5:1 · ตัวใหญ่ (≥ 24px หรือ ≥ 18.66px ตัวหนา ≥ 700) ≥ 3:1
 *   ข้อความรองสีเทา (ความอิ่มสี max-min ≤ 30) ทุกขนาด ≥ 7:1 (polish r6)
 *   ยกเว้น (ตั้งใจ): ปุ่ม/ช่องที่ disabled หรือ aria-disabled · ข้อความใน aria-hidden (ตกแต่ง/ซ้ำกับข้อความที่อ่านได้)
 *     · ข้อความสำหรับ screen reader (.u-sr / .visually-hidden / clip 1px) · องค์ประกอบที่ opacity รวม = 0
 *   พื้นเป็นภาพ/gradient (คำนวณสีพื้นไม่ได้) → นับแยกเป็น "ไม่ทราบพื้น" แสดงจำนวน ไม่ตัดสิน
 *
 * หน้า: 14 หน้าที่ test-responsive ตรวจ (หน้าแรก, รายการ/รายละเอียดหุ้น NVDA, insight รายการ/รายงาน, track-record, research,
 *   login, watchlist, best-price, request, connect, donate, methodology) + /admin/logs (cookie อีเมลแรกใน ADMIN_EMAILS — อ่านจาก env ไม่พิมพ์ ·
 *   ข้อความที่มีรูปแบบอีเมลถูกปิดเป็น *** ใน log)
 * สถานะ: guest (?_preview=) + login (cookie ทดสอบบัญชี .invalid — scripts/test-web-lib.mjs) · /login เฉพาะ guest · admin เฉพาะ cookie admin
 *
 * ธีม: --theme light|dark|both (ค่าเริ่มต้น both) — ตั้งค่าที่ผู้ใช้เลือกใน localStorage "theme" + emulate prefers-color-scheme ให้ตรงกัน
 *   แล้วตรวจว่า <html data-theme> เป็นธีมนั้นจริงก่อนวัด (inbox 2026-12-01-dark-mode)
 *
 * ใช้: node scripts/test-contrast.mjs --base http://localhost:3100 [--theme both] [--widths 390,768,1280] [--paths /,/stocks] [--top 15]
 * exit 0 = ผ่าน · 1 = มีข้อความต่ำกว่าเกณฑ์ · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import { chromium } from "playwright-core";
import { envValue, baseUrl, redact, withTok, browserPath, memberCookie, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const WIDTHS = opt("widths", "390,768,1280").split(",").map(Number);
const TOP = Number(opt("top", "15"));
const PATHS_ARG = opt("paths", null);
// ธีม (inbox 2026-12-01-dark-mode): light | dark | both — เกณฑ์เดียวกันทั้งสองธีม
const THEME_ARG = opt("theme", "both");
const THEMES = THEME_ARG === "both" ? ["light", "dark"] : [THEME_ARG];
if (!THEMES.every((t) => t === "light" || t === "dark")) {
  console.error("--theme ต้องเป็น light | dark | both");
  process.exit(2);
}

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
const mask = (s) => redact(s).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "***");

// ---------------- ตัววัดที่รันในหน้า ----------------
/* eslint-disable no-undef */
function measure() {
  const parse = (s) => {
    let m = s.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p[3] ?? 1];
    }
    m = s.match(/color\(srgb ([^)]+)\)/);
    if (m) {
      const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number);
      return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1];
    }
    return null;
  };
  const over = (top, bot) => {
    const a = top[3];
    return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1];
  };
  const lum = (c) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => {
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const hex = (c) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  /** สีพื้นจริงใต้ el — ผสมชั้นโปร่งแสงจากล่างขึ้นบน · null = มีภาพ/gradient */
  const bgOf = (el) => {
    const layers = [];
    for (let a = el; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.backgroundImage && cs.backgroundImage !== "none") return null;
      const c = parse(cs.backgroundColor);
      if (c && c[3] > 0) {
        layers.push(c);
        if (c[3] >= 1) break;
      }
    }
    let bg = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
    return bg;
  };
  const opacityOf = (el) => {
    let o = 1;
    for (let a = el; a; a = a.parentElement) o *= Number(getComputedStyle(a).opacity || 1);
    return o;
  };
  const label = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
    const sec = el.closest("section[id], header, footer, nav, main");
    const where = sec ? (sec.id ? `#${sec.id}` : sec.tagName.toLowerCase()) : "";
    return `${where} ${el.tagName.toLowerCase()}${cls ? "." + cls : ""}`;
  };
  const hiddenSr = (el) => {
    if (el.closest(".u-sr, .visually-hidden, .sr-only")) return true;
    const b = el.getBoundingClientRect();
    return b.width <= 1 && b.height <= 1;
  };
  const out = { items: [], unknownBg: 0, skipped: 0 };
  const push = (el, text, colorStr, isPlaceholder) => {
    const cs = getComputedStyle(el);
    let col = parse(colorStr);
    if (!col) return;
    const bg = bgOf(el);
    if (!bg) {
      out.unknownBg++;
      return;
    }
    col = [...col.slice(0, 3), col[3] * opacityOf(el)];
    const fg = over(col, bg);
    const size = parseFloat(cs.fontSize);
    const weight = Number(cs.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    // ข้อความรอง (เทา/เทาอมเขียว ความอิ่มสีต่ำ) ต้อง ≥ 7:1 ทุกขนาด (r6) · สีสื่อความหมาย/ลิงก์ใช้เกณฑ์ WCAG ปกติ
    const neutral = Math.max(col[0], col[1], col[2]) - Math.min(col[0], col[1], col[2]) <= 30;
    const r = ratio(fg, bg);
    out.items.push({
      r: Math.round(r * 100) / 100,
      need: neutral ? 7 : large ? 3 : 4.5,
      fg: hex(fg),
      bg: hex(bg),
      size: Math.round(size * 10) / 10,
      weight,
      where: label(el) + (isPlaceholder ? "::placeholder" : ""),
      text: text.replace(/\s+/g, " ").trim().slice(0, 40),
    });
  };
  for (const el of document.querySelectorAll("body *")) {
    if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) continue;
    const own = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join("")
      .trim();
    const ph = (el.tagName === "INPUT" || el.tagName === "TEXTAREA") && !el.value && el.placeholder ? el.placeholder : "";
    if (!own && !ph) continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    // ยกเว้นที่ตั้งใจ: disabled · aria-hidden (ตกแต่ง) · ข้อความ screen reader · มองไม่เห็น
    if (el.closest(":disabled, [aria-disabled='true'], [aria-hidden='true']") || hiddenSr(el) || opacityOf(el) === 0) {
      out.skipped++;
      continue;
    }
    // ข้อความ SVG ใช้ fill เป็นสีตัวอักษร
    const isSvg = el instanceof SVGElement;
    if (own) push(el, own, isSvg ? cs.fill : cs.color, false);
    if (ph) push(el, ph, getComputedStyle(el, "::placeholder").color, true);
  }
  return out;
}
/* eslint-enable no-undef */

const browser = await chromium.launch({ executablePath: exe, headless: true });
const MEMBER = await memberCookie(BASE);
const adminEmail = envValue("ADMIN_EMAILS").split(",").map((s) => s.trim()).filter(Boolean)[0];
const ADMIN = adminEmail ? await memberCookie(BASE, adminEmail) : null;

/** slug ของ insight ตัวแรกจากหน้า /insights (ไม่เดา slug) */
async function firstInsightSlug() {
  const ctx = await browser.newContext();
  await blockAccessLog(ctx);
  const page = await ctx.newPage();
  await page.goto(BASE + withTok("/insights"), { waitUntil: "networkidle", timeout: 180000 });
  const href = await page.$eval(".ins-card-title a", (a) => a.getAttribute("href")).catch(() => null);
  await ctx.close();
  return href;
}

let PAGES;
if (PATHS_ARG) PAGES = PATHS_ARG.split(",").map((p) => ({ path: p, states: ["guest", "member"] }));
else {
  const insight = (await firstInsightSlug()) ?? "/insights";
  PAGES = [
    "/", "/stocks", "/stock/NVDA", "/track-record", "/insights", insight, "/research/ai-financing-web",
    "/watchlist", "/best-price", "/request", "/connect", "/donate", "/methodology",
  ].map((p) => ({ path: p, states: ["guest", "member"] }));
  PAGES.push({ path: "/login", states: ["guest"] });
  PAGES.push({ path: "/admin/logs", states: ["admin"] });
  // หน้าไม่พบ (app/not-found.tsx) ตอบ 404 โดยตั้งใจ
  PAGES.push({ path: "/this-page-does-not-exist", states: ["guest", "member"], allow404: true });
}

const fails = [];
const worstPerPage = [];
let total = 0, unknown = 0, skipped = 0;
let fatal = false;
try {
  for (const theme of THEMES)
  for (const { path: p, states, allow404 } of PAGES) {
    for (const state of states) {
      if (state === "member" && !MEMBER) continue;
      if (state === "admin" && !ADMIN) {
        console.log(`skip ${p}: ไม่มี ADMIN_EMAILS ใน env`);
        continue;
      }
      for (const w of WIDTHS) {
        const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: "reduce", colorScheme: theme });
        await blockAccessLog(ctx);
        // ธีมที่ผู้ใช้เลือก (components/nav/ThemeSwitch.tsx) — ตั้งก่อนหน้าโหลด
        await ctx.addInitScript((t) => {
          try {
            localStorage.setItem("theme", t);
          } catch {}
        }, theme);
        if (state === "member") await ctx.addCookies([await memberCookie(BASE)]); // ใหม่ทุก context — cookie อายุ 15 นาที แต่ทั้งชุดนานกว่านั้น (เดิมหน้าท้าย ๆ ของ member ถูกพาไป /login)
        if (state === "admin") await ctx.addCookies([await memberCookie(BASE, adminEmail)]);
        const page = await ctx.newPage();
        const url = BASE + (state === "guest" ? withTok(p) : p);
        const r = await page.goto(url, { waitUntil: "networkidle", timeout: 180000 }).catch((e) => {
          console.error(`เปิด ${p} ไม่ได้: ${mask(e.message).slice(0, 120)}`);
          return null;
        });
        const pt = theme === "dark" ? `${p} (มืด)` : p;
        const tag = `${theme} ${state} @${w}`;
        if (!r || (r.status() >= 400 && !(allow404 && r.status() === 404))) {
          console.log(`FAIL ${p} [${tag}] status ${r?.status() ?? "-"}`);
          fails.push({ p: pt, state, w, r: 0, need: 4.5, where: "page", text: `status ${r?.status() ?? "-"}` });
          if (!r) fatal = true;
          await ctx.close();
          continue;
        }
        await page.waitForFunction(() => !document.querySelector(".page-loading"), null, { timeout: 15000 }).catch(() => {});
        // ภาพเคลื่อนไหว (motion) เริ่มเมื่อเลื่อนมาเห็น — เลื่อนทั้งหน้าแล้วรอให้จบ ไม่วัดสีระหว่าง fade-in
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 600) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 60));
          }
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(3000);
        const applied = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
        if (applied !== theme) {
          console.log(`FAIL ${p} [${tag}] ธีมที่ใช้จริง = ${applied}`);
          fails.push({ p: pt, state, w, r: 0, need: 4.5, where: "html[data-theme]", text: `ได้ ${applied}` });
        }
        const m = await page.evaluate(measure);
        total += m.items.length;
        unknown += m.unknownBg;
        skipped += m.skipped;
        const bad = m.items.filter((i) => i.r < i.need);
        const worst = m.items.reduce((a, b) => (!a || b.r / b.need < a.r / a.need ? b : a), null);
        if (worst) worstPerPage.push({ p: pt, state, w, ...worst });
        for (const b of bad) fails.push({ p: pt, state, w, ...b });
        console.log(
          `${bad.length ? "FAIL" : "ok  "} ${p} [${tag}] ข้อความ ${m.items.length} จุด · ต่ำกว่าเกณฑ์ ${bad.length}` +
            (worst ? ` · ต่ำสุด ${worst.r}:1 (${worst.fg} บน ${worst.bg}, ${worst.size}px) ${mask(worst.where)}` : "")
        );
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}

// สรุป: จุดต่ำกว่าเกณฑ์ไม่ซ้ำ (สีคู่เดียวกัน + ตำแหน่งเดียวกัน) เรียงจากแย่สุด
const uniq = new Map();
for (const f of fails) {
  const k = `${f.where}|${f.fg}|${f.bg}|${f.size}`;
  const e = uniq.get(k);
  if (!e) uniq.set(k, { ...f, n: 1, pages: new Set([f.p]) });
  else {
    e.n++;
    e.pages.add(f.p);
  }
}
const list = [...uniq.values()].sort((a, b) => a.r / a.need - b.r / b.need);
console.log(`\nวัด ${total} จุด (ไม่ทราบพื้น ${unknown} · ยกเว้นตั้งใจ ${skipped}) · ต่ำกว่าเกณฑ์ ${fails.length} จุด (${list.length} แบบไม่ซ้ำ)`);
for (const f of list.slice(0, TOP)) {
  console.log(
    `  ${f.r}:1 < ${f.need} ${f.fg} บน ${f.bg} ${f.size}px/${f.weight} ${mask(f.where)} "${mask(f.text)}" ×${f.n} [${[...f.pages].slice(0, 4).join(" ")}]`
  );
}
const worstAll = worstPerPage.sort((a, b) => a.r / a.need - b.r / b.need)[0];
if (worstAll) console.log(`ต่ำสุดทั้งเว็บ: ${worstAll.r}:1 (ต้อง ${worstAll.need}) ${worstAll.fg} บน ${worstAll.bg} ${mask(worstAll.where)} ${worstAll.p}`);
process.exit(fatal ? 2 : fails.length ? 1 : 0);
