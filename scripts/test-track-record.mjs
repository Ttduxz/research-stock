#!/usr/bin/env node
/**
 * หน้า /track-record (docs/design-brief.md PAGE 5) — ตัวเลขทุกตัวตรง DB + เห็นตัวหาร + โหลดรายละเอียดเมื่อกดเปิด
 * inbox 2026-11-30-redesign-all-pages ขั้น C · ไม่มีตัวเลขคงที่ในเทส: query DB เอง (อ่านอย่างเดียว) ณ ตอนรัน
 * กฎ "ผลล่าสุดของแต่ละข้อ" แบบเดิม (ยุบช่องว่างใน JS · review_date → review_id ลง, id ขึ้น) — สูตรเดียวกับ test-home-metrics
 *
 * ใช้: เปิดเว็บที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-track-record.mjs --base http://localhost:3100
 *
 *   1) หัวหน้า: ข้อมูล ณ = review_date ล่าสุดของข้อที่นับ · เริ่มเก็บผล = review_date แรกสุด · บริษัท = DB
 *   2) ภาพรวม 6 ตัวเลข = DB และบวกกันลงตัว · ตัวหารที่เขียนกำกับ (จาก รู้ผล / จาก ทั้งหมด) ถูก · รอผลไม่นับว่าถูกหรือผิด
 *   3) สมการ ยืนยัน ÷ รู้ผล = % และ "X ใน 10" · มีข้อความ "ไม่ใช่โอกาสทำกำไร" · ความเสี่ยงนับแยก = DB
 *   4) ผลสะสมรายสัปดาห์: แถวสุดท้าย = ตัวเลขสรุป · ทั้งหมดไม่ลดลงตามเวลา · แถวแรกครอบวันเริ่มเก็บผล
 *   5) กลุ่มอุตสาหกรรม: ผลรวมทั้งหมด/รู้ผล = สมมติฐานหลัก · ไม่เป็นไปตามคาด: จำนวน = DB การ์ด ≤ 4 ต่อกลุ่ม
 *   6) รายการ: ชิปทุกแท็บ = DB · หน้าละ 24 · หน้า 2 · ?tab= · ?stock= · เลือกบริษัทจาก select
 *   7) ความเบา: HTML < 600KB และไม่มีเนื้อหารายละเอียดติดมากับหน้า · กดการ์ด (คลิก/Enter) → โหลดจาก API แล้วแสดง · Esc ปิด
 *   8) API: id ผิดรูป 400 · ไม่ login/ไม่มี preview 401 · เมนูในหน้าชี้ id ที่มีจริง
 * exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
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
const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
};
const eq = (label, page, db) => check(page === db, `${label}: หน้าเว็บ ${page} ≠ DB ${db}`);
const num = (s) => Number(String(s ?? "").replace(/[^\d.-]/g, ""));
const n = (v) => v.toLocaleString("en-US");
const pct = (a, b) => `${Math.round((a / b) * 100)}%`;
const fmtDate = (d) =>
  new Date(String(d).slice(0, 10) + "T00:00:00Z").toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

// ---------------- DB (อ่านอย่างเดียว) ----------------
const url = envValue("TURSO_DATABASE_URL") || `file:${ROOT.replace(/\\/g, "/")}/data/stock.db`;
const db = createClient({ url, authToken: envValue("TURSO_AUTH_TOKEN") || undefined });
const THESIS = ["assumption", "catalyst"];

async function fromDb() {
  const rs = await db.execute(`
    SELECT c.id, c.ticker, c.claim_type, c.claim, c.status, c.impact, rv.review_date
    FROM thesis_checks c JOIN reviews rv ON rv.id = c.review_id
    ORDER BY rv.review_date DESC, c.review_id DESC, c.id ASC`);
  const seen = new Set();
  const latest = rs.rows.filter((r) => {
    const k = `${r.ticker}|${String(r.claim).replace(/\s+/g, " ").trim()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const thesis = latest.filter((r) => THESIS.includes(r.claim_type));
  const risks = latest.filter((r) => !THESIS.includes(r.claim_type));
  const c = (rows, s) => rows.filter((r) => r.status === s).length;
  const t = { confirmed: c(thesis, "confirmed"), weakened: c(thesis, "weakened"), broken: c(thesis, "broken"), total: thesis.length };
  t.resolved = t.confirmed + t.weakened + t.broken;
  t.pending = t.total - t.resolved;
  const group = (r) => {
    if (r.status === "too-early") return "wait";
    if (r.claim_type === "risk") {
      if (r.impact) return r.impact === "good" ? "risk-miss" : "risk-hit";
      return r.status === "confirmed" ? "risk-hit" : "risk-miss";
    }
    if (r.status === "broken") return "wrong";
    if (r.status === "weakened") return "weak";
    return "right";
  };
  const groups = { all: latest.length };
  for (const r of latest) groups[group(r)] = (groups[group(r)] ?? 0) + 1;
  const perTicker = new Map();
  for (const r of latest) perTicker.set(r.ticker, (perTicker.get(r.ticker) ?? 0) + 1);
  const all = rs.rows.map((r) => String(r.review_date)).filter(Boolean).sort();
  return {
    t,
    latest: latest.length,
    riskTotal: risks.length,
    riskPending: c(risks, "too-early"),
    groups,
    perTicker,
    companies: perTicker.size,
    asOf: latest.reduce((m, r) => (r.review_date > m ? r.review_date : m), ""),
    first: all[0],
    anyId: Number(latest[0]?.id),
  };
}

/* eslint-disable no-undef */
function readPage() {
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : null);
  const meta = {};
  for (const d of document.querySelectorAll(".rec-meta > div")) meta[txt(d.querySelector("dt"))] = txt(d.querySelector("dd"));
  const m = {};
  for (const d of document.querySelectorAll(".rec-m")) m[d.dataset.k] = { n: txt(d.querySelector(".rec-m-n")), of: txt(d.querySelector(".rec-m-of")) };
  const weeks = [...document.querySelectorAll("#weekly .rec-g-row:not(.rec-g-head)")].map((r) => ({
    label: txt(r.querySelector(".rec-g-label")),
    rate: txt(r.querySelector(".rec-rate b")),
    bar: r.querySelector(".rec-bar")?.getAttribute("aria-label") ?? "",
  }));
  const segs = [...document.querySelectorAll("#industry .rec-g-row:not(.rec-g-head)")].map((r) => txt(r.querySelectorAll(".rec-g-num")[0]));
  const tocIds = [...document.querySelectorAll(".rec-toc a")].map((a) => a.getAttribute("href").slice(1));
  return {
    meta,
    m,
    eq: [...document.querySelectorAll(".rec-eq-term b")].map(txt),
    read: txt(document.querySelector(".rec-eq-read")),
    caution: txt(document.querySelector(".rec-caution")),
    risk: txt(document.querySelector(".rec-risk-note")),
    weeks,
    segs,
    missHeads: [...document.querySelectorAll("#misses .rec-h3-n")].map(txt),
    missCols: [...document.querySelectorAll("#misses .rec-miss-col")].map((c) => c.querySelectorAll(".rec-miss").length),
    chips: [...document.querySelectorAll(".rec-chip")].map((c) => ({ label: txt(c).replace(/\s*[\d,]+$/, ""), n: txt(c.querySelector("b")), on: c.classList.contains("on") })),
    cards: document.querySelectorAll(".rec-grid .rec-card").length,
    more: txt(document.querySelector(".rec-more")),
    stockOptions: [...document.querySelectorAll(".rec-stock-pick option")].map((o) => o.value),
    tocMissing: tocIds.filter((id) => !document.getElementById(id)),
    disclaimer: txt(document.querySelector(".rec-disclaimer")),
  };
}
/* eslint-enable no-undef */

