#!/usr/bin/env node
/**
 * หน้าเครื่องมือ/บัญชี (inbox 2026-11-30-redesign-all-pages ขั้น C ข้อ 6) — ฟังก์ชันเดิมยังใช้ได้หลังรีดีไซน์
 *   watchlist: เพิ่มจากหน้าหุ้น → การ์ดขึ้น → เปิด/ปิดหน้าต่างรายละเอียด (คลิก/Enter/Esc) → เอาออกจากการ์ด → หน้าว่าง
 *
 * ใช้: เปิดเว็บที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-utility-pages.mjs --base http://localhost:3100 [--only watchlist]
 *
 * ข้อมูล: login ด้วยบัญชีทดสอบ nav-test@example.invalid (session cookie จาก scripts/test-web-lib.mjs)
 *   เขียน DB เฉพาะแถวของอีเมล .invalid นี้ (watchlist / watchlist_seen) แล้วลบเฉพาะแถวที่เทสสร้างเองตอนจบ
 *   ถ้ามีแถวของอีเมลนี้อยู่ก่อนเริ่ม = หยุด ไม่แตะ (exit 2) · ไม่แตะแถวของอีเมลอื่นเด็ดขาด
 * exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import { createClient } from "@libsql/client";
import { chromium } from "playwright-core";
import { ROOT, envValue, baseUrl, redact, withTok, browserPath, memberCookie, blockAccessLog, TEST_MEMBER_EMAIL } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const ONLY = opt("only", null);
const run = (name) => !ONLY || ONLY.split(",").includes(name);

const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
  console.log(`${cond ? "ok  " : "FAIL"} ${msg}`);
};

if (!TEST_MEMBER_EMAIL.endsWith(".invalid")) {
  console.error("บัญชีทดสอบต้องเป็นโดเมน .invalid");
  process.exit(2);
}
const url = envValue("TURSO_DATABASE_URL") || `file:${ROOT.replace(/\\/g, "/")}/data/stock.db`;
const db = createClient({ url, authToken: envValue("TURSO_AUTH_TOKEN") || undefined });
const TEST_TABLES = ["watchlist", "watchlist_seen"];
const countTest = async (t) => Number((await db.execute({ sql: `SELECT COUNT(*) AS n FROM ${t} WHERE email = ?`, args: [TEST_MEMBER_EMAIL] })).rows[0].n);

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
const MEMBER = await memberCookie(BASE);
if (!MEMBER) {
  console.error("ไม่มี AUTH_SECRET — login ทดสอบไม่ได้");
  process.exit(2);
}
const browser = await chromium.launch({ executablePath: exe, headless: true });
const errors = [];

async function open(path, { state = "member", width = 1280, cookie = MEMBER } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await blockAccessLog(ctx);
  if (state !== "guest") await ctx.addCookies([cookie]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(redact(`[${path}] ${String(e).slice(0, 200)}`)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon\.ico/.test(m.location()?.url || "")) errors.push(redact(`[${path}] ${m.text().slice(0, 200)}`));
  });
  const res = await page.goto(BASE + (state === "guest" ? withTok(path) : path), { waitUntil: "networkidle", timeout: 120000 });
  return { ctx, page, status: res?.status() ?? 0 };
}

// ---------------- watchlist ----------------
async function testWatchlist() {
  const before = {};
  for (const t of TEST_TABLES) before[t] = await countTest(t);
  if (before.watchlist > 0) {
    console.error("บัญชีทดสอบมีรายการติดตามค้างอยู่ก่อนเริ่ม — ไม่แตะ ตรวจด้วยมือก่อน");
    process.exit(2);
  }
  const ticker = String((await db.execute("SELECT ticker FROM stocks ORDER BY ticker LIMIT 1")).rows[0].ticker);
  try {
    // ว่าง: ขั้นตอนเริ่มต้น + ปุ่มไปสำรวจหุ้น
    let { ctx, page, status } = await open("/watchlist");
    check(status === 200, "watchlist: เปิดได้ (200)");
    check(await page.locator(".ut-hero h1").isVisible(), "watchlist: หัวแถบ (ut-hero) แสดง");
    check((await page.locator(".ut-empty .ut-steps li").count()) === 3, "watchlist ว่าง: มีขั้นตอน 3 ข้อ");
    check((await page.locator('.ut-empty a[href="/stocks"]').count()) === 1, "watchlist ว่าง: ปุ่มไปสำรวจหุ้น");
    await ctx.close();

    // เพิ่มจากหน้าหุ้น
    ({ ctx, page } = await open(`/stock/${ticker}`));
    const star = page.locator("button.watch-btn").first();
    check((await star.getAttribute("aria-pressed")) === "false", `watchlist: ${ticker} ยังไม่ถูกติดตามก่อนกด`);
    await star.click();
    await page.waitForTimeout(1500);
    check((await star.getAttribute("aria-pressed")) === "true", `watchlist: กดติดตาม ${ticker} แล้วปุ่มเปลี่ยนสถานะ`);
    await ctx.close();
    check((await countTest("watchlist")) === 1, "watchlist: บันทึกลง DB 1 แถว (บัญชีทดสอบ)");

    // การ์ดขึ้น + ตัวเลขหัวหน้า
    ({ ctx, page } = await open("/watchlist"));
    const card = page.locator(`.wc[data-plan]`);
    check((await card.count()) === 1, "watchlist: การ์ดขึ้น 1 ใบ");
    check((await page.locator(".wc-ticker").first().innerText()).trim() === ticker, `watchlist: การ์ดเป็น ${ticker}`);
    const facts = await page.locator(".ut-facts").innerText();
    check(/ติดตาม\s*1 ตัว/.test(facts), "watchlist: หัวหน้าบอก 'ติดตาม 1 ตัว'");
    check(/\d+\/1 ตัว/.test(facts), "watchlist: ตัวเลขมีตัวหาร (x/1)");
    // หน้าต่างรายละเอียด: คลิกเปิด → Esc ปิด · Enter เปิด → ✕ ปิด
    await page.locator(".wc-sum").first().click();
    check(await page.locator("dialog.wc-dialog[open]").isVisible(), "watchlist: คลิกการ์ดเปิดรายละเอียด");
    check((await page.locator(`dialog.wc-dialog[open] a[href="/stock/${ticker}"]`).count()) >= 1, "watchlist: รายละเอียดมีลิงก์รายงานเต็ม");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    check((await page.locator("dialog.wc-dialog[open]").count()) === 0, "watchlist: Esc ปิดรายละเอียด");
    await page.locator(".wc-sum").first().focus();
    await page.keyboard.press("Enter");
    check(await page.locator("dialog.wc-dialog[open]").isVisible(), "watchlist: Enter เปิดรายละเอียด");
    await page.locator("dialog.wc-dialog[open] .wc-close").click();
    await page.waitForTimeout(200);
    check((await page.locator("dialog.wc-dialog[open]").count()) === 0, "watchlist: ปุ่ม ✕ ปิดรายละเอียด");
    // ชิปกรอง
    const chips = page.locator(".wl-fchip");
    if ((await chips.count()) > 1) {
      await chips.nth(1).click();
      check((await chips.nth(1).getAttribute("aria-pressed")) === "true", "watchlist: ชิปกรองกดได้");
      await chips.nth(0).click();
    }
    // เอาออกจากดาวบนการ์ด (ต้องไม่เปิดหน้าต่าง)
    await page.locator(".wc .watch-btn").first().click();
    await page.waitForTimeout(1500);
    check((await page.locator("dialog.wc-dialog[open]").count()) === 0, "watchlist: กดดาวบนการ์ดไม่เปิดหน้าต่าง");
    await ctx.close();
    check((await countTest("watchlist")) === 0, "watchlist: เลิกติดตามแล้วแถวหายจาก DB");
    ({ ctx, page } = await open("/watchlist"));
    check((await page.locator(".ut-empty").count()) === 1, "watchlist: กลับเป็นหน้าว่างหลังเลิกติดตาม");
    await ctx.close();
  } finally {
    // ลบเฉพาะแถวของบัญชีทดสอบที่เทสสร้าง (ก่อนเริ่มเป็น 0)
    for (const t of TEST_TABLES) {
      if (before[t] === 0 && (await countTest(t)) > 0) await db.execute({ sql: `DELETE FROM ${t} WHERE email = ?`, args: [TEST_MEMBER_EMAIL] });
      check((await countTest(t)) === before[t], `cleanup: ${t} ของบัญชีทดสอบกลับเป็น ${before[t]} แถว`);
    }
  }
}

try {
  if (run("watchlist")) await testWatchlist();
} catch (e) {
  failures.push(redact(String(e?.message ?? e).slice(0, 300)));
} finally {
  await browser.close();
}

if (errors.length) for (const e of errors) failures.push(`console: ${e}`);
console.log(failures.length ? `\nไม่ผ่าน ${failures.length} จุด:\n- ${failures.join("\n- ")}` : "\nผ่านทั้งหมด");
process.exit(failures.length ? 1 : 0);
