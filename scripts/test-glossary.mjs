#!/usr/bin/env node
/**
 * ทดสอบศัพท์ที่กดดูคำอธิบายได้บนหน้าแรก (components/GlossaryText.tsx) ด้วย browser จริง
 * inbox 2026-11-30-redesign-all-pages ขั้น A ข้อ 2 · อ่านหน้าเว็บอย่างเดียว ไม่แตะ DB
 *
 * ใช้: เปิดเว็บที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-glossary.mjs --base http://localhost:3100 [--terms "SPV,HBM,wafer,DRAM,data center,moratorium"] [--widths 1440,390] [--path /stock/NVDA]
 *   --path = หน้าอื่นที่ใช้ GlossaryText (ค่าเริ่มต้น หน้าแรก) เช่นหน้าหุ้น /stock/<ticker>
 *
 * ทุกคำที่ขอ (ไม่ใส่ --terms = 6 คำในคำสั่งของเจ้าของ) ที่ปรากฏบนหน้าแรก ณ ตอนรัน:
 *   1) เป็นปุ่มจริง (<button>, ไม่ disabled, tabIndex ≥ 0) มี aria-controls/aria-expanded
 *   2) hover อย่างเดียวไม่เปิดคำอธิบาย (ไม่พึ่ง hover)
 *   3) คลิก/แตะ → คำอธิบายขึ้น มีชื่อศัพท์ + ความหมาย · aria-expanded=true · คลิกซ้ำ = ปิด
 *   4) กด Tab จากต้นหน้าไปถึงศัพท์ได้ (เดินคีย์บอร์ดจริง ไม่ใช่ .focus())
 *   5) Enter เปิด · Esc ปิด (โฟกัสอยู่ที่ศัพท์) · Space เปิด · ปุ่ม ✕ ในกล่องปิด + โฟกัสกลับศัพท์
 * คำที่ไม่อยู่บนหน้าแรกตอนนี้ (เนื้อหามาจาก DB เปลี่ยนตาม insight) → รายงานว่า "ไม่ปรากฏ" แล้วทดสอบกับศัพท์ที่มีจริงแทน
 * ไม่มีศัพท์เลยสักคำบนหน้า = ไม่ผ่าน (ตรวจอะไรไม่ได้)
 * exit 0 = ผ่าน · 1 = มีจุดไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import { chromium } from "playwright-core";
import { baseUrl, redact, withTok, browserPath, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const WANT = opt("terms", "SPV,HBM,wafer,DRAM,data center,moratorium")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const WIDTHS = opt("widths", "1440,390").split(",").map(Number);
const PATH = opt("path", "/");

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
const browser = await chromium.launch({ executablePath: exe, headless: true });
const failures = [];
const fail = (where, msg) => failures.push(`${where}: ${msg}`);
const errors = [];

/** สถานะของศัพท์ทุกตัวบนหน้า (ตาม DOM order) */
const listTerms = () =>
  [...document.querySelectorAll(".gl-term")].map((b, i) => ({
    i,
    text: b.textContent.trim(),
    tag: b.tagName,
    disabled: b.disabled,
    tabIndex: b.tabIndex,
    controls: b.getAttribute("aria-controls"),
    expanded: b.getAttribute("aria-expanded"),
  }));

const norm = (s) => s.toLowerCase().replace(/s$/, "");
/** ศัพท์บนหน้าตรงกับคำที่ขอไหม (รูปพหูพจน์/HBM3e นับเป็นคำเดียวกัน) */
const matches = (want, text) => {
  const w = norm(want);
  const t = norm(text);
  return t === w || t.startsWith(w) || (w === "data center" && /^data cent(er|re)/.test(t));
};