const TAB_KEY = { ทั้งหมด: "all", ถูกหักล้าง: "wrong", อ่อนลง: "weak", ความเสี่ยงที่กระทบหุ้น: "risk-hit", ยืนยันแล้ว: "right", ความเสี่ยงที่ไม่กระทบ: "risk-miss", รอผล: "wait" };

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
let browser;
try {
  const D = await fromDb();
  const t = D.t;
  console.log(`DB: สมมติฐานหลัก ${t.total} = ยืนยัน ${t.confirmed} + อ่อนลง ${t.weakened} + หักล้าง ${t.broken} (รู้ผล ${t.resolved}) + รอผล ${t.pending} · ความเสี่ยง ${D.riskTotal} · ทุกข้อ ${D.latest} · ${D.first} → ${D.asOf}`);
  check(t.confirmed + t.weakened + t.broken === t.resolved && t.resolved + t.pending === t.total, "DB บวกไม่ลงตัว");

  browser = await chromium.launch({ executablePath: exe, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await blockAccessLog(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));

  // 7) ความเบา
  const raw = await page.request.get(BASE + withTok("/track-record"), { timeout: 180000 });
  const html = await raw.text();
  const kb = Math.round(Buffer.byteLength(html) / 1024);
  check(raw.status() === 200, `/track-record ตอบ ${raw.status()}`);
  check(kb < 600, `HTML ${kb}KB (ต้อง < 600KB)`);
  check(!html.includes("หลักฐานที่ใช้ตัดสิน") && !html.includes("rec-detail\""), "รายละเอียดเต็มติดมากับหน้า (ควรโหลดเมื่อกดเปิด)");

  await page.goto(BASE + withTok("/track-record"), { waitUntil: "networkidle", timeout: 180000 });
  const P = await page.evaluate(readPage);

  // 1) หัวหน้า
  eq("ข้อมูล ณ รอบทบทวน", P.meta["ข้อมูล ณ รอบทบทวน"], fmtDate(D.asOf));
  eq("เริ่มเก็บผล", P.meta["เริ่มเก็บผล"], fmtDate(D.first));
  eq("บริษัท", num(P.meta["บริษัท"]), D.companies);

  // 2) ภาพรวม
  const pm = Object.fromEntries(Object.entries(P.m).map(([k, v]) => [k, num(v.n)]));
  eq("ทั้งหมด", pm.total, t.total);
  eq("รู้ผลแล้ว", pm.resolved, t.resolved);
  eq("ยืนยันแล้ว", pm.confirmed, t.confirmed);
  eq("อ่อนลง", pm.weakened, t.weakened);
  eq("ถูกหักล้าง", pm.invalidated, t.broken);
  eq("รอผล", pm.pending, t.pending);
  check(pm.confirmed + pm.weakened + pm.invalidated === pm.resolved, "บนหน้า: ยืนยัน+อ่อนลง+หักล้าง ≠ รู้ผล");
  check(pm.resolved + pm.pending === pm.total, "บนหน้า: รู้ผล+รอผล ≠ ทั้งหมด");
  eq("ตัวหาร รู้ผลแล้ว", P.m.resolved?.of, `จาก ${n(t.total)} · ${pct(t.resolved, t.total)}`);
  for (const [k, v] of [["confirmed", t.confirmed], ["weakened", t.weakened], ["invalidated", t.broken]])
    eq(`ตัวหาร ${k}`, P.m[k]?.of, `จาก ${n(t.resolved)} ที่รู้ผล · ${pct(v, t.resolved)}`);
  check((P.m.pending?.of ?? "").startsWith(`จาก ${n(t.total)}`) && /ไม่นับถูก\/ผิด/.test(P.m.pending?.of ?? ""), `ตัวหาร รอผล "${P.m.pending?.of}"`);

  // 3) สมการ + ความเสี่ยง
  eq("สมการ ยืนยัน", num(P.eq[0]), t.confirmed);
  eq("สมการ รู้ผล", num(P.eq[1]), t.resolved);
  eq("สมการ %", P.eq[2], pct(t.confirmed, t.resolved));
  if (t.resolved >= 10) check((P.read ?? "").includes(`${Math.round((t.confirmed / t.resolved) * 10)} ใน 10`), `"X ใน 10" ไม่ตรง: ${P.read}`);
  check(/ไม่ใช่โอกาสทำกำไร/.test(P.caution ?? ""), "ไม่มีคำเตือนว่าไม่ใช่โอกาสทำกำไร");
  check((P.risk ?? "").includes(`ความเสี่ยงที่เตือนไว้ ${n(D.riskTotal)} ข้อ`), "จำนวนความเสี่ยงไม่ตรง DB");
  check((P.risk ?? "").includes(`กระทบหุ้นแล้ว ${n(D.groups["risk-hit"] ?? 0)} ข้อ`), "ความเสี่ยงที่กระทบหุ้นไม่ตรง DB");
  check((P.risk ?? "").includes(`รอผล ${n(D.riskPending)} ข้อ`), "ความเสี่ยงที่รอผลไม่ตรง DB");

  // 4) รายสัปดาห์
  check(P.weeks.length > 0, "ไม่มีตารางรายสัปดาห์");
  if (P.weeks.length) {
    const last = P.weeks[P.weeks.length - 1];
    eq("รายสัปดาห์ แถวสุดท้าย ยืนยัน/รู้ผล", last.rate, `${n(t.confirmed)}/${n(t.resolved)}`);
    const totals = P.weeks.map((w) => [...w.bar.split(":").pop().matchAll(/(\d+)/g)].reduce((a, m) => a + Number(m[1]), 0));
    eq("รายสัปดาห์ แถวสุดท้าย ทั้งหมด", totals[totals.length - 1], t.total);
    check(totals.every((v, i) => i === 0 || v >= totals[i - 1]), `รายสัปดาห์: จำนวนสะสมลดลง ${totals.join(",")}`);
    console.log(`รายสัปดาห์ ${P.weeks.length} แถว: ${P.weeks[0].label} … ${last.label} ${last.rate}`);
  }

  // 5) กลุ่ม + ไม่เป็นไปตามคาด
  const segSum = P.segs.reduce((a, s) => {
    const [r, all] = String(s).replace(/[^\d/]/g, "").split("/").map(Number);
    return [a[0] + r, a[1] + all];
  }, [0, 0]);
  eq("กลุ่มอุตสาหกรรม รวมรู้ผล", segSum[0], t.resolved);
  eq("กลุ่มอุตสาหกรรม รวมทั้งหมด", segSum[1], t.total);
  eq("ไม่เป็นไปตามคาด ถูกหักล้าง", P.missHeads[0], `${n(t.broken)} จาก ${n(t.resolved)} ที่รู้ผล`);
  eq("ไม่เป็นไปตามคาด อ่อนลง", P.missHeads[1], `${n(t.weakened)} จาก ${n(t.resolved)} ที่รู้ผล`);
  eq("การ์ดถูกหักล้าง", P.missCols[0], Math.min(4, t.broken));
  eq("การ์ดอ่อนลง", P.missCols[1], Math.min(4, t.weakened));

  // 6) รายการ
  for (const c of P.chips) {
    const k = TAB_KEY[c.label];
    if (!k) check(false, `ชิปที่ไม่รู้จัก "${c.label}"`);
    else eq(`ชิป ${c.label}`, num(c.n), D.groups[k] ?? 0);
  }
  eq("การ์ดหน้าแรก", P.cards, Math.min(24, D.latest));
  eq("ตัวเลือกบริษัท", P.stockOptions.length - 1, D.perTicker.size);
  check(P.tocMissing.length === 0, `เมนูในหน้าชี้ id ที่ไม่มี ${P.tocMissing.join(",")}`);
  check(/ไม่ใช่คำแนะนำการลงทุน/.test(P.disclaimer ?? ""), "ไม่มี disclaimer ท้ายหน้า");
  console.log(`/track-record: HTML ${kb}KB · ${JSON.stringify(pm)} · ${P.eq.join(" ")} · ชิป ${P.chips.map((c) => `${c.label} ${c.n}`).join(", ")} · ${P.more}`);

  if (D.latest > 24) {
    await page.goto(BASE + withTok("/track-record?page=2"), { waitUntil: "networkidle", timeout: 180000 });
    const P2 = await page.evaluate(readPage);
    eq("หน้า 2 การ์ด", P2.cards, Math.min(24, D.latest - 24));
    check((P2.more ?? "").includes(`แสดง 25–${Math.min(48, D.latest)} จาก ${D.latest.toLocaleString()} ข้อ`), `หน้า 2 ข้อความ: ${P2.more}`);
  }
  await page.goto(BASE + withTok("/track-record?tab=wrong"), { waitUntil: "networkidle", timeout: 180000 });
  const W = await page.evaluate(readPage);
  check(W.chips.find((c) => c.on)?.label === "ถูกหักล้าง", "?tab=wrong ไม่ได้เลือกแท็บถูกหักล้าง");
  eq("แท็บถูกหักล้าง การ์ด", W.cards, Math.min(24, D.groups.wrong ?? 0));
  const [tk, tkN] = [...D.perTicker.entries()].sort((a, b) => b[1] - a[1])[0];
  await page.goto(BASE + withTok(`/track-record?stock=${tk}`), { waitUntil: "networkidle", timeout: 180000 });
  const S = await page.evaluate(readPage);
  eq(`?stock=${tk} ชิปทั้งหมด`, num(S.chips.find((c) => c.label === "ทั้งหมด")?.n), tkN);
  eq(`?stock=${tk} การ์ด`, S.cards, Math.min(24, tkN));
  await page.goto(BASE + withTok("/track-record"), { waitUntil: "networkidle", timeout: 180000 });
  await Promise.all([page.waitForURL(/stock=/, { timeout: 60000 }), page.selectOption(".rec-stock-pick select", tk)]);
  await page.waitForLoadState("networkidle");
  const S2 = await page.evaluate(readPage);
  eq(`เลือก ${tk} จาก select`, num(S2.chips.find((c) => c.label === "ทั้งหมด")?.n), tkN);

  // 7) เปิดรายละเอียด: คลิก (การ์ดรายการ) + Enter (การ์ดไม่เป็นไปตามคาด) · Esc ปิด
  await page.goto(BASE + withTok("/track-record"), { waitUntil: "networkidle", timeout: 180000 });
  const card = page.locator(".rec-grid .rec-open").first();
  const [apiRes] = await Promise.all([page.waitForResponse((r) => r.url().includes("/api/track-record/"), { timeout: 60000 }), card.click()]);
  check(apiRes.status() === 200, `API ตอบ ${apiRes.status()}`);
  const dlg = page.locator(".rec-grid dialog[open]").first();
  await dlg.locator(".rec-detail").waitFor({ timeout: 30000 });
  check(await dlg.locator(".rec-step").first().isVisible(), "กดการ์ดแล้วไม่เห็นรายละเอียด");
  await page.keyboard.press("Escape");
  check((await page.locator("dialog[open]").count()) === 0, "Esc ไม่ปิดหน้าต่าง");
  const miss = page.locator("#misses .rec-open").first();
  if (await miss.count()) {
    await miss.focus();
    await page.keyboard.press("Enter");
    await page.locator("#misses dialog[open] .rec-detail").first().waitFor({ timeout: 30000 });
    check(await page.locator("#misses dialog[open] .rec-detail").first().isVisible(), "Enter บนการ์ดไม่เป็นไปตามคาดไม่เปิดรายละเอียด");
    await page.locator("#misses dialog[open] .wc-close").first().click();
  }
  check(errors.length === 0, `page error: ${errors.join(" | ")}`);

  // 8) API
  const bad = await page.request.get(BASE + withTok("/api/track-record/abc"));
  eq("API id ผิดรูป", bad.status(), 400);
  const anon = await browser.newContext();
  const ar = await anon.request.get(BASE + `/api/track-record/${D.anyId}`, { maxRedirects: 0 });
  eq("API ไม่ login", ar.status(), 401);
  await anon.close();
  await ctx.close();
} catch (e) {
  console.error(redact(`ตั้งค่า/เชื่อมต่อไม่ได้: ${e?.message ?? e}`));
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
