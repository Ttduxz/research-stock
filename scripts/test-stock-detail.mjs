#!/usr/bin/env node
/**
 * หน้าหุ้น /stock/[ticker] (docs/design-brief.md PAGE 3) — ตัวเลข/ข้อมูลตรง DB + ส่วนตาม brief ครบ + ฟังก์ชันเดิมยังใช้ได้
 * inbox 2026-11-30-redesign-all-pages ขั้น C · ไม่มีตัวเลขคงที่ในเทส: query DB เอง (อ่านอย่างเดียว) ณ ตอนรัน
 *
 * ใช้: เปิดเว็บที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-stock-detail.mjs --base http://localhost:3100 [--tickers NVDA,AAPL,POWL]
 *
 * ทุก ticker (+ รายงานฉบับเก่าสุดของตัวแรกผ่าน ?run=):
 *   1) หัวหน้า: ชื่อ/ticker/ตลาด = DB · ป้าย "รายงานฉบับ" = run_date ของฉบับที่ดู · "รอบทบทวนล่าสุด" = review_date ล่าสุด (แยกป้าย)
 *   2) การ์ดผลตรวจ: ยืนยัน/อ่อนลง/ถูกหักล้าง/รอผล + "x/y" = ผลล่าสุดของแต่ละข้อ (review_date → review_id → id)
 *      เฉพาะสมมติฐานหลัก (assumption + catalyst) — สูตรเดียวกับ /stocks · x = y − รอผล
 *   3) จำนวนสมมติฐาน (ทฤษฎี) และแหล่งข้อมูล = DB ของฉบับนั้น · ส่วนหลักตาม brief มีครบ (ที่มีข้อมูล) · เมนูในหน้าชี้ id ที่มีจริง
 *   4) แผนสะสม: มีข้อความ "ไม่ใช่คำแนะนำหรือคำสั่งซื้อขาย" · ท้ายหน้ามี disclaimer · ไม่มีปุ่ม/ฟอร์มซื้อขาย
 *   5) ลิงก์ #analysis เปิด <details> ที่ห่ออยู่ · ข้อย่อยของสมมติฐานเปิดด้วยคลิกและคีย์บอร์ด (Enter)
 *   6) ticker ที่ไม่มี → หน้า not-found (ไม่มีเนื้อหาหุ้น) · login แล้วมีปุ่มติดตาม (ไม่กด — ไม่เขียน DB)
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
const TICKERS = opt("tickers", "NVDA,AAPL,POWL").split(",").map((t) => t.trim().toUpperCase()).filter(Boolean);

const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
};

// ---------------- DB (อ่านอย่างเดียว) ----------------
const url = envValue("TURSO_DATABASE_URL") || `file:${ROOT.replace(/\\/g, "/")}/data/stock.db`;
const db = createClient({ url, authToken: envValue("TURSO_AUTH_TOKEN") || undefined });
const THESIS = ["assumption", "catalyst"];
const norm = (s) => s.replace(/\s+/g, " ").trim();
const fmtDate = (d) =>
  new Date(d.slice(0, 10) + "T00:00:00Z").toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

async function fromDb(ticker, runId) {
  const q = async (sql, a = []) => (await db.execute({ sql, args: a })).rows;
  const [stock] = await q("SELECT ticker, name, exchange FROM stocks WHERE ticker = ?", [ticker]);
  const runs = await q("SELECT id, run_date FROM research_runs WHERE ticker = ? ORDER BY run_date DESC, id DESC", [ticker]);
  const run = runId ? runs.find((r) => Number(r.id) === runId) : runs[0];
  const [lastReview] = await q("SELECT review_date FROM reviews WHERE ticker = ? ORDER BY review_date DESC, id DESC LIMIT 1", [ticker]);
  const checks = await q(
    `SELECT c.id, c.review_id, c.claim, c.claim_type, c.status, rv.review_date
     FROM thesis_checks c JOIN reviews rv ON rv.id = c.review_id WHERE c.ticker = ?
     ORDER BY rv.review_date DESC, c.review_id DESC, c.id ASC`,
    [ticker]
  );
  const seen = new Set();
  const counts = { confirmed: 0, weakened: 0, invalidated: 0, pending: 0 };
  for (const c of checks) {
    const k = norm(String(c.claim));
    if (seen.has(k)) continue;
    seen.add(k);
    if (!THESIS.includes(c.claim_type)) continue;
    if (c.status === "confirmed") counts.confirmed++;
    else if (c.status === "weakened") counts.weakened++;
    else if (c.status === "broken") counts.invalidated++;
    else counts.pending++;
  }
  const [{ n: theories }] = await q("SELECT COUNT(*) n FROM theories WHERE run_id = ?", [run.id]);
  const [{ n: items }] = await q("SELECT COUNT(*) n FROM research_items WHERE run_id = ?", [run.id]);
  const [plan] = await q("SELECT json_array_length(entry_plan_json, '$.tranches') n FROM research_runs WHERE id = ?", [run.id]);
  return { stock, runs, run, lastReview, counts, theories: Number(theories), items: Number(items), tranches: Number(plan?.n ?? 0) };
}

/* eslint-disable no-undef */
function readPage() {
  const txt = (s) => document.querySelector(s)?.textContent?.replace(/\s+/g, " ").trim() ?? null;
  const facts = {};
  for (const d of document.querySelectorAll(".sd-facts > div")) facts[d.querySelector("dt")?.textContent.trim()] = d.querySelector("dd")?.textContent.replace(/\s+/g, " ").trim();
  const card = [...document.querySelectorAll("#summary .sd-card")].find((c) => c.querySelector(".sd-counts"));
  const counts = {};
  for (const li of card?.querySelectorAll(".sd-counts li") ?? []) counts[li.querySelector(".ui-status").dataset.s] = Number(li.querySelector("b").textContent);
  const big = card?.querySelector(".sd-card-big")?.textContent.replace(/\s+/g, "") ?? "";
  const tocIds = [...document.querySelectorAll(".sd-toc a")].map((a) => a.getAttribute("href").slice(1));
  return {
    tk: txt(".sd-tk"),
    name: txt(".sd-name"),
    tags: txt(".sd-tags"),
    facts,
    counts,
    big,
    theories: document.querySelectorAll(".sd-theory").length,
    items: document.querySelectorAll(".sd-src > li").length,
    tranches: document.querySelectorAll(".sd-tranche").length,
    tocIds,
    tocMissing: tocIds.filter((id) => !document.getElementById(id)),
    sections: ["summary", "company", "thesis", "risks", "theories", "financials", "raw"].filter((id) => document.getElementById(id)),
    notice: txt("#entry-plan .sd-notice"),
    disclaimer: txt(".sd-disclaimer"),
    tradeUi: [...document.querySelectorAll("main button, main form, main input")].filter((el) => /ซื้อ|ขาย|buy|sell|order/i.test(el.textContent + (el.getAttribute("aria-label") ?? ""))).length,
    watchBtn: !!document.querySelector(".sd-watch .watch-btn"),
  };
}

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
const browser = await chromium.launch({ executablePath: exe, headless: true });
try {
  console.log(`base=${BASE} · tickers ${TICKERS.join(", ")}`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await blockAccessLog(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));

  const cases = TICKERS.map((t) => ({ t, run: null }));
  const first = await fromDb(TICKERS[0]);
  const oldest = first.runs[first.runs.length - 1];
  if (first.runs.length > 1) cases.push({ t: TICKERS[0], run: Number(oldest.id) });

  for (const { t, run } of cases) {
    const where = run ? `${t}?run=${run}` : t;
    const d = await fromDb(t, run);
    const r = await page.goto(BASE + withTok(`/stock/${run ? `${t}?run=${run}` : t}`), { waitUntil: "networkidle", timeout: 180000 });
    check(r && r.status() === 200, `${where}: ตอบ ${r && r.status()}`);
    const p = await page.evaluate(readPage);

    // 1) หัวหน้า
    check(p.tk === t, `${where}: ticker บนหัว "${p.tk}"`);
    check(p.name === d.stock.name, `${where}: ชื่อ "${p.name}" ≠ DB "${d.stock.name}"`);
    if (d.stock.exchange) check(p.tags?.includes(d.stock.exchange), `${where}: ไม่เห็นตลาด ${d.stock.exchange}`);
    check(p.facts["รายงานฉบับ"] === fmtDate(String(d.run.run_date)), `${where}: รายงานฉบับ "${p.facts["รายงานฉบับ"]}" ≠ DB ${d.run.run_date}`);
    check(
      p.facts["รอบทบทวนล่าสุด"] === (d.lastReview ? fmtDate(String(d.lastReview.review_date)) : "ยังไม่ทบทวน"),
      `${where}: รอบทบทวนล่าสุด "${p.facts["รอบทบทวนล่าสุด"]}" ≠ DB ${d.lastReview?.review_date}`
    );

    // 2) ผลตรวจ
    const total = d.counts.confirmed + d.counts.weakened + d.counts.invalidated + d.counts.pending;
    if (total > 0) {
      for (const k of Object.keys(d.counts)) check(p.counts[k] === d.counts[k], `${where}: ${k} บนหน้า ${p.counts[k]} ≠ DB ${d.counts[k]}`);
      const decided = total - d.counts.pending;
      check(p.big.startsWith(`${decided}/${total}`), `${where}: "x/y" บนหน้า "${p.big}" ≠ DB ${decided}/${total}`);
      const sum = Object.values(p.counts).reduce((a, b) => a + b, 0);
      check(sum === total, `${where}: ผลรวมสถานะ ${sum} ≠ ${total}`);
    }

    // 3) ส่วนต่างๆ
    check(p.theories === d.theories, `${where}: สมมติฐาน ${p.theories} ≠ DB ${d.theories}`);
    check(p.items === d.items, `${where}: แหล่งข้อมูล ${p.items} ≠ DB ${d.items}`);
    check(p.tranches === d.tranches, `${where}: ไม้ ${p.tranches} ≠ DB ${d.tranches}`);
    check(p.tocMissing.length === 0, `${where}: เมนูในหน้าชี้ id ที่ไม่มี ${p.tocMissing.join(",")}`);
    for (const id of ["summary", "company", "theories", "raw"]) check(p.sections.includes(id), `${where}: ไม่มีส่วน #${id}`);

    // 4) กรอบการศึกษา
    if (d.tranches > 0) check(/ไม่ใช่คำแนะนำหรือคำสั่งซื้อขาย/.test(p.notice ?? ""), `${where}: แผนสะสมไม่มีข้อความ "ไม่ใช่คำแนะนำหรือคำสั่งซื้อขาย"`);
    check(/ไม่ใช่คำแนะนำการลงทุน/.test(p.disclaimer ?? ""), `${where}: ไม่มี disclaimer ท้ายหน้า`);
    check(p.tradeUi === 0, `${where}: มีปุ่ม/ฟอร์มที่ดูเหมือนคำสั่งซื้อขาย ${p.tradeUi}`);

    console.log(
      `${where}: ${p.name} · รายงาน ${p.facts["รายงานฉบับ"]} · ทบทวน ${p.facts["รอบทบทวนล่าสุด"]} · ผลตรวจ ${p.big.match(/^\d+\/\d+/)?.[0] ?? "-"} ${JSON.stringify(p.counts)} · ทฤษฎี ${p.theories} · แหล่ง ${p.items} · ไม้ ${p.tranches} · ส่วน ${p.sections.join(",")}`
    );
  }

  // 5) hash เปิด details + ข้อย่อยเปิดด้วยคลิก/คีย์บอร์ด
  await page.goto(BASE + withTok(`/stock/${TICKERS[0]}`) + "#analysis", { waitUntil: "networkidle" });
  check(await page.evaluate(() => document.getElementById("analysis")?.open === true), "#analysis: ลิงก์ไม่เปิด <details>");
  const sum = page.locator(".sd-claims > summary").first();
  if (await sum.count()) {
    await sum.click();
    check(await page.evaluate(() => document.querySelector(".sd-claims").open), "ข้อย่อย: คลิกแล้วไม่เปิด");
    await sum.click();
    await sum.focus();
    await page.keyboard.press("Enter");
    check(await page.evaluate(() => document.querySelector(".sd-claims").open), "ข้อย่อย: Enter แล้วไม่เปิด");
  }
  check(errors.length === 0, `page error: ${errors.join(" | ")}`);

  // 6) ไม่พบ ticker
  await page.goto(BASE + withTok("/stock/ZZZZNOTREAL"), { waitUntil: "networkidle" });
  const nf = await page.evaluate(() => ({ hero: !!document.querySelector(".sd-hero"), text: document.body.innerText }));
  check(!nf.hero && /404|ไม่พบ|could not be found/i.test(nf.text), "ticker ที่ไม่มี: ไม่ได้หน้า not-found");
  await ctx.close();

  // login: ปุ่มติดตามอยู่ (ไม่กด)
  const cookie = await memberCookie(BASE);
  if (cookie) {
    const mctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await blockAccessLog(mctx);
    await mctx.addCookies([cookie]);
    const mp = await mctx.newPage();
    await mp.goto(BASE + `/stock/${TICKERS[0]}`, { waitUntil: "networkidle" });
    const p = await mp.evaluate(readPage);
    check(p.watchBtn, "login: ไม่มีปุ่มติดตาม");
    console.log(`member: ปุ่มติดตาม ${p.watchBtn ? "มี" : "ไม่มี"}`);
    await mctx.close();
  } else console.log("member: ข้าม (สร้าง session ทดสอบไม่ได้)");
} catch (e) {
  console.error("ตั้งค่า/เชื่อมต่อไม่ได้:", redact(String(e)));
  await browser.close();
  process.exit(2);
}
await browser.close();

if (failures.length) {
  console.log(`\nไม่ผ่าน ${failures.length} จุด:`);
  for (const f of failures) console.log("  - " + redact(f));
  process.exit(1);
}
console.log("\nผ่านทั้งหมด");
