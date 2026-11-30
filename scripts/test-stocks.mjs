#!/usr/bin/env node
/**
 * หน้าสำรวจหุ้น /stocks (docs/design-brief.md PAGE 2) — ตัวเลขตรง DB + ค้นหา/กรอง/เรียง/watchlist ยังใช้ได้
 * inbox 2026-11-30-redesign-all-pages ขั้น C · ไม่มีตัวเลขคงที่ในเทส: query DB เอง (อ่านอย่างเดียว) ณ ตอนรัน
 *
 * ใช้: เปิดเว็บที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-stocks.mjs --base http://localhost:3100
 *
 * ตรวจ:
 *   1) จำนวนบริษัท + ป้าย "รายงานฉบับล่าสุด" / "รอบทบทวนล่าสุด" (แยก <dt>) = DB
 *   2) ทุกแถว: ยืนยัน/อ่อนลง/หักล้าง + "ตัดสินแล้ว x/y" = ผลล่าสุดของแต่ละข้อ เฉพาะสมมติฐานหลัก (สูตรเดียวกับหน้าแรก) · x = ยืนยัน+อ่อนลง+หักล้าง
 *   3) ค้นหา (+ ?q= จากช่องค้นหาบนหัวเว็บ) · ตัวกรองมุมมอง/ผลตรวจ/กลุ่ม · เรียง · ล้างตัวกรอง · ไม่พบ → ลิงก์ขอวิเคราะห์ · ตัวกรองเขียนลง URL
 *   4) วิธีอ่านตาราง เปิด/ปิดด้วยคลิกและคีย์บอร์ด (ไม่พึ่ง hover) · ตอนเปิดที่ 390px ไม่ล้นจอ
 *   5) ทั้งแถวกดไปหน้าหุ้น · ≤1000px เป็นการ์ด (ไม่มีหัวตาราง) · login แล้วมีดาวติดตามครบทุกแถว (ไม่กดดาว — ไม่เขียน DB)
 * exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import { createClient } from "@libsql/client";
import { chromium } from "playwright-core";
import { ROOT, envValue, baseUrl, redact, withTok, browserPath, memberCookie, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));

const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
};

// ---------------- DB (อ่านอย่างเดียว) ----------------
const url = envValue("TURSO_DATABASE_URL") || `file:${ROOT.replace(/\\/g, "/")}/data/stock.db`;
const db = createClient({ url, authToken: envValue("TURSO_AUTH_TOKEN") || undefined });
const THESIS = ["assumption", "catalyst"];

async function fromDb() {
  const rs = await db.execute(`
    SELECT c.ticker, c.claim_type, c.claim, c.status
    FROM thesis_checks c JOIN reviews rv ON rv.id = c.review_id
    ORDER BY rv.review_date DESC, c.review_id DESC, c.id ASC`);
  const seen = new Set();
  const per = new Map();
  for (const r of rs.rows) {
    const k = `${r.ticker}|${String(r.claim).replace(/\s+/g, " ").trim()}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!THESIS.includes(r.claim_type)) continue;
    const t = per.get(r.ticker) ?? { c: 0, w: 0, b: 0, total: 0 };
    if (r.status === "confirmed") t.c++;
    else if (r.status === "weakened") t.w++;
    else if (r.status === "broken") t.b++;
    t.total++;
    per.set(r.ticker, t);
  }
  const stocks = Number((await db.execute("SELECT COUNT(*) AS n FROM stocks")).rows[0].n);
  const lastRun = (await db.execute("SELECT MAX(run_date) AS d FROM research_runs")).rows[0].d;
  const lastReview = (await db.execute("SELECT MAX(review_date) AS d FROM reviews")).rows[0].d;
  return { per, stocks, lastRun, lastReview };
}

const fmtDate = (d) =>
  new Date(String(d).slice(0, 10) + "T00:00:00Z").toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

// ---------------- หน้าเว็บ ----------------
const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
const browser = await chromium.launch({ executablePath: exe, headless: true });
const errors = [];

async function open(width, path = "/stocks", cookie = null) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await blockAccessLog(ctx);
  if (cookie) await ctx.addCookies([cookie]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(redact(String(e).slice(0, 200))));
  const r = await page.goto(BASE + (cookie ? path : withTok(path)), { waitUntil: "networkidle", timeout: 180000 });
  if (!r || r.status() >= 400) throw new Error(`${path} ตอบ ${r && r.status()}`);
  return { ctx, page };
}

/** อ่านแถวที่แสดงอยู่ */
const readRows = (page) =>
  page.$$eval("tbody .xs-row", (rows) =>
    rows.map((tr) => {
      const n = (sel) => {
        const el = tr.querySelector(sel);
        return el ? Number(el.textContent.trim()) : null;
      };
      const mv = tr.querySelector(".xs-move");
      const mvText = mv ? mv.textContent.replace(/[▲▼•%+]/g, "").replace("−", "-").trim() : null;
      return {
        ticker: tr.querySelector(".xs-tk")?.textContent.trim(),
        name: tr.querySelector(".xs-name")?.textContent.trim(),
        view: tr.querySelector(".xs-vw .xs-view")?.textContent.trim() ?? null,
        c: n('.xs-c[data-s="confirmed"] b'),
        w: n('.xs-c[data-s="weakened"] b'),
        b: n('.xs-c[data-s="invalidated"] b'),
        dec: n(".xs-dec b"),
        of: tr.querySelector(".xs-dec .xs-of") ? Number(tr.querySelector(".xs-dec .xs-of").textContent.replace("/", "")) : null,
        move: mvText != null ? Number(mvText) : null,
        star: !!tr.querySelector(".xs-star .watch-btn"),
        href: tr.querySelector("a.xs-co")?.getAttribute("href"),
      };
    })
  );
