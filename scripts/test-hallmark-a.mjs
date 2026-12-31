#!/usr/bin/env node
/**
 * ผลตรวจ Hallmark กอง ก 4 ข้อ (inbox 2026-12-30-hallmark-fix-a · docs/hallmark-audit-2026-12-30.md)
 * ไม่เปิด reduced motion โดยตั้งใจ — เทสอื่นเปิดไว้จึงมองไม่เห็นบั๊กของคนทั่วไป
 *
 * ใช้: เปิดเว็บที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-hallmark-a.mjs --base http://localhost:3100 [--ticker NVDA] [--slugs a,b]
 *
 *   1) หน้าหุ้น: จุด bear/base/bull · เส้นราคา · แถบโซน · แถบ margin มองเห็น
 *   2) คำศัพท์ .gl โฟกัสด้วยคีย์บอร์ด: มี outline และคอนทราสต์กับพื้น ≥ 3:1 (สว่าง+มืด)
 *   3) ภาพ insight: bundle ไม่โหลด = เห็นค่าจริง · bundle โหลด = เลื่อนถึงแล้วขึ้นครบ ไม่มี hydration error
 *   4) กราฟการเงิน: bundle ไม่โหลด / โหลด = แท่ง ตัวเลข จุด มองเห็น
 * "bundle ไม่โหลด" = บล็อก /_next/static/*.js แต่ inline script ยังทำงาน
 * อ่าน DB อย่างเดียว · exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import { createClient } from "@libsql/client";
import { chromium } from "playwright-core";
import { ROOT, envValue, baseUrl, redact, withTok, browserPath, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const TICKER = opt("ticker", "NVDA").toUpperCase();
const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
};

/** หน้าที่เลือก: ครอบภาพทั้ง 5 ชนิดด้วยจำนวนหน้าน้อยที่สุด (เฉพาะรายงานที่มีคำศัพท์) */
async function pickSlugs() {
  const url = envValue("TURSO_DATABASE_URL") || `file:${ROOT.split("\\").join("/")}/data/stock.db`;
  const db = createClient({ url, authToken: envValue("TURSO_AUTH_TOKEN") || undefined });
  const rows = (await db.execute("SELECT slug, visuals_json FROM hints WHERE visuals_json IS NOT NULL AND glossary_json IS NOT NULL")).rows;
  const left = rows.map((r) => ({ slug: String(r.slug), types: new Set(JSON.parse(String(r.visuals_json)).map((v) => v.type)) }));
  const have = new Set();
  const out = [];
  for (;;) {
    const gain = (x) => [...x.types].filter((t) => !have.has(t)).length;
    const best = left.sort((a, b) => gain(b) - gain(a) || a.slug.localeCompare(b.slug))[0];
    if (!best || gain(best) === 0) return out;
    out.push(best.slug);
    best.types.forEach((t) => have.add(t));
  }
}