async function defState(page, idx) {
  return page.evaluate((i) => {
    const b = document.querySelectorAll(".gl-term")[i];
    const d = document.getElementById(b.getAttribute("aria-controls"));
    const r = d?.getBoundingClientRect();
    return {
      expanded: b.getAttribute("aria-expanded"),
      shown: !!d && !d.hidden && r.height > 0,
      text: d ? d.textContent.trim() : "",
      focusIsTerm: document.activeElement === b,
    };
  }, idx);
}

async function testTerm(page, t, where) {
  const label = `${where} "${t.text}"`;
  if (t.tag !== "BUTTON") fail(label, `ไม่ใช่ปุ่ม (${t.tag})`);
  if (t.disabled) fail(label, "ปุ่ม disabled");
  if (t.tabIndex < 0) fail(label, `tabIndex ${t.tabIndex} — คีย์บอร์ดไปไม่ถึง`);
  if (!t.controls) fail(label, "ไม่มี aria-controls");
  const btn = page.locator(".gl-term").nth(t.i);
  await btn.scrollIntoViewIfNeeded();

  // 2) hover อย่างเดียว
  await btn.hover();
  await page.waitForTimeout(250);
  let s = await defState(page, t.i);
  if (s.shown || s.expanded === "true") fail(label, "เปิดคำอธิบายด้วย hover (ต้องคลิก/แตะ/คีย์บอร์ดเท่านั้น)");

  // 3) คลิกเปิด / คลิกซ้ำปิด
  await btn.click();
  await page.waitForTimeout(150);
  s = await defState(page, t.i);
  if (!s.shown) fail(label, "คลิกแล้วคำอธิบายไม่ขึ้น");
  if (s.expanded !== "true") fail(label, "คลิกแล้ว aria-expanded ไม่เป็น true");
  if (s.shown && s.text.length < t.text.length + 10) fail(label, `คำอธิบายสั้นผิดปกติ: "${s.text}"`);
  await btn.click();
  await page.waitForTimeout(150);
  s = await defState(page, t.i);
  if (s.shown || s.expanded !== "false") fail(label, "คลิกซ้ำแล้วคำอธิบายไม่ปิด");

  // 5) คีย์บอร์ด: Enter เปิด → Esc ปิด · Space เปิด → ✕ ปิด
  await btn.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
  s = await defState(page, t.i);
  if (!s.shown || s.expanded !== "true") fail(label, "Enter แล้วคำอธิบายไม่ขึ้น");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  s = await defState(page, t.i);
  if (s.shown || s.expanded !== "false") fail(label, "Esc แล้วคำอธิบายไม่ปิด");
  if (!s.focusIsTerm) fail(label, "Esc แล้วโฟกัสไม่อยู่ที่ศัพท์");

  await btn.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  s = await defState(page, t.i);
  if (!s.shown || s.expanded !== "true") fail(label, "Space แล้วคำอธิบายไม่ขึ้น");
  const x = page.locator(`[id="${t.controls}"] .gl-def-x`);
  if ((await x.count()) === 0) fail(label, "ไม่มีปุ่ม ✕ ในกล่องคำอธิบาย");
  else {
    await x.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    s = await defState(page, t.i);
    if (s.shown) fail(label, "ปุ่ม ✕ (Enter) ไม่ปิดคำอธิบาย");
    if (!s.focusIsTerm) fail(label, "ปิดด้วย ✕ แล้วโฟกัสไม่กลับศัพท์");
  }
}

/** 4) เดิน Tab จากต้นหน้า บันทึกศัพท์ (index) ที่ไปถึง */
async function tabWalk(page, maxSteps = 600) {
  await page.evaluate(() => {
    document.activeElement?.blur?.();
    window.scrollTo(0, 0);
  });
  await page.locator("body").click({ position: { x: 1, y: 1 } }).catch(() => {});
  const reached = new Set();
  let last = null;
  let first = null;
  for (let n = 0; n < maxSteps; n++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const a = document.activeElement;
      const all = [...document.querySelectorAll(".gl-term")];
      return { idx: all.indexOf(a), key: a ? `${a.tagName}#${a.id}|${(a.textContent || "").slice(0, 30)}|${all.indexOf(a)}` : null };
    });
    if (r.idx >= 0) reached.add(r.idx);
    // วนกลับมาต้นหน้า = เดินครบรอบแล้ว
    if (n > 5 && r.key === last) break;
    if (n > 5 && r.key && r.key === first) break;
    first = first ?? r.key;
    last = r.key;
  }
  return reached;
}

