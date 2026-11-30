#!/usr/bin/env node
/**
 * หน้าเครื่องมือ/บัญชี (inbox 2026-11-30-redesign-all-pages ขั้น C ข้อ 6) — ฟังก์ชันเดิมยังใช้ได้หลังรีดีไซน์
 *   best-price: คำอธิบาย คือ/ไม่ใช่คำสั่งซื้อขาย · การ์ด+ตาราง = จำนวนที่จัดอันดับ · ราคาสด x/N · คะแนนเรียงลด · จำนวนเกณฑ์ตรงคำอธิบาย + น้ำหนักรวม 100% · ศัพท์/วิธีคิดกางได้
 *   request: ?ticker= เติมฟอร์ม · ตัวเลขมีตัวหาร · ส่ง ticker ผิดรูปแบบ/มีในระบบแล้ว ได้ข้อความตอบ (ไม่เขียน DB)
 *   connect: ที่อยู่ /api/mcp + ปุ่มคัดลอก · ศัพท์ MCP · วิธีต่อ 5 แอปกางได้ · จำนวนการเชื่อมต่อ = รายการ · 8 tools · ฟอร์ม key (ไม่กดส่ง)
 *   donate: QR PromptPay จัตุรัส ≥180px · วิธีโอน 3 ขั้น · ข้อความ "ไม่มีผลต่อเนื้อหา"
 *   admin: guest/preview และบัญชีที่ไม่ใช่ admin เข้าไม่ได้ · cookie ทดสอบของอีเมลแรกใน ADMIN_EMAILS (อ่านจาก env ไม่พิมพ์) เปิดได้ ไม่ล้น 1440/768/390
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

// ---------------- best-price ----------------
async function testBestPrice() {
  const { ctx, page, status } = await open("/best-price");
  check(status === 200, "best-price: เปิดได้ (200)");
  const read = await page.locator(".bp-read").innerText();
  check(/ไม่ใช่คำแนะนำหรือคำสั่งซื้อขาย/.test(await page.locator(".ut-hero").innerText()), "best-price: หัวหน้าบอกว่าไม่ใช่คำสั่งซื้อขาย");
  check(/อันดับนี้คือ/.test(read) && /อันดับนี้ไม่ใช่/.test(read), "best-price: มีคำอธิบาย คือ/ไม่ใช่");
  const cards = await page.locator("#bp-top .rank-card").count();
  const rows = await page.locator("#bp-rest tbody tr").count();
  const facts = await page.locator(".ut-facts").innerText();
  const total = Number((facts.match(/หุ้นที่จัดอันดับ\s*(\d+) ตัว/) || [])[1]);
  check(cards === Math.min(5, total) && cards + rows === total, `best-price: การ์ด ${cards} + ตาราง ${rows} = จำนวนที่จัดอันดับ ${total}`);
  const live = facts.match(/ใช้ราคาสด\s*(\d+)\/(\d+)/);
  check(!!live && Number(live[2]) === total && Number(live[1]) <= total, "best-price: ราคาสด x/N ตัวหารตรงจำนวนที่จัดอันดับ");
  const scores = [
    ...(await page.locator("#bp-top .rank-score-v").allInnerTexts()),
    ...(await page.locator("#bp-rest tbody td.col-now").allInnerTexts()),
  ].map(Number);
  check(scores.every((v, i) => i === 0 || scores[i - 1] >= v), "best-price: คะแนนเรียงจากมากไปน้อย");
  const pcts = (await page.locator(".bp-w-pct").allInnerTexts()).map((t) => parseInt(t, 10));
  const nCrit = Number((read.match(/จาก (\d+) เกณฑ์/) || [])[1]);
  check(pcts.length === nCrit && Math.abs(pcts.reduce((a, b) => a + b, 0) - 100) <= 1, `best-price: น้ำหนัก ${pcts.length} เกณฑ์ (คำอธิบายบอก ${nCrit}) รวม ~100% (${pcts.join("+")})`);
  const term = page.locator("#bp-method .gl-term").first();
  if (await term.count()) {
    await term.click();
    check(await page.locator("#bp-method .gl-def:not([hidden])").first().isVisible(), "best-price: ศัพท์ในเกณฑ์กดเปิดคำอธิบายได้");
  }
  await page.locator(".bp-more summary").click();
  check(await page.locator(".bp-more ul").isVisible(), "best-price: วิธีคิดละเอียดกางได้");
  const first = await page.locator("#bp-top .rank-id h3 a").first().getAttribute("href");
  check(/^\/stock\/[A-Z0-9.\-]+$/.test(first ?? ""), "best-price: ลิงก์ไปหน้าหุ้น");
  await ctx.close();
}

// ---------------- request (ไม่เขียน DB: ส่งเฉพาะ ticker รูปแบบผิด และ ticker ที่มีรายงานแล้ว — action ตอบกลับก่อนถึง addRequest) ----------------
async function testRequest() {
  const before = await countTest("stock_requests");
  const inSystem = String((await db.execute("SELECT ticker FROM stocks ORDER BY ticker LIMIT 1")).rows[0].ticker);
  const { ctx, page, status } = await open("/request?ticker=abc");
  check(status === 200, "request: เปิดได้ (200)");
  check((await page.locator("#rq-form input[name=ticker]").inputValue()) === "ABC", "request: ?ticker= เติมในฟอร์ม (ตัวพิมพ์ใหญ่)");
  const facts = await page.locator(".ut-facts").innerText();
  check(/รอวิเคราะห์\s*\d+\/\d+ ตัว/.test(facts) && /มีรายงานแล้ว\s*\d+\/\d+ ตัว/.test(facts), "request: ตัวเลขคำขอมีตัวหาร");
  await page.locator("#rq-form input[name=ticker]").fill("$$ bad");
  await page.locator("#rq-form button[type=submit]").click();
  await page.locator(".rq2-msg.err").waitFor({ timeout: 15000 });
  check(/รูปแบบ ticker ไม่ถูกต้อง/.test(await page.locator(".rq2-msg").innerText()), "request: ticker รูปแบบผิด → แจ้งเตือน");
  await page.locator("#rq-form input[name=ticker]").fill(inSystem.toLowerCase());
  await page.locator("#rq-form button[type=submit]").click();
  await page.locator(".rq2-msg.ok").waitFor({ timeout: 15000 });
  check(/มีรายงานในระบบแล้ว/.test(await page.locator(".rq2-msg").innerText()), `request: ${inSystem} มีในระบบ → ลิงก์ไปรายงาน`);
  check((await page.locator(`.rq2-msg a[href="/stock/${inSystem}"]`).count()) === 1, "request: ข้อความตอบกลับมีลิงก์รายงาน");
  check((await page.locator("#rq-mine .ut-empty, #rq-mine .rq2-list").count()) === 1, "request: ส่วนคำขอของคุณแสดง");
  await ctx.close();
  check((await countTest("stock_requests")) === before, "request: ไม่มีแถวใหม่ใน DB");
}

// ---------------- connect (ไม่กดสร้าง key / ไม่ถอนสิทธิ์ — ตรวจแค่ UI · OAuth/MCP endpoint ไม่ถูกแตะ) ----------------
async function testConnect() {
  const { ctx, page, status } = await open("/connect");
  check(status === 200, "connect: เปิดได้ (200)");
  const url = await page.locator("#cn-steps .copy-field code").first().innerText();
  check(/^https?:\/\/[^/]+\/api\/mcp$/.test(url.trim()), "connect: ขั้น 1 มีที่อยู่ MCP (/api/mcp)");
  check((await page.locator("#cn-steps .copy-field button").count()) >= 1, "connect: มีปุ่มคัดลอก");
  const term = page.locator(".ut-hero .gl-term", { hasText: "MCP" });
  await term.click();
  check(/Model Context Protocol/.test(await page.locator(".ut-hero .gl-def").innerText()), "connect: ศัพท์ MCP กดดูคำอธิบายได้");
  const apps = page.locator(".cn2-apps details");
  check((await apps.count()) === 5, "connect: วิธีต่อ 5 แอป");
  await apps.nth(1).locator("summary").click();
  check((await apps.nth(1).getAttribute("open")) !== null, "connect: กางวิธีต่อ ChatGPT ได้");
  const facts = await page.locator(".ut-facts").innerText();
  const n = Number((facts.match(/การเชื่อมต่อของคุณ\s*(\d+) รายการ/) || [])[1]);
  const listed = await page.locator("#cn-mine .cn2-conns li").count();
  check(n === listed, `connect: จำนวนการเชื่อมต่อบนหัว (${n}) = รายการ (${listed})`);
  check(/API key ส่วนตัว\s*\d+\/\d+ อัน/.test(facts), "connect: API key แสดง x/N");
  const more = page.locator("#cn-more details");
  await more.nth(0).locator("summary").click();
  check((await page.locator(".cn2-tools li").count()) === 8, "connect: รายการสิ่งที่ AI ทำได้ 8 แถว");
  await more.nth(1).locator("summary").click();
  check(await page.locator(".cn2-keyform input[name=label]").isVisible(), "connect: ฟอร์มสร้าง key แสดง (ไม่กดส่ง)");
  await ctx.close();
}

// ---------------- donate ----------------
async function testDonate() {
  const { ctx, page, status } = await open("/donate");
  check(status === 200, "donate: เปิดได้ (200)");
  const qr = page.locator("#dn-qr .donate-qr svg");
  const missing = await page.locator("#dn-qr .donate-qr-missing").count();
  check((await qr.count()) === 1 || missing === 1, "donate: มี QR PromptPay (หรือแจ้งว่ายังไม่ตั้งค่า)");
  if (await qr.count()) {
    const box = await qr.boundingBox();
    check(!!box && box.width >= 180 && Math.abs(box.width - box.height) < 2, `donate: QR สี่เหลี่ยมจัตุรัส ≥180px (${Math.round(box?.width ?? 0)}px)`);
    check(/PromptPay/.test(await page.locator("#dn-qr").innerText()), "donate: ป้าย PromptPay + ผู้รับ");
  }
  check((await page.locator("#dn-how .ut-steps li").count()) === 3, "donate: วิธีโอน 3 ขั้น");
  check(/ไม่มีผลต่อเนื้อหา/.test(await page.locator("main").innerText()), "donate: บอกว่าการสนับสนุนไม่มีผลต่อเนื้อหา");
  await ctx.close();
}

// ---------------- admin (อ่านอย่างเดียว · ไม่ถ่ายภาพ/ไม่พิมพ์เนื้อหา — มีอีเมลผู้ใช้) ----------------
async function testAdmin() {
  const PATHS = ["/admin/logs", "/admin/requests"];
  for (const p of PATHS) {
    // guest (preview token) เข้าไม่ได้ · login แต่ไม่ใช่ admin = 404
    let { ctx, page, status } = await open(p, { state: "guest" });
    check(status === 404 || /\/login/.test(page.url()), `admin: ${p} guest/preview เข้าไม่ได้`);
    await ctx.close();
    const nErr = errors.length;
    ({ ctx, status } = await open(p));
    check(status === 404, `admin: ${p} บัญชีที่ไม่ใช่ admin ได้ 404`);
    await ctx.close();
    // console "404 (Not Found)" ของหน้าที่ตั้งใจให้ 404 = ผลที่ต้องการ ไม่นับเป็น error
    errors.splice(nErr, errors.length - nErr, ...errors.slice(nErr).filter((e) => !/status of 404/.test(e)));
  }
  // อีเมล admin อ่านจาก env (ไม่พิมพ์ค่า) → session cookie ทดสอบเฉพาะใน browser ของเทส
  const adminEmail = envValue("ADMIN_EMAILS").split(",").map((s) => s.trim()).filter(Boolean)[0];
  if (!adminEmail) {
    console.log("skip admin: ไม่มี ADMIN_EMAILS ใน env — ตรวจได้แค่ว่าคนอื่นเข้าไม่ได้");
    return;
  }
  const cookie = await memberCookie(BASE, adminEmail);
  for (const p of PATHS) {
    for (const width of [1440, 768, 390]) {
      const { ctx, page, status } = await open(p, { cookie, width });
      check(status === 200, `admin: ${p} admin เปิดได้ @${width}`);
      check(await page.locator(".ut-hero h1").isVisible(), `admin: ${p} หัวแถบชุดใหม่ @${width}`);
      const facts = await page.locator(".ut-facts").innerText();
      check(/\d/.test(facts), `admin: ${p} มีตัวเลขสรุป @${width}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(over <= 0, `admin: ${p} ไม่ล้นแนวนอน @${width} (${over}px)`);
      check((await page.locator("header.gn").count()) === 1, `admin: ${p} ใช้หัวเว็บใหม่ @${width}`);
      await ctx.close();
    }
  }
}

try {
  if (run("admin")) await testAdmin();
  if (run("connect")) await testConnect();
  if (run("donate")) await testDonate();
  if (run("watchlist")) await testWatchlist();
  if (run("best-price")) await testBestPrice();
  if (run("request")) await testRequest();
} catch (e) {
  failures.push(redact(String(e?.message ?? e).slice(0, 300)));
} finally {
  await browser.close();
}

if (errors.length) for (const e of errors) failures.push(`console: ${e}`);
console.log(failures.length ? `\nไม่ผ่าน ${failures.length} จุด:\n- ${failures.join("\n- ")}` : "\nผ่านทั้งหมด");
process.exit(failures.length ? 1 : 0);