const countText = (page) => page.locator(".xs-count").innerText();

try {
  const d = await fromDb();
  const { ctx, page } = await open(1440);

  // 1) หัวหน้า
  const meta = await page.$$eval(".xs-meta div", (ds) => ds.map((x) => [x.querySelector("dt").textContent.trim(), x.querySelector("dd").textContent.trim()]));
  const m = Object.fromEntries(meta);
  check(m["บริษัทที่ติดตาม"] === String(d.stocks), `จำนวนบริษัท: หน้าเว็บ ${m["บริษัทที่ติดตาม"]} ≠ DB ${d.stocks}`);
  check(m["รายงานฉบับล่าสุด"] === fmtDate(d.lastRun), `รายงานฉบับล่าสุด: ${m["รายงานฉบับล่าสุด"]} ≠ DB ${fmtDate(d.lastRun)}`);
  check(m["รอบทบทวนล่าสุด"] === fmtDate(d.lastReview), `รอบทบทวนล่าสุด: ${m["รอบทบทวนล่าสุด"]} ≠ DB ${fmtDate(d.lastReview)}`);

  // 2) ตัวเลขทุกแถว
  const all = await readRows(page);
  check(all.length === d.stocks, `จำนวนแถว ${all.length} ≠ DB ${d.stocks}`);
  let sumC = 0;
  for (const r of all) {
    const t = d.per.get(r.ticker);
    if (!t) {
      check(r.c == null, `${r.ticker}: DB ไม่มีผลตรวจ แต่หน้าเว็บแสดงตัวเลข`);
      continue;
    }
    const want = `${t.c}/${t.w}/${t.b} ${t.c + t.w + t.b}/${t.total}`;
    const got = `${r.c}/${r.w}/${r.b} ${r.dec}/${r.of}`;
    check(got === want, `${r.ticker}: ผลตรวจหน้าเว็บ ${got} ≠ DB ${want}`);
    check(r.dec === r.c + r.w + r.b, `${r.ticker}: ตัดสินแล้ว ${r.dec} ≠ ${r.c}+${r.w}+${r.b}`);
    sumC += r.c;
  }
  check(/^แสดง \d+ จาก \d+ บริษัท/.test(await countText(page)), "ข้อความจำนวนผลลัพธ์ผิดรูป");
  const sortedTk = [...all.map((r) => r.ticker)].sort((a, b) => a.localeCompare(b));
  check(all.map((r) => r.ticker).join() === sortedTk.join(), "เรียงตั้งต้นไม่ใช่ชื่อย่อ A–Z");

  // 3) ค้นหา
  const target = all.find((r) => r.ticker.length >= 3) ?? all[0];
  await page.fill("#stock-search", target.ticker.toLowerCase());
  await page.waitForTimeout(150);
  let rows = await readRows(page);
  check(rows.length >= 1 && rows.every((r) => r.ticker.toLowerCase().includes(target.ticker.toLowerCase()) || r.name.toLowerCase().includes(target.ticker.toLowerCase())), `ค้นหา ${target.ticker}: ผลไม่ตรง`);
  check(new URL(page.url()).searchParams.get("q") === target.ticker.toLowerCase(), "คำค้นไม่ถูกเขียนลง URL (?q=)");
  await page.click(".xs-search-x");
  check((await readRows(page)).length === all.length, "ปุ่มล้างคำค้นไม่คืนรายการทั้งหมด");

  // มุมมอง
  for (const v of ["bullish", "neutral", "bearish"]) {
    await page.selectOption(".xs-field:has-text('มุมมอง') select", v);
    rows = await readRows(page);
    const want = all.filter((r) => (r.view ?? "").toLowerCase() === v).length;
    check(rows.length === want && rows.every((r) => (r.view ?? "").toLowerCase() === v), `กรองมุมมอง ${v}: ได้ ${rows.length} ควรได้ ${want}`);
  }
  check(new URL(page.url()).searchParams.get("view") === "bearish", "ตัวกรองมุมมองไม่ถูกเขียนลง URL");
  await page.selectOption(".xs-field:has-text('มุมมอง') select", "");

  // ผลตรวจ
  await page.selectOption(".xs-field:has-text('ผลตรวจ') select", "broken");
  rows = await readRows(page);
  check(rows.length === all.filter((r) => r.b > 0).length && rows.every((r) => r.b > 0), "กรอง 'มีข้อที่ถูกหักล้าง' ผิด");
  await page.selectOption(".xs-field:has-text('ผลตรวจ') select", "unreviewed");
  rows = await readRows(page);
  check(rows.length === all.filter((r) => r.c == null).length, "กรอง 'ยังไม่มีรอบทบทวน' ผิด");
  await page.selectOption(".xs-field:has-text('ผลตรวจ') select", "");

  // กลุ่ม: จำนวนบนชิป = แถวที่เหลือ · ชิปรวมกัน = ทั้งหมด
  const chips = await page.$$eval(".xs-chip", (cs) => cs.map((c) => Number(c.querySelector(".xs-chip-n").textContent)));
  check(chips[0] === all.length && chips.slice(1).reduce((a, b) => a + b, 0) === all.length, `ชิปกลุ่มรวม ${chips.slice(1).reduce((a, b) => a + b, 0)} ≠ ${all.length}`);
  await page.locator(".xs-chip").nth(1).click();
  rows = await readRows(page);
  check(rows.length === chips[1], `ชิปกลุ่มแรก ${chips[1]} ตัว แต่แสดง ${rows.length}`);
  check((await page.locator(".xs-chip").nth(1).getAttribute("aria-pressed")) === "true", "ชิปที่เลือกไม่มี aria-pressed=true");
  check(!!new URL(page.url()).searchParams.get("group"), "กลุ่มไม่ถูกเขียนลง URL");
  await page.click(".xs-reset");
  check((await readRows(page)).length === all.length, "ล้างตัวกรองไม่คืนรายการทั้งหมด");

  // เรียง
  await page.selectOption(".xs-field:has-text('เรียงตาม') select", "move-desc");
  rows = (await readRows(page)).filter((r) => r.move != null);
  check(rows.every((r, i) => i === 0 || rows[i - 1].move >= r.move), "เรียงราคาวันนี้ (ขึ้นมากสุด) ผิด");
  await page.selectOption(".xs-field:has-text('เรียงตาม') select", "checks");
  rows = await readRows(page);
  const tot = rows.map((r) => r.of ?? 0);
  check(tot.every((n, i) => i === 0 || tot[i - 1] >= n), "เรียงจำนวนสมมติฐานผิด");
  check(new URL(page.url()).searchParams.get("sort") === "checks", "การเรียงไม่ถูกเขียนลง URL");

  // วิธีอ่านตาราง: คลิก / Enter
  const sum = page.locator(".xs-legend summary");
  await sum.click();
  check(await page.locator(".xs-legend-body").isVisible(), "คลิก 'วิธีอ่านตาราง' แล้วไม่เปิด");
  await sum.press("Enter");
  check(!(await page.locator(".xs-legend-body").isVisible()), "Enter ที่ 'วิธีอ่านตาราง' แล้วไม่ปิด");

  // ทั้งแถวกดได้: คลิกที่ช่องราคา → หน้าหุ้น
  await page.selectOption(".xs-field:has-text('เรียงตาม') select", "ticker");
  const first = (await readRows(page))[0];
  // ลิงก์ที่ขยายเต็มแถวรับคลิกแทนช่องราคา (ตั้งใจ) — คลิกด้วยพิกัดของช่องราคา
  await page.evaluate(() => window.scrollTo(0, 0));
  const px = await page.locator("tbody .xs-row").first().locator(".xs-px").boundingBox();
  await page.mouse.click(px.x + px.width / 2, px.y + px.height / 2);
  await page.waitForURL(`**/stock/${first.ticker}**`, { timeout: 60000 });
  check(new URL(page.url()).pathname === `/stock/${first.ticker}`, "คลิกแถวแล้วไม่ไปหน้าหุ้น");
  await ctx.close();

  // ?q= จากหัวเว็บ + ไม่พบ → ลิงก์ขอวิเคราะห์ (ตัวกรองจาก URL ตั้งต้นได้)
  {
    const { ctx, page } = await open(1440, "/stocks?q=zzqq&view=bullish");
    check((await page.inputValue("#stock-search")) === "zzqq", "?q= ไม่ถูกใส่ในช่องค้นหา");
    check((await page.inputValue(".xs-field:has-text('มุมมอง') select")) === "bullish", "?view= ไม่ถูกตั้งเป็นตัวกรอง");
    const req = await page.locator(".xs-none a[href^='/request']").getAttribute("href");
    check(req === "/request?ticker=ZZQQ", `ไม่พบหุ้น → ลิงก์ขอวิเคราะห์ผิด (${req})`);
    await ctx.close();
  }

  // มือถือ: การ์ด + legend เปิดแล้วไม่ล้น
  {
    const { ctx, page } = await open(390);
    check(!(await page.locator(".xs-table thead").isVisible()), "390px: หัวตารางยังแสดง (ควรเป็นการ์ด)");
    check((await page.$eval("tbody .xs-row", (e) => getComputedStyle(e).display)) === "grid", "390px: แถวไม่ได้เป็นการ์ด");
    await page.locator(".xs-legend summary").click();
    const over = await page.evaluate(() => {
      const vw = window.innerWidth;
      return [...document.querySelectorAll(".xs-legend *")].filter((e) => e.getBoundingClientRect().right > vw + 1).length;
    });
    check(over === 0, `390px: วิธีอ่านตารางเปิดแล้วล้นจอ ${over} ชิ้น`);
    await ctx.close();
  }

  // login: ดาวติดตามครบทุกแถว
  const cookie = await memberCookie(BASE);
  if (cookie) {
    const { ctx, page } = await open(1440, "/stocks", cookie);
    rows = await readRows(page);
    check(rows.length > 0 && rows.every((r) => r.star), "login แล้วดาวติดตามไม่ครบทุกแถว");
    await ctx.close();
    console.log(`member: ดาว ${rows.length}/${rows.length} แถว`);
  } else console.log("member: ตรวจไม่ได้ — ไม่มี AUTH_SECRET");

  console.log(`stocks: ${all.length} แถว = DB ${d.stocks} · ผลตรวจรายแถวเทียบ DB ${d.per.size} ตัว · ยืนยันรวม ${sumC}`);
} catch (e) {
  console.error(redact(`ตั้งค่า/เชื่อมต่อไม่ได้: ${e?.message ?? e}`));
  await browser.close();
  process.exit(2);
}
await browser.close();
for (const e of errors) failures.push(`pageerror: ${e}`);
if (failures.length) {
  console.log(`\nไม่ผ่าน ${failures.length} จุด:`);
  for (const f of failures) console.log("  - " + f);
  process.exit(1);
}
console.log("\nผ่านทั้งหมด");