try {
  console.log(`base=${BASE} browser=${exe.split(/[\\/]/).pop()} · คำที่ขอ: ${WANT.join(", ")} · ความกว้าง ${WIDTHS.join(", ")}`);
  for (const width of WIDTHS) {
    const where = `@${width}`;
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", hasTouch: width < 760 });
    await blockAccessLog(ctx);
    const page = await ctx.newPage();
    page.on("console", (m) => {
      if (m.type() === "error" && !/favicon\.ico/.test(m.location()?.url || "")) errors.push(redact(`[${where}] ${m.text().slice(0, 200)}`));
    });
    page.on("pageerror", (e) => errors.push(redact(`[${where} pageerror] ${String(e).slice(0, 200)}`)));
    const r = await page.goto(BASE + withTok(PATH), { waitUntil: "networkidle", timeout: 180000 });
    if (!r || r.status() >= 400) throw new Error(`${PATH} ตอบ ${r && r.status()}`);
    // ศัพท์ในส่วนที่พับไว้ (<details> เช่น /connect "ความปลอดภัยและข้อจำกัด") — กางทุกส่วนก่อน ให้ทดสอบได้ทุกคำบนหน้า
    await page.evaluate(() => document.querySelectorAll("details:not([open])").forEach((d) => (d.open = true)));
    await page.waitForTimeout(100);
    const terms = await page.evaluate(listTerms);
    if (terms.length === 0) {
      fail(where, `ไม่มีศัพท์ที่กดได้บน ${PATH} เลย`);
      await ctx.close();
      continue;
    }
    const onPage = [...new Set(terms.map((t) => t.text))];
    const found = WANT.filter((w) => terms.some((t) => matches(w, t.text)));
    const missing = WANT.filter((w) => !found.includes(w));
    // ทดสอบ: ตัวแรกของแต่ละคำที่ขอ + ตัวแรกของศัพท์อื่นทุกคำที่มีจริง (ครอบคลุมทุกคำบนหน้า)
    const targets = [];
    const seen = new Set();
    for (const t of terms) {
      const k = norm(t.text);
      if (seen.has(k)) continue;
      seen.add(k);
      targets.push(t);
    }
    const reached = await tabWalk(page);
    for (const t of targets) {
      if (!reached.has(t.i)) fail(`${where} "${t.text}"`, "กด Tab จากต้นหน้าไปไม่ถึง");
      await testTerm(page, t, where);
    }
    console.log(
      `${where}: ศัพท์บนหน้า ${terms.length} ปุ่ม (${onPage.join(", ")}) · ทดสอบ ${targets.length} คำ · Tab ถึง ${targets.filter((t) => reached.has(t.i)).length}/${targets.length}`
    );
    console.log(`${where}: คำที่ขอและพบ ${found.length}/${WANT.length}: ${found.join(", ") || "-"}${missing.length ? ` · ไม่ปรากฏบน ${PATH} ตอนนี้: ${missing.join(", ")}` : ""}`);
    await ctx.close();
  }
} catch (e) {
  console.error(redact(`ตั้งค่า/เชื่อมต่อไม่ได้: ${e?.message ?? e}`));
  await browser.close();
  process.exit(2);
}
await browser.close();
for (const e of errors) fail("console", e);
if (failures.length) {
  console.log(`\nไม่ผ่าน ${failures.length} จุด:`);
  for (const f of failures) console.log("  - " + f);
  process.exit(1);
}
console.log("\nผ่านทั้งหมด");
