#!/usr/bin/env node
/**
 * ตัวเลขผลตรวจบนหน้าแรก (และ /track-record) ต้องตรงกับ DB ณ ตอนรัน — inbox 2026-11-30-redesign-all-pages ขั้น A ข้อ 3 + ขั้น B
 * ไม่มีตัวเลขคงที่ในเทส: query DB เอง (อ่านอย่างเดียว) ด้วยกฎ "ผลล่าสุดของแต่ละข้อ" แบบเดิมของ listTrackRecordRows
 * (ยุบช่องว่างใน JS) แล้วเทียบกับที่หน้าเว็บแสดง — จับได้ทั้งเลขผิด, cache ค้าง, และ SQL แบบเบา (listTrackRecordSlim) นับเพี้ยน
 *
 * ใช้: เปิดเว็บที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-home-metrics.mjs --base http://localhost:3100 [--no-track-record]
 *
 * ตรวจหน้าแรก:
 *   - ยืนยัน / อ่อนลง / ถูกหักล้าง / รอผล / รู้ผลแล้ว / ทั้งหมด = DB · ยืนยัน+อ่อนลง+หักล้าง = รู้ผลแล้ว · รู้ผลแล้ว+รอผล = ทั้งหมด (ทั้งตัวเลขบนหน้าและ DB)
 *   - อัตรายืนยัน (%) และ "X ใน 10" คิดจากตัวเลขบนหน้าได้ตรง · ความเสี่ยงที่ไม่นับรวม = DB
 *   - ป้ายวันที่: "รายงานฉบับล่าสุด" = MAX(run_date) · "รอบทบทวนล่าสุด" = MAX(review_date) · สองป้ายแยกกัน (คนละ <dt>)
 *     และ "ข้อมูล ณ รอบทบทวน" ของผลตรวจ = review_date ล่าสุดของข้อที่นับ
 * ตรวจ /track-record (ขั้น B — หน้าเบาลงแต่ตัวเลขต้องตรง DB ทุกตัว):
 *   - ตัวเลขในตารางสรุป + จำนวนในชิปตัวกรองทุกแท็บ = DB · HTML < 2MB · หน้า 2 และตัวกรองแท็บ/หุ้นทำงาน (การ์ดไม่เกินหน้าละ 24)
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
const TRACK = !args.includes("--no-track-record");

const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
};
const eq = (label, page, db) => check(page === db, `${label}: หน้าเว็บ ${page} ≠ DB ${db}`);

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
  const count = (rows, s) => rows.filter((r) => r.status === s).length;
  const t = {
    confirmed: count(thesis, "confirmed"),
    weakened: count(thesis, "weakened"),
    broken: count(thesis, "broken"),
    pending: thesis.filter((r) => !["confirmed", "weakened", "broken"].includes(r.status)).length,
    total: thesis.length,
  };
  t.resolved = t.confirmed + t.weakened + t.broken;
  const riskResolved = risks.filter((r) => r.status !== "too-early").length;
  // กลุ่มของรายการใน /track-record (ตรรกะเดียวกับ feedGroup ใน app/track-record/page.tsx)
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
  const maxOf = async (sql) => (await db.execute(sql)).rows[0]?.d ?? null;
  return {
    t,
    raw: rs.rows.length,
    latest: latest.length,
    riskTotal: risks.length,
    riskResolved,
    groups,
    perTicker,
    companiesTracked: new Set(latest.map((r) => r.ticker)).size,
    thesisAsOf: thesis.reduce((m, r) => (r.review_date > m ? r.review_date : m), ""),
    checksAsOf: latest.reduce((m, r) => (r.review_date > m ? r.review_date : m), ""),
    firstReview: latest.reduce((m, r) => (!m || r.review_date < m ? r.review_date : m), ""),
    lastReport: await maxOf("SELECT MAX(r.run_date) AS d FROM research_runs r JOIN stocks s ON s.ticker = r.ticker"),
    lastReview: await maxOf("SELECT MAX(v.review_date) AS d FROM reviews v JOIN stocks s ON s.ticker = v.ticker"),
    stocks: Number((await db.execute("SELECT COUNT(*) AS n FROM stocks")).rows[0].n),
  };
}

/** วันที่แบบเดียวกับ lib/stock-price.ts fmtDate */
const fmtDate = (d) =>
  new Date(String(d).slice(0, 10) + "T00:00:00Z").toLocaleDateString("th-TH", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const num = (s) => Number(String(s ?? "").replace(/[^\d.-]/g, ""));

// ---------------- หน้าเว็บ ----------------
/* eslint-disable no-undef */
function readHome() {
  const txt = (el) => (el ? el.textContent.trim() : null);
  const sec = document.querySelector("#record");
  const legend = {};
  for (const li of sec?.querySelectorAll(".hp-legend li") ?? []) legend[li.querySelector(".hp-sw")?.dataset.s] = txt(li.querySelector("b"));
  const eq = [...(sec?.querySelectorAll(".hp-eq-term b") ?? [])].map(txt);
  const cap = [...(sec?.querySelectorAll(".hp-dist-cap b") ?? [])].map(txt);
  const meta = {};
  for (const d of document.querySelectorAll(".hp-hero-meta > div")) meta[txt(d.querySelector("dt"))] = txt(d.querySelector("dd"));
  return {
    found: !!sec,
    legend,
    eq,
    cap,
    big: txt(sec?.querySelector(".hp-perf-num")),
    desc: txt(sec?.querySelector(".hp-head")) ?? txt(sec),
    note: txt(sec?.querySelector(".hp-note")),
    meta,
    metaDts: [...document.querySelectorAll(".hp-hero-meta dt")].map(txt),
    updates: txt(document.querySelector("#updates")),
  };
}
function readTrack() {
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : null);
  return {
    rows: [...document.querySelectorAll(".tr2-ledger .tr2-row")].map((r) => ({ dt: txt(r.querySelector("dt")), dd: txt(r.querySelector("dd")) })),
    asOf: txt(document.querySelector(".tr2-ledger-head")),
    chips: [...document.querySelectorAll(".tr2-chip")].map((c) => ({ label: txt(c).replace(/\s*[\d,]+$/, ""), n: txt(c.querySelector("b")), on: c.classList.contains("on") })),
    cards: document.querySelectorAll(".tr2-grid .tr2-card").length,
    more: txt(document.querySelector(".tr2-more")),
    misses: document.querySelectorAll("#misses .tr2-miss").length,
    stockOptions: [...document.querySelectorAll(".tr2-stock-pick option")].map((o) => o.value),
  };
}
/* eslint-enable no-undef */

