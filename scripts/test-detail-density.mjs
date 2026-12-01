#!/usr/bin/env node
/**
 * หน้ารายละเอียดที่เนื้อหาแน่น (inbox 2026-12-01-final-qa-r5 ข้อ 2 + 5) — ตรวจด้วย browser จริงทุกความกว้าง
 *   หน้า: /stock/NVDA + หุ้นสุ่มจากหน้า /stocks · /research/ai-financing-web · /best-price · insight สุ่มจากหน้า /insights
 *   ความกว้าง: 360 390 768 1024 + สุ่ม N ค่าในช่วง 320–1440 (seed คงที่ = รันซ้ำได้ผลเดิม · พิมพ์ค่าที่สุ่มเสมอ)
 *   เปิด <details> ทุกอันก่อนวัด (บทวิเคราะห์ฉบับเต็ม/แหล่งข้อมูลที่พับไว้ก็ต้องผ่านเกณฑ์เดียวกัน)
 *   · ส่วนที่โหลดเมื่อเปิด (components/LazyDetails, data-lazy-state) ต้องโหลดจบทุกอัน ไม่ค้าง "กำลังโหลด" หรือ error
 *
 *   1) หน้าไม่ล้นแนวนอน — ไม่มีองค์ประกอบเลยขอบจอที่ไม่ได้อยู่ในกล่องเลื่อนของตัวเอง
 *      (html ตั้ง overflow-x: clip ไว้ → ของที่ล้นจะถูกตัดหายเงียบ ๆ จึงต้องวัดราย element ไม่ใช่ scrollWidth ของหน้า)
 *   2) ตารางทุกตัว: กว้างไม่เกินพื้นที่ หรืออยู่ในกล่อง overflow-x: auto|scroll ที่ตัวกล่องเองอยู่ในจอ
 *      · ช่องตารางต้องไม่ถูกบีบจนตัวอักษรเรียงทีละตัว (≥ 3 บรรทัด เฉลี่ยไม่ถึง 2 ตัวอักษร/บรรทัด) หรือตัวเลขชิ้นเดียวถูกหักบรรทัด
 *   3) h1 หน้าละ 1 ตัวพอดี (+ กวาดทุกหน้าหุ้น/insight ที่ลิงก์จาก /stocks และ /insights ด้วย HTML จากเซิร์ฟเวอร์ — ปิดด้วย --no-sweep) (h1 จาก markdown ต้องถูกลดเป็น h2 — lib/markdown.ts) · ลำดับหัวข้อไม่กระโดดลงเกิน 1 ขั้น (h2→h4)
 *   4) สารบัญ (nav "หัวข้อในหน้านี้") ถ้าหน้านั้นมี: ลิงก์ทุกอันพาไปหา section ที่มีอยู่จริงและมีหัวข้อ h2 · section หลัก
 *      (section[id] ที่มี h2) ทุกอันอยู่ในสารบัญ · หน้าที่ต้องมีสารบัญ (หุ้น/research/insight) ไม่มี = ไม่ผ่าน
 *   5) ตัวอักษร (brief: Body 14–16px · Secondary 12–13px): เนื้อหาที่อ่านไล่ (ทุกอย่างใน .md = รายงาน/research/insight
 *      + ประเด็นสำคัญจากบทวิเคราะห์ .sd-points) ≥ 14px · ข้อความรองอื่น ๆ (p li td dd ≥ 20 ตัวอักษร) ≥ 12px
 *   6) ประเด็นสำคัญ (key takeaways) ของแต่ละหน้า: มี · มองเห็น · กว้าง ≥ 260px (ไม่ถูกบีบเป็นคอลัมน์แคบ)
 *      · ข้อความหลักของกล่อง (ตัวใหญ่สุด) ≥ 15px · ข้อความในกล่องไม่ต่ำกว่า 12px (brief: Small metadata ≥ 11–12px)
 *
 * สถานะ: login (cookie session ทดสอบบัญชี .invalid — scripts/test-web-lib.mjs) — ไม่ใช้ ?_preview= ใน URL (กัน token หลุดใน log)
 * ใช้: node scripts/test-detail-density.mjs --base http://localhost:3100 [--seed 20261201] [--random 4] [--stocks 4] [--insights 2]
 *        [--paths /stock/NVDA,/best-price] [--widths 360,390] [--all-pages] [--no-sweep]
 * exit 0 = ผ่าน · 1 = มีจุดไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import { chromium } from "playwright-core";
import { baseUrl, redact, browserPath, memberCookie, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const SEED = Number(opt("seed", "20261201"));
const N_RANDOM = Number(opt("random", "4"));
const N_STOCKS = Number(opt("stocks", "4"));
const N_INSIGHTS = Number(opt("insights", "2"));
const PATHS_ARG = opt("paths", null);
const WIDTHS_ARG = opt("widths", null);

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
// ข้อความ error ของ playwright มี URL อยู่ — ปิด token/อีเมลเสมอ
const mask = (s) => redact(s).replace(/_preview=[^&\s"']+/g, "_preview=***").replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "***");

// สุ่มแบบมี seed (mulberry32)
let s = SEED >>> 0;
const rand = () => {
  s = (s + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list, n) => {
  const a = [...list];
  const out = [];
  while (a.length && out.length < n) out.push(a.splice(Math.floor(rand() * a.length), 1)[0]);
  return out;
};

const FIXED_WIDTHS = [360, 390, 768, 1024];
const RANDOM_WIDTHS = Array.from({ length: N_RANDOM }, () => 320 + Math.floor(rand() * (1440 - 320)));
const WIDTHS = WIDTHS_ARG ? WIDTHS_ARG.split(",").map(Number) : [...FIXED_WIDTHS, ...RANDOM_WIDTHS];

/** ประเด็นสำคัญของแต่ละชนิดหน้า + ต้องมีสารบัญไหม */
const KIND = [
  { re: /^\/stock\//, toc: true, keys: "#summary .sd-cards" },
  { re: /^\/research\//, toc: true, keys: ".rs-keys" },
  { re: /^\/insights\/[^/]+/, toc: true, keys: ".ins-tldr" },
  { re: /^\/best-price/, toc: false, keys: ".bp-read-grid" },
];

// ---------------- ตัววัดที่รันในหน้า ----------------
/* eslint-disable no-undef */
function measure({ keysSel, tocRequired }) {
  const vw = document.documentElement.clientWidth;
  const label = (el) => {
    let t = el.tagName.toLowerCase();
    if (el.id) t += "#" + el.id;
    else if (typeof el.className === "string" && el.className.trim()) t += "." + el.className.trim().split(/\s+/).slice(0, 2).join(".");
    const sec = el.closest("section[id]");
    return sec && sec !== el ? `${t} in #${sec.id}` : t;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    for (let a = el; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
    }
    return true;
  };
  const srOnly = (el) => !!el.closest(".u-sr, .visually-hidden, [aria-hidden='true']");
  /** กล่องเลื่อน/ตัดแนวนอนที่อยู่ใต้ html/body */
  const scroller = (el) => {
    for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const ox = getComputedStyle(a).overflowX;
      if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") return a;
    }
    return null;
  };
  const out = { overflow: [], tables: [], headings: [], toc: [], font: [], keys: [] };
  const main = document.querySelector("main") || document.body;

  // 1) ล้นแนวนอน
  for (const el of document.body.querySelectorAll("*")) {
    if (!visible(el) || srOnly(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.position === "fixed") continue;
    const b = el.getBoundingClientRect();
    if ((b.right > vw + 1 || b.left < -1) && !scroller(el)) out.overflow.push(`${label(el)} l=${Math.round(b.left)} r=${Math.round(b.right)} vw=${vw}`);
  }

  // 2) ตาราง
  for (const t of main.querySelectorAll("table")) {
    if (!visible(t)) continue;
    const b = t.getBoundingClientRect();
    const sc = scroller(t);
    const ox = sc ? getComputedStyle(sc).overflowX : "";
    if (sc && (ox === "auto" || ox === "scroll")) {
      const sb = sc.getBoundingClientRect();
      if (sb.right > vw + 1 || sb.left < -1) out.tables.push(`${label(t)}: กล่องเลื่อน ${label(sc)} เองล้นจอ (r=${Math.round(sb.right)})`);
      continue;
    }
    const parent = t.parentElement.getBoundingClientRect();
    if (b.right > Math.min(vw, parent.right) + 1 || b.left < -1)
      out.tables.push(`${label(t)} กว้าง ${Math.round(b.width)}px เกินพื้นที่ ${Math.round(Math.min(vw, parent.right) - parent.left)}px และไม่อยู่ในกล่อง overflow-x:auto${sc ? ` (ถูกตัดโดย ${label(sc)} ${ox})` : ""}`);
  }

  // 2b) ช่องตารางถูกบีบจนตัวอักษรเรียงทีละตัว (ตารางพอดีจอแต่อ่านไม่ได้ — best-price ที่ 390px ก่อนแก้)
  //     นับบรรทัดจริงของข้อความในช่อง: ≥ 3 บรรทัด และบรรทัดละไม่ถึง 2 ตัวอักษรโดยเฉลี่ย = ถูกบีบ
  for (const cell of main.querySelectorAll("td, th")) {
    if (!visible(cell) || srOnly(cell)) continue;
    // วัดราย text node (ป้าย/ชิปที่ตั้งใจเรียงซ้อนกันหลายแถวไม่นับ — นับเฉพาะคำเดียวที่ถูกหักหลายบรรทัด)
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const chars = t.textContent.replace(/\s+/g, "").length;
      if (chars < 3) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).map((r) => Math.round(r.top)));
      // ตัวเลขชิ้นเดียว (33.4 · +11.2% · 0.9x) ถูกหักขึ้นบรรทัดใหม่ = คอลัมน์แคบกว่าตัวเลข ก็นับว่าถูกบีบ
      const numSplit = tops.size >= 2 && /^[+\-−]?[\d.,]+[%x]?$/.test(t.textContent.trim());
      if ((tops.size >= 3 && chars < tops.size * 2) || numSplit) {
        out.tables.push(`ช่องตารางถูกบีบ ${label(cell)} กว้าง ${Math.round(cell.getBoundingClientRect().width)}px "${t.textContent.trim().slice(0, 20)}" ${chars} ตัวอักษร ${tops.size} บรรทัด`);
        break;
      }
    }
  }

  // 3) หัวข้อ
  const hs = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")];
  const h1s = hs.filter((h) => h.tagName === "H1");
  if (h1s.length !== 1) out.headings.push(`h1 มี ${h1s.length} ตัว: ${h1s.map((h) => `"${h.textContent.trim().slice(0, 50)}"`).join(", ")}`);
  let prev = 0;
  for (const h of hs) {
    const lv = Number(h.tagName[1]);
    if (prev && lv > prev + 1) out.headings.push(`หัวข้อกระโดด h${prev}→h${lv}: ${label(h)} "${h.textContent.trim().slice(0, 50)}"`);
    prev = lv;
  }

  // 4) สารบัญ
  const toc = document.querySelector('nav[aria-label="หัวข้อในหน้านี้"]');
  if (!toc) {
    if (tocRequired) out.toc.push("ไม่มีสารบัญ (nav หัวข้อในหน้านี้)");
  } else {
    const links = [...toc.querySelectorAll('a[href^="#"]')];
    if (links.length < 2) out.toc.push(`สารบัญมีลิงก์ ${links.length} อัน`);
    const ids = new Set();
    for (const a of links) {
      const id = decodeURIComponent(a.getAttribute("href").slice(1));
      ids.add(id);
      const target = document.getElementById(id);
      if (!target) out.toc.push(`ลิงก์สารบัญ #${id} ไม่มีปลายทาง`);
      else if (!/^H[1-3]$/.test(target.tagName) && !target.querySelector("h2, h3")) out.toc.push(`ลิงก์สารบัญ #${id} ไม่ได้พาไปที่หัวข้อ`);
      if (!a.textContent.trim()) out.toc.push(`ลิงก์สารบัญ #${id} ไม่มีข้อความ`);
    }
    for (const sec of main.querySelectorAll("section[id]")) {
      if (!visible(sec) || sec.closest("details:not([open])")) continue;
      const h2 = sec.querySelector(":scope > h2, :scope > * > h2, :scope > * > * > h2");
      if (h2 && !h2.classList.contains("u-sr") && !ids.has(sec.id)) out.toc.push(`section #${sec.id} "${h2.textContent.trim().slice(0, 40)}" ไม่อยู่ในสารบัญ`);
    }
  }

  // 5) ขนาดตัวอักษรเนื้อหา
  const seen = new Set();
  for (const el of main.querySelectorAll("p, li, td, th, dd, blockquote")) {
    if (!visible(el) || srOnly(el)) continue;
    const body = !!el.closest(".md, .sd-points");
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
    if (own.length < (body ? 8 : 20)) continue;
    const minBody = body ? 14 : 12;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < minBody) {
      const k = `${label(el)} ${fs}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.font.push(`${body ? "เนื้อหา" : "ข้อความรอง"} ${label(el)} ${fs}px < ${minBody}px "${own.slice(0, 40)}"`);
      }
    }
  }

  // 6) ประเด็นสำคัญ
  if (keysSel) {
    const k = [...document.querySelectorAll(keysSel)].find(visible);
    if (!k) out.keys.push(`ไม่พบประเด็นสำคัญ (${keysSel})`);
    else {
      const w = k.getBoundingClientRect().width;
      if (w < Math.min(260, vw - 32)) out.keys.push(`ประเด็นสำคัญ ${label(k)} กว้าง ${Math.round(w)}px`);
      const texts = [...k.querySelectorAll("*")].filter(
        (e) => visible(e) && !srOnly(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      );
      if (!texts.length) out.keys.push(`ประเด็นสำคัญ ${label(k)} ไม่มีข้อความ`);
      else {
        const sizes = texts.map((e) => parseFloat(getComputedStyle(e).fontSize));
        if (Math.max(...sizes) < 15) out.keys.push(`ประเด็นสำคัญ ${label(k)} ข้อความใหญ่สุด ${Math.max(...sizes)}px < 15px`);
        const i = texts.findIndex((e, j) => sizes[j] < 12 && e.textContent.trim().length >= 8);
        if (i >= 0) out.keys.push(`ประเด็นสำคัญ ${label(texts[i])} ${sizes[i]}px < 12px "${texts[i].textContent.trim().slice(0, 30)}"`);
      }
    }
  }
  return out;
}
/* eslint-enable no-undef */

const browser = await chromium.launch({ executablePath: exe, headless: true });
const MEMBER = await memberCookie(BASE);
if (!MEMBER) {
  console.error("ไม่มี AUTH_SECRET ใน env/.env — สร้าง session ทดสอบไม่ได้");
  await browser.close();
  process.exit(2);
}

async function newPage(width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await blockAccessLog(ctx);
  await ctx.addCookies([MEMBER]);
  return { ctx, page: await ctx.newPage() };
}

/** ลิงก์ภายในจากหน้ารายการ (ไม่เดา ticker/slug) */
async function linksFrom(listPath, re) {
  const { ctx, page } = await newPage(1280);
  try {
    await page.goto(BASE + listPath, { waitUntil: "networkidle", timeout: 180000 });
    const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
    return [...new Set(hrefs.filter((h) => re.test(h)).map((h) => h.split(/[?#]/)[0]))];
  } catch (e) {
    console.error(`เปิด ${listPath} ไม่ได้: ${mask(e.message).slice(0, 160)}`);
    return [];
  } finally {
    await ctx.close();
  }
}

let PAGES;
let SWEEP = [];
if (PATHS_ARG) PAGES = PATHS_ARG.split(",");
else {
  const stocks = (await linksFrom("/stocks", /^\/stock\/[A-Z0-9.\-]+$/)).filter((p) => p !== "/stock/NVDA");
  const insights = await linksFrom("/insights", /^\/insights\/[^/?#]+$/);
  PAGES = ["/stock/NVDA", ...pick(stocks, N_STOCKS), "/research/ai-financing-web", "/best-price", ...pick(insights, N_INSIGHTS)];
  // --all-pages: หน้าหลักอื่นด้วย (ไม่บังคับสารบัญ) — ตรวจข้อ 1, 2, 3, 5 ตอนเปิด <details> ทุกอัน ซึ่ง test-responsive ไม่ได้เปิด
  if (args.includes("--all-pages"))
    PAGES.push("/", "/stocks", "/track-record", "/insights", "/watchlist", "/methodology", "/request", "/connect", "/donate");
  if (!args.includes("--no-sweep")) SWEEP = ["/stock/NVDA", ...stocks, ...insights, "/research/ai-financing-web", "/best-price"];
}
console.log(`seed ${SEED} · ความกว้าง ${WIDTHS.join(" ")} (สุ่ม: ${WIDTHS_ARG ? "-" : RANDOM_WIDTHS.join(" ")})`);
console.log(`หน้า: ${PAGES.join(" ")}`);

let failCount = 0;
let fatal = false;
try {
  for (const p of PAGES) {
    const kind = KIND.find((k) => k.re.test(p)) ?? { toc: false, keys: null };
    for (const w of WIDTHS) {
      const { ctx, page } = await newPage(w);
      const where = `${p} @${w}`;
      try {
        const r = await page.goto(BASE + p, { waitUntil: "networkidle", timeout: 180000 });
        if (!r || r.status() >= 400) {
          console.log(`FAIL ${where} status ${r?.status() ?? "-"}`);
          failCount++;
          continue;
        }
        await page.waitForFunction(() => !document.querySelector(".page-loading"), null, { timeout: 15000 }).catch(() => {});
        // เปิดทุกส่วนที่พับไว้ (รวมส่วนที่โหลดเนื้อหาเมื่อเปิด) แล้วรอให้โหลดจบ
        await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
        await page.waitForLoadState("networkidle").catch(() => {});
        await page.waitForFunction(() => !document.querySelector("[data-lazy-state='loading']"), null, { timeout: 15000 }).catch(() => {});
        const m = await page.evaluate(measure, { keysSel: kind.keys, tocRequired: kind.toc });
        // ส่วนที่โหลดเมื่อเปิด (components/LazyDetails) ต้องโหลดจบทุกอัน — ค้าง/พัง = ไม่ผ่าน
        m.lazy = await page.$$eval("[data-lazy-state]", (els) =>
          els.filter((e) => e.dataset.lazyState !== "done").map((e) => `${e.closest("details")?.id || "แหล่งข้อมูล"}: สถานะ ${e.dataset.lazyState}`)
        );
        const groups = Object.entries(m).filter(([, v]) => v.length);
        const n = groups.reduce((a, [, v]) => a + v.length, 0);
        failCount += n;
        console.log(`${n ? "FAIL" : "ok  "} ${where}${n ? ` · ${n} จุด` : ""}`);
        for (const [k, v] of groups) for (const msg of v.slice(0, 6)) console.log(`     ${k}: ${mask(msg)}`);
      } catch (e) {
        console.log(`FAIL ${where}: ${mask(e.message).slice(0, 160)}`);
        failCount++;
        fatal = true;
      } finally {
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}
// กวาด h1 ทุกหน้ารายละเอียด (HTML ที่เซิร์ฟเวอร์ส่ง รวมท่อนที่ stream มาทีหลัง · ไม่นับใน <script>)
if (SWEEP.length) {
  const cookie = `${MEMBER.name}=${MEMBER.value}`;
  const bad = [];
  for (let i = 0; i < SWEEP.length; i += 6) {
    await Promise.all(
      SWEEP.slice(i, i + 6).map(async (p) => {
        try {
          const r = await fetch(BASE + p, { headers: { cookie }, redirect: "manual" });
          const html = (await r.text()).replace(/<script[\s\S]*?<\/script>/g, "");
          const n = (html.match(/<h1[\s>]/g) || []).length;
          if (r.status !== 200 || n !== 1) bad.push(`${p} status ${r.status} h1 ${n} ตัว`);
        } catch (e) {
          bad.push(`${p}: ${mask(e.message).slice(0, 120)}`);
        }
      })
    );
  }
  failCount += bad.length;
  console.log(`${bad.length ? "FAIL" : "ok  "} กวาด h1 ${SWEEP.length} หน้า (หุ้น/insight ทุกตัว + research + best-price)${bad.length ? ` · ไม่ผ่าน ${bad.length}` : " · หน้าละ 1 ตัวทุกหน้า"}`);
  for (const b of bad.slice(0, 20)) console.log(`     h1: ${b}`);
}
console.log(
  `\n${failCount ? `ไม่ผ่าน ${failCount} จุด` : "ผ่านทั้งหมด"} · ${PAGES.length} หน้า × ${WIDTHS.length} ความกว้าง${SWEEP.length ? ` + กวาด h1 ${SWEEP.length} หน้า` : ""}`
);
process.exit(fatal ? 2 : failCount ? 1 : 0);
