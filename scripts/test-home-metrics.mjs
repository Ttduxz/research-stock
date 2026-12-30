#!/usr/bin/env node
/**
 * ตัวเลขผลตรวจบนหน้าแรก (และ /track-record) ต้องตรงกับ DB ณ ตอนรัน — inbox 2026-11-30-redesign-all-pages ขั้น A ข้อ 3 + ขั้น B
 * ไม่มีตัวเลขคงที่ในเทส: query DB เอง (อ่านอย่างเดียว) ด้วยกฎ "ผลล่าสุดของแต่ละข้อ" แบบเดิมของ listTrackRecordRows
 * (ยุบช่องว่างใน JS) แล้วเทียบกับที่หน้าเว็บแสดง — จับได้ทั้งเลขผิด, cache ค้าง, และ SQL แบบเบา (listTrackRecordSlim) นับเพี้ยน
 *
 * ใช้: เปิดเว็บที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-home-metrics.mjs --base http://localhost:3100
 *
 * ตรวจหน้าแรก:
 *   - ยืนยัน / อ่อนลง / ถูกหักล้าง / รอผล / รู้ผลแล้ว / ทั้งหมด = DB · ยืนยัน+อ่อนลง+หักล้าง = รู้ผลแล้ว · รู้ผลแล้ว+รอผล = ทั้งหมด (ทั้งตัวเลขบนหน้าและ DB)
 *   - อัตรายืนยัน (%) และ "X ใน 10" คิดจากตัวเลขบนหน้าได้ตรง · ความเสี่ยงที่ไม่นับรวม = DB
 *   - ป้ายวันที่: "รายงานฉบับล่าสุด" = MAX(run_date) · "รอบทบทวนล่าสุด" = MAX(review_date) · สองป้ายแยกกัน (คนละ <dt>)
 *     และ "ข้อมูล ณ รอบทบทวน" ของผลตรวจ = review_date ล่าสุดของข้อที่นับ
 * /methodology (ตัวอย่างการคำนวณ) และ /login (ผลตรวจ + ป้ายวันที่ + จำนวนบริษัท/insight ตอนยังไม่ login) ตรวจด้วยกฎเดียวกัน
 * /track-record ย้ายไปตรวจที่ scripts/test-track-record.mjs (รีดีไซน์ PAGE 5 — ตัวเลข/ตัวกรอง/แบ่งหน้า/โหลดรายละเอียดเมื่อกดเปิด)
 * (--no-track-record ยังรับได้ แต่ไม่มีผลแล้ว)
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
    hints: Number((await db.execute("SELECT COUNT(*) AS n FROM hints")).rows[0].n),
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
/* eslint-enable no-undef */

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
  // วงแสงบนสุด: 1 ขีด = สมมติฐานหลัก 1 ข้อ — นับจากความยาวเส้นจริงหารระยะต่อขีด
  const arc = await page.evaluate(() => {
    const unit = (document.querySelector(".hp-arc [stroke-dasharray]")?.getAttribute("stroke-dasharray") ?? "").split(" ").reduce((a, v) => a + Number(v), 0);
    const ticks = (q) => [...document.querySelectorAll(q)].reduce((a, e) => a + Math.round(e.getTotalLength() / unit), 0);
    return { ok: ticks(".hp-arc-ok"), all: ticks(".hp-arc-ok") + ticks(".hp-arc-rest") };
  });
  console.log(`วงแสง hero: ขีดเขียว ${arc.ok} · ทั้งหมด ${arc.all}`);
  eq("วงแสง hero ขีดเขียว", arc.ok, t.confirmed);
  eq("วงแสง hero ขีดทั้งหมด", arc.all, t.total);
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

  // ---------- /methodology: ตัวอย่างการคำนวณ "ใน 10" ใช้ตัวเลขชุดเดียวกับ DB ----------
  const rm = await page.goto(BASE + withTok("/methodology"), { waitUntil: "networkidle", timeout: 180000 });
  if (!rm || rm.status() >= 400) throw new Error(`/methodology ตอบ ${rm && rm.status()}`);
  const M = await page.evaluate(() => {
    const ex = document.querySelector("#mt-example");
    const v = {};
    for (const b of ex?.querySelectorAll("b[data-k]") ?? []) v[b.dataset.k] = b.textContent.trim();
    return { found: !!ex, v, cap: ex?.querySelector("figcaption")?.textContent.trim() ?? "", facts: document.querySelector(".mt-facts")?.textContent ?? "" };
  });
  console.log(`/methodology ตัวอย่าง: ${JSON.stringify(M.v)}`);
  check(M.found, "/methodology ไม่มีตัวอย่างการคำนวณ (#mt-example)");
  eq("/methodology ยืนยัน", num(M.v.confirmed), t.confirmed);
  eq("/methodology อ่อนลง", num(M.v.weakened), t.weakened);
  eq("/methodology ถูกหักล้าง", num(M.v.broken), t.broken);
  eq("/methodology รู้ผลแล้ว", num(M.v.resolved), t.resolved);
  eq("/methodology รอผล", num(M.v.pending), t.pending);
  eq("/methodology ทั้งหมด", num(M.v.total), t.total);
  check(num(M.v.confirmed) + num(M.v.weakened) + num(M.v.broken) === num(M.v.resolved), "/methodology บนหน้า: ยืนยัน+อ่อนลง+หักล้าง ≠ รู้ผล");
  check(num(M.v.resolved) + num(M.v.pending) === num(M.v.total), "/methodology บนหน้า: รู้ผล+รอผล ≠ ทั้งหมด");
  if (t.resolved > 0) {
    eq("/methodology อัตรายืนยัน", M.v.pct, `${Math.round((t.confirmed / t.resolved) * 100)}%`);
    if (M.v.out10) eq("/methodology X ใน 10", M.v.out10, `${Math.round((t.confirmed / t.resolved) * 10)} ใน 10`);
  }
  check(M.cap.includes(`ณ รอบทบทวน ${fmtDate(D.thesisAsOf)}`), `/methodology "ณ รอบทบทวน" ไม่ตรง ${fmtDate(D.thesisAsOf)}`);
  check(M.facts.includes(fmtDate(D.thesisAsOf)), "/methodology ป้ายรอบทบทวนล่าสุดไม่ตรง DB");

  // ---------- /login (คนที่ยังไม่ login — context ใหม่ไม่มี cookie/token) ตัวเลขชุดเดียวกับหน้าแรก = DB ----------
  const gctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await blockAccessLog(gctx);
  const gp = await gctx.newPage();
  const rl = await gp.goto(BASE + "/login", { waitUntil: "networkidle", timeout: 180000 });
  if (!rl || rl.status() >= 400) throw new Error(`/login ตอบ ${rl && rl.status()}`);
  const L = await gp.evaluate(readHome);
  const extra = await gp.evaluate(() => ({
    access: [...document.querySelectorAll(".lg-access .hp-path-t")].map((e) => e.textContent.trim()),
    google: !!document.querySelector("form button[type=submit]")?.textContent.includes("Google"),
    links: [...document.querySelectorAll("main a[href]")].map((a) => a.getAttribute("href")),
  }));
  const lg = {
    confirmed: num(L.legend.confirmed),
    weakened: num(L.legend.weakened),
    broken: num(L.legend.invalidated),
    pending: num(L.legend.pending),
    eqConfirmed: num(L.eq[0]),
    eqResolved: num(L.eq[1]),
    capTotal: num(L.cap[0]),
    capResolved: num(L.cap[1]),
    capPending: num(L.cap[2]),
  };
  console.log(`/login: ${lg.confirmed}+${lg.weakened}+${lg.broken}=${lg.capResolved} · ${lg.capResolved}+${lg.capPending}=${lg.capTotal} · ${L.eq[2]} · ${L.big ?? "-"} · ${extra.access.join(" | ")}`);
  check(L.found, "/login ไม่มีส่วนผลตรวจ #record");
  check(extra.google, "/login ไม่มีปุ่มเข้าสู่ระบบด้วย Google");
  eq("/login ยืนยัน", lg.confirmed, t.confirmed);
  eq("/login อ่อนลง", lg.weakened, t.weakened);
  eq("/login ถูกหักล้าง", lg.broken, t.broken);
  eq("/login รอผล", lg.pending, t.pending);
  eq("/login รู้ผลแล้ว", lg.capResolved, t.resolved);
  eq("/login รู้ผลแล้ว (สมการ)", lg.eqResolved, t.resolved);
  eq("/login ยืนยัน (สมการ)", lg.eqConfirmed, t.confirmed);
  eq("/login ทั้งหมด", lg.capTotal, t.total);
  check(lg.confirmed + lg.weakened + lg.broken === lg.capResolved && lg.capResolved + lg.capPending === lg.capTotal, "/login บนหน้าบวกไม่ลงตัว");
  if (t.resolved > 0) {
    eq("/login อัตรายืนยัน", L.eq[2], `${Math.round((t.confirmed / t.resolved) * 100)}%`);
    if (L.big) eq("/login X ใน 10", L.big.replace(/\s+/g, " "), `${Math.round((t.confirmed / t.resolved) * 10)} ใน 10`);
  }
  check((L.note ?? "").includes(`ความเสี่ยงที่เตือนไว้ ${D.riskTotal.toLocaleString("en-US")} ข้อ`), `/login จำนวนความเสี่ยงไม่ตรง DB ${D.riskTotal}`);
  eq("/login รายงานฉบับล่าสุด", L.meta["รายงานฉบับล่าสุด"], D.lastReport ? fmtDate(D.lastReport) : undefined);
  eq("/login รอบทบทวนล่าสุด", L.meta["รอบทบทวนล่าสุด"], D.lastReview ? fmtDate(D.lastReview) : undefined);
  eq("/login บริษัทที่ติดตาม", num(L.meta["บริษัทที่ติดตาม"]), D.stocks);
  check(extra.access.some((a) => a === `รายงานวิเคราะห์ ${D.stocks.toLocaleString("en-US")} บริษัท`), `/login จำนวนบริษัทในรายการสิทธิ์ไม่ตรง DB ${D.stocks}`);
  check(extra.access.some((a) => a === `Industry Insights ${D.hints.toLocaleString("en-US")} เรื่อง`), `/login จำนวน insight ไม่ตรง DB ${D.hints}`);
  check(extra.links.length === 0, `/login มีลิงก์ในเนื้อหาไปหน้าที่ต้อง login: ${extra.links.join(", ")}`);
  await gctx.close();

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