const TAB_KEY = {
  ทั้งหมด: "all",
  ทายผิด: "wrong",
  เริ่มไม่ใช่: "weak",
  ความเสี่ยงที่กระทบหุ้น: "risk-hit",
  ทายถูก: "right",
  ความเสี่ยงที่ไม่กระทบ: "risk-miss",
  ยังไม่รู้ผล: "wait",
};

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
let D;
let browser;
try {
  D = await fromDb();
  browser = await chromium.launch({ executablePath: exe, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await blockAccessLog(ctx);
  const page = await ctx.newPage();

  // ---------- หน้าแรก ----------
  const r = await page.goto(BASE + withTok("/"), { waitUntil: "networkidle", timeout: 180000 });
  if (!r || r.status() >= 400) throw new Error(`หน้าแรกตอบ ${r && r.status()}`);
  const H = await page.evaluate(readHome);
  const t = D.t;
  console.log(
    `DB ณ ตอนรัน: thesis_checks ${D.raw} แถว → ผลล่าสุด ${D.latest} ข้อ · สมมติฐานหลัก ${t.total} = ยืนยัน ${t.confirmed} + อ่อนลง ${t.weakened} + หักล้าง ${t.broken} (รู้ผล ${t.resolved}) + รอผล ${t.pending} · ความเสี่ยง ${D.riskTotal}`
  );
  console.log(`DB วันที่: รายงานล่าสุด ${D.lastReport} · รอบทบทวนล่าสุด ${D.lastReview} · ผลตรวจล่าสุด ${D.thesisAsOf}`);
  check(H.found, "หน้าแรกไม่มี section #record");
  // DB บวกกันลงตัว
  check(t.confirmed + t.weakened + t.broken === t.resolved && t.resolved + t.pending === t.total, "DB บวกไม่ลงตัว (มีสถานะแปลก?)");
  const page6 = {
    confirmed: num(H.legend.confirmed),
    weakened: num(H.legend.weakened),
    broken: num(H.legend.invalidated),
    pending: num(H.legend.pending),
    eqConfirmed: num(H.eq[0]),
    eqResolved: num(H.eq[1]),
    eqPct: H.eq[2],
    capTotal: num(H.cap[0]),
    capResolved: num(H.cap[1]),
    capPending: num(H.cap[2]),
  };
  console.log(
    `หน้าแรก: ยืนยัน ${page6.confirmed} + อ่อนลง ${page6.weakened} + หักล้าง ${page6.broken} = รู้ผล ${page6.capResolved} · รู้ผล ${page6.capResolved} + รอผล ${page6.capPending} = ทั้งหมด ${page6.capTotal} · ${page6.eqConfirmed} ÷ ${page6.eqResolved} = ${page6.eqPct} · ${H.big ?? "-"}`
  );
  eq("ยืนยันแล้ว", page6.confirmed, t.confirmed);
  eq("อ่อนลง", page6.weakened, t.weakened);
  eq("ถูกหักล้าง", page6.broken, t.broken);
  eq("รอผล", page6.pending, t.pending);
  eq("รอผล (คำบรรยายแถบ)", page6.capPending, t.pending);
  eq("รู้ผลแล้ว (คำบรรยายแถบ)", page6.capResolved, t.resolved);
  eq("รู้ผลแล้ว (สมการ)", page6.eqResolved, t.resolved);
  eq("ยืนยัน (สมการ)", page6.eqConfirmed, t.confirmed);
  eq("ทั้งหมด", page6.capTotal, t.total);
  check(page6.confirmed + page6.weakened + page6.broken === page6.capResolved, `บนหน้า: ${page6.confirmed}+${page6.weakened}+${page6.broken} ≠ รู้ผล ${page6.capResolved}`);
  check(page6.capResolved + page6.capPending === page6.capTotal, `บนหน้า: ${page6.capResolved}+${page6.capPending} ≠ ทั้งหมด ${page6.capTotal}`);
  if (t.resolved > 0) {
    eq("อัตรายืนยัน", page6.eqPct, `${Math.round((t.confirmed / t.resolved) * 100)}%`);
    if (H.big) eq("X ใน 10", H.big.replace(/\s+/g, " "), `${Math.round((t.confirmed / t.resolved) * 10)} ใน 10`);
  }
  check((H.note ?? "").includes(`ความเสี่ยงที่เตือนไว้ ${D.riskTotal.toLocaleString("en-US")} ข้อ`), `จำนวนความเสี่ยงที่ไม่นับรวมไม่ตรง DB ${D.riskTotal}`);
  check((H.desc ?? "").includes(`ข้อมูล ณ รอบทบทวน ${fmtDate(D.thesisAsOf)}`), `"ข้อมูล ณ รอบทบทวน" ไม่ตรง ${fmtDate(D.thesisAsOf)}`);
  // ป้ายวันที่แยกกัน
  const rep = H.meta["รายงานฉบับล่าสุด"];
  const rev = H.meta["รอบทบทวนล่าสุด"];
  console.log(`หน้าแรก ป้ายวันที่: รายงานฉบับล่าสุด "${rep}" · รอบทบทวนล่าสุด "${rev}" · บริษัท ${H.meta["บริษัทที่ติดตาม"]}`);
  eq("รายงานฉบับล่าสุด", rep, D.lastReport ? fmtDate(D.lastReport) : undefined);
  eq("รอบทบทวนล่าสุด", rev, D.lastReview ? fmtDate(D.lastReview) : undefined);
  check(H.metaDts.filter((d) => d === "รายงานฉบับล่าสุด").length === 1 && H.metaDts.filter((d) => d === "รอบทบทวนล่าสุด").length === 1, "ป้ายวันรายงาน/วันทบทวนไม่แยกเป็นคนละช่อง");
  check(!H.metaDts.some((d) => /วิจัยล่าสุด|อัปเดตล่าสุด/.test(d)), "มีป้ายรวม 'วิจัย/อัปเดตล่าสุด' ที่ไม่บอกชนิดวันที่");
  eq("บริษัทที่ติดตาม", num(H.meta["บริษัทที่ติดตาม"]), D.stocks);
  if (D.lastReview) check((H.updates ?? "").includes(`รอบทบทวนล่าสุด · ${fmtDate(D.lastReview)}`), "หัวส่วนรอบทบทวนล่าสุดไม่ใช้วันทบทวน");
  if (D.lastReport && D.lastReview && D.lastReport !== D.lastReview)
    check((H.updates ?? "").includes(`รายงานฉบับล่าสุดออก ${fmtDate(D.lastReport)}`), "ส่วนรอบทบทวนไม่ได้บอกวันรายงานแยก");

  // ---------- /track-record ----------
  if (TRACK) {
    const tr = await page.request.get(BASE + withTok("/track-record"), { timeout: 180000 });
    const html = await tr.text();
    const kb = Math.round(Buffer.byteLength(html) / 1024);
    check(tr.status() < 400, `/track-record ตอบ ${tr.status()}`);
    check(kb < 2048, `/track-record HTML ${kb}KB (ต้อง < 2MB)`);
    await page.goto(BASE + withTok("/track-record"), { waitUntil: "networkidle", timeout: 180000 });
    const T = await page.evaluate(readTrack);
    const dd = (re) => T.rows.find((x) => re.test(x.dt))?.dd ?? "";
    const dt = (re) => T.rows.find((x) => re.test(x.dt))?.dt ?? "";
    const rate = t.resolved ? `${((t.confirmed / t.resolved) * 100).toFixed(1)}%` : "–";
    eq("track-record อัตรายืนยัน", dd(/สัดส่วนที่หลักฐานยืนยัน/), rate);
    check(dt(/สัดส่วนที่หลักฐานยืนยัน/).includes(`ยืนยัน ${t.confirmed} จาก ${t.resolved} ข้อ`), "track-record: 'ยืนยัน X จาก Y' ไม่ตรง DB");
    eq("track-record ตัดสินแล้ว / ยังรอผล", dd(/ตัดสินแล้ว \/ ยังรอผล/), `${t.resolved} / ${t.pending}`);
    eq("track-record ผิด / เริ่มไม่ใช่", dd(/ผิด \/ เริ่มไม่ใช่/), `${t.broken} / ${t.weakened}`);
    eq("track-record ความเสี่ยงที่กระทบ", num(dd(/ความเสี่ยงที่เตือนไว้แล้วกระทบหุ้น/)), D.groups["risk-hit"] ?? 0);
    check(dt(/ความเสี่ยงที่เตือนไว้แล้วกระทบหุ้น/).includes(`จากความเสี่ยงทั้งหมด ${D.riskTotal} ข้อ (รู้ผลแล้ว ${D.riskResolved})`), "track-record: จำนวนความเสี่ยงไม่ตรง DB");
    eq("track-record ข้อสรุปทั้งหมด", num(dd(/ข้อสรุปที่ติดตามทั้งหมด/)), D.latest);
    check(dt(/ข้อสรุปที่ติดตามทั้งหมด/).includes(`จาก ${D.companiesTracked} บริษัท · สมมุติฐาน + ปัจจัยกระตุ้น ${t.total} · ความเสี่ยง ${D.riskTotal}`), "track-record: บริษัท/แยกประเภทไม่ตรง DB");
    check((T.asOf ?? "").includes(`ข้อมูล ณ ${fmtDate(D.checksAsOf)}`), `track-record: "ข้อมูล ณ" ไม่ตรง ${fmtDate(D.checksAsOf)} (${T.asOf})`);
    for (const c of T.chips) {
      const k = TAB_KEY[c.label];
      if (!k) {
        check(false, `ชิปที่ไม่รู้จัก "${c.label}"`);
        continue;
      }
      eq(`track-record ชิป ${c.label}`, num(c.n), D.groups[k] ?? 0);
    }
    check(T.cards === Math.min(24, D.latest), `track-record หน้าแรกของรายการมีการ์ด ${T.cards} (ควร ${Math.min(24, D.latest)})`);
    eq("track-record ข้อที่ผิด+เริ่มไม่ใช่ที่ยกขึ้นมา", T.misses, (D.groups.wrong ?? 0) + Math.min(6, D.groups.weak ?? 0));
    eq("track-record ตัวเลือกหุ้น", T.stockOptions.length - 1, D.perTicker.size);
    console.log(`/track-record: HTML ${kb}KB · ${T.rows.map((x) => x.dd).join(" | ")} · ชิป ${T.chips.map((c) => `${c.label} ${c.n}`).join(", ")} · การ์ด ${T.cards} · ${T.more}`);

    // หน้า 2 + ตัวกรองแท็บ + ตัวกรองหุ้น (ผ่าน URL)
    const pages = Math.ceil(D.latest / 24);
    if (pages > 1) {
      await page.goto(BASE + withTok("/track-record?page=2"), { waitUntil: "networkidle", timeout: 180000 });
      const P2 = await page.evaluate(readTrack);
      check(P2.cards === Math.min(24, D.latest - 24), `track-record หน้า 2 มีการ์ด ${P2.cards}`);
      check((P2.more ?? "").includes(`แสดง 25–${Math.min(48, D.latest)} จาก ${D.latest.toLocaleString()} ข้อ`), `track-record หน้า 2 ข้อความไม่ตรง: ${P2.more}`);
    }
    await page.goto(BASE + withTok("/track-record?tab=wrong"), { waitUntil: "networkidle", timeout: 180000 });
    const W = await page.evaluate(readTrack);
    check(W.chips.find((c) => c.on)?.label === "ทายผิด", "track-record ?tab=wrong ไม่ได้เลือกแท็บทายผิด");
    eq("track-record แท็บทายผิด จำนวนการ์ด", W.cards, Math.min(24, D.groups.wrong ?? 0));
    const [tk, tkN] = [...D.perTicker.entries()].sort((a, b) => b[1] - a[1])[0];
    await page.goto(BASE + withTok(`/track-record?stock=${tk}`), { waitUntil: "networkidle", timeout: 180000 });
    const S = await page.evaluate(readTrack);
    eq(`track-record ?stock=${tk} ชิปทั้งหมด`, num(S.chips.find((c) => c.label === "ทั้งหมด")?.n), tkN);
    eq(`track-record ?stock=${tk} การ์ด`, S.cards, Math.min(24, tkN));
    // เลือกหุ้นจาก select (ฟอร์ม GET ส่งเองเมื่อเลือก)
    await page.goto(BASE + withTok("/track-record"), { waitUntil: "networkidle", timeout: 180000 });
    await Promise.all([page.waitForURL(/stock=/, { timeout: 60000 }), page.selectOption(".tr2-stock-pick select", tk)]);
    await page.waitForLoadState("networkidle");
    const S2 = await page.evaluate(readTrack);
    eq(`track-record เลือกหุ้น ${tk} จาก select`, num(S2.chips.find((c) => c.label === "ทั้งหมด")?.n), tkN);
    // กดการ์ดเปิดรายละเอียด (dialog) ได้
    await page.locator(".tr2-grid .tr2-open").first().click();
    check(await page.locator(".tr2-grid dialog[open]").first().isVisible(), "กดการ์ดแล้วรายละเอียดไม่เปิด");
  }
  await browser.close();
} catch (e) {
  console.error(redact(`ตั้งค่า/เชื่อมต่อไม่ได้: ${e?.message ?? e}`));
  await browser?.close();
  process.exit(2);
}

if (failures.length) {
  console.log(`\nไม่ผ่าน ${failures.length} จุด:`);
  for (const f of failures) console.log("  - " + f);
  process.exit(1);
}
console.log("\nผ่านทั้งหมด");