let browser;
async function open(path, { scheme = "light", width = 1280, noBundle = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
  await blockAccessLog(ctx);
  if (noBundle) await ctx.route(/\/_next\/static\/.*\.js/, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  if (!noBundle) {
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  }
  const r = await page.goto(BASE + withTok(path), { waitUntil: "networkidle", timeout: 120000 });
  if (!r || r.status() !== 200) throw new Error(`${path} ตอบ ${r && r.status()}`);
  return { ctx, page, errors };
}
const openDetails = (page, sel) =>
  page.evaluate((s) => {
    for (const el of document.querySelectorAll(s)) for (let p = el; p; p = p.parentElement) if (p.tagName === "DETAILS") p.open = true;
  }, sel);

/* eslint-disable no-undef */
/** ต่อ selector: จำนวน + จำนวนที่มองไม่เห็น (กว้าง/สูง ~0 หรือความทึบรวมกับบรรพบุรุษ ~0) — เกณฑ์ต่ำเพราะบางชิ้นจางโดยตั้งใจ (แท่งกราฟ .35, ขั้นที่ไม่ได้เลือก) */
function unseen(selectors) {
  return selectors.map((sel) => {
    const els = [...document.querySelectorAll(sel)];
    const bad = els.filter((el) => {
      const r = el.getBoundingClientRect();
      let o = 1;
      for (let p = el; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
      return r.width < 0.5 || r.height < 0.5 || o < 0.05;
    }).length;
    return { sel, n: els.length, bad };
  });
}

/** คอนทราสต์ของ outline ตอนโฟกัส กับพื้นหลังรอบคำ และพื้นที่ไฮไลต์ของคำเอง */
function focusRing(el) {
  const rgba = (c) => {
    const m = c.match(/[\d.]+/g).map(Number);
    return [m[0], m[1], m[2], m[3] ?? 1];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const lum = (c) => {
    const [r, g, b] = c.slice(0, 3).map((v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const layers = [];
  for (let p = el.parentElement; p; p = p.parentElement) layers.unshift(rgba(getComputedStyle(p).backgroundColor));
  const around = layers.reduce((under, top) => over(top, under), [255, 255, 255, 1]);
  const s = getComputedStyle(el);
  const inside = over(rgba(s.backgroundColor), around);
  const ring = rgba(s.outlineColor);
  return {
    visible: el.matches(":focus-visible"),
    style: s.outlineStyle,
    width: parseFloat(s.outlineWidth),
    ratio: Math.min(ratio(over(ring, around), around), ratio(over(ring, inside), inside)),
  };
}

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}

function report(where, res, { min = 1 } = {}) {
  for (const x of res) {
    check(x.n >= min, `${where}: ไม่พบ ${x.sel}`);
    check(x.bad === 0, `${where}: ${x.sel} มองไม่เห็น ${x.bad}/${x.n}`);
  }
  console.log(`${where}: ${res.map((x) => `${x.sel} ${x.n - x.bad}/${x.n}`).join(" · ")}`);
}

const LADDER = [".ladder-dot", ".ladder-price", ".ladder-zone", ".sd .meter .fill"];
const CHART = [".chart-card .chart-bar", ".chart-card .chart-val", ".chart-card .chart-dot"];
const HV = [".hv-bar", ".hv-cmp-bar", ".hv-cmp-tip", ".hv-delta", ".hv-node", ".hv-edge-label", ".hv-mark i", ".hv-tl-dot", ".hv-tl-cum"];

try {
  const slugs = opt("slugs", null)?.split(",") ?? (await pickSlugs());
  if (!slugs.length) throw new Error("ไม่มี insight ที่มีภาพและคำศัพท์ใน DB");
  browser = await chromium.launch({ executablePath: exe, headless: true });
  console.log(`base=${BASE} · ticker ${TICKER} · insights ${slugs.join(", ")}`);

  // 1) + 4) หน้าหุ้น
  for (const width of [1280, 390]) {
    for (const noBundle of [false, true]) {
      const where = `${TICKER} ${width}px${noBundle ? " bundle ไม่โหลด" : ""}`;
      const s = await open(`/stock/${TICKER}`, { width, noBundle });
      await openDetails(s.page, ".ladder-track, .sd .meter, .chart-card");
      await s.page.locator(".ladder-track").first().evaluate((e) => e.scrollIntoView({ block: "center" }));
      await s.page.waitForTimeout(2000);
      report(`[1] ${where}`, await s.page.evaluate(unseen, LADDER));
      await s.page.locator(".chart-card").first().evaluate((e) => e.scrollIntoView({ block: "center" }));
      await s.page.waitForTimeout(2000);
      report(`[4] ${where}`, await s.page.evaluate(unseen, CHART));
      check(s.errors.length === 0, `${where}: error ${s.errors.join(" | ")}`);
      await s.ctx.close();
    }
  }

  // 2) โฟกัสคำศัพท์
  for (const scheme of ["light", "dark"]) {
    const s = await open(`/insights/${slugs[0]}`, { scheme });
    const gl = s.page.locator(".gl").first();
    await s.page.keyboard.press("Shift"); // บอก browser ว่าใช้คีย์บอร์ด → :focus-visible
    await gl.focus();
    await s.page.waitForTimeout(500);
    const f = await gl.evaluate(focusRing);
    check(f.visible && f.style !== "none" && f.width >= 2, `[2] ${scheme}: ไม่มี outline ตอนโฟกัส (${f.style} ${f.width}px)`);
    check(f.ratio >= 3, `[2] ${scheme}: คอนทราสต์ outline ${f.ratio.toFixed(2)}:1 < 3:1`);
    console.log(`[2] ${scheme}: outline ${f.style} ${f.width}px คอนทราสต์ ${f.ratio.toFixed(2)}:1`);
    await s.ctx.close();
  }

  // 3) ภาพ insight
  const seen = new Set();
  for (const slug of slugs) {
    for (const noBundle of [true, false]) {
      const where = `[3] ${slug}${noBundle ? " bundle ไม่โหลด" : ""}`;
      const s = await open(`/insights/${slug}`, { noBundle });
      const figs = s.page.locator(".hv");
      const n = await figs.count();
      check(n > 0, `${where}: ไม่มีภาพ .hv`);
      if (!noBundle) {
        for (let i = 0; i < n; i++) {
          await figs.nth(i).evaluate((e) => e.scrollIntoView({ block: "center" }));
          await s.page.waitForTimeout(3500); // animation ที่หน่วงนานสุด ~3 วินาที
        }
      }
      const res = (await s.page.evaluate(unseen, HV)).filter((x) => x.n > 0);
      res.forEach((x) => seen.add(x.sel));
      report(where, res);
      const counts = await s.page.evaluate(() => [...document.querySelectorAll(".hv-bar-v, .hv-cmp-v .k-after, .hv-tl-v")].map((e) => e.textContent.trim()));
      const zero = counts.filter((t) => /^0(\s|$)/.test(t)).length;
      check(zero === 0, `${where}: ตัวเลขในภาพค้างเป็น 0 จำนวน ${zero}/${counts.length}`);
      check(s.errors.length === 0, `${where}: error ${s.errors.join(" | ")}`);
      await s.ctx.close();
    }
  }
  console.log(`[3] ชิ้นส่วนภาพที่ได้ตรวจ: ${[...seen].join(" ")}`);
} catch (e) {
  console.error("ตั้งค่า/เชื่อมต่อไม่ได้:", redact(String(e)));
  await browser?.close();
  process.exit(2);
}
await browser.close();

if (failures.length) {
  console.log(`\nไม่ผ่าน ${failures.length} จุด:`);
  for (const f of failures) console.log("  - " + redact(f));
  process.exit(1);
}
console.log("\nผ่านทั้งหมด");
