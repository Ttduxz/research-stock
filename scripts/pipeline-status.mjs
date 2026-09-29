/**
 * งานค้างของ /research-stock — หาว่า run ไหนหยุดกลางทางและต้องทำต่อจากขั้นไหน
 *
 * Usage: node scripts/pipeline-status.mjs [TICKER] [--days=14] [--json]
 *   ไม่ใส่ ticker = ทุกตัวที่ค้าง (ใช้ตอนเปิด session ใหม่หลังโควตาหมด)
 *   ใส่ ticker   = พิมพ์ DIR + ขั้นถัดไปของตัวนั้น (ใช้กับ /research-stock <TICKER> --resume)
 *   exit 0 = มีงานค้าง · exit 4 = ไม่มีงานค้าง (รันปกติได้)
 *
 * ทำไมต้องมี: session ถูกตัดเพราะ usage limit ได้ทุกขั้น ไม่ใช่แค่ตอน research — ถ้า --resume
 * ทำต่อได้แค่ research ที่ partial, run ที่ค้างหลัง analyst จะถูกเริ่มใหม่ทั้งหมด (เสียโควตาค้นเว็บ
 * + token ของ researcher ซึ่งเป็นขั้นที่แพงที่สุด) ขั้นถัดไปอนุมานจากไฟล์ที่มีใน DIR ล้วนๆ
 *
 * "ingest แล้ว" = DB มี research_runs ของ ticker นี้ที่สร้างหลัง research.json ถูกเขียนครั้งล่าสุด
 * (ใช้ mtime ไม่ใช่วันที่ในชื่อ DIR — run ข้ามเที่ยงคืนได้ DIR วันหนึ่ง run_date อีกวัน)
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { openDb } from "./db-client.mjs";

const argv = process.argv.slice(2);
const json = argv.includes("--json");
const days = Number(argv.find((a) => a.startsWith("--days="))?.slice(7) ?? 14);
const onlyTicker = argv.find((a) => !a.startsWith("--"))?.toUpperCase();

const BASE = "pipeline/output";
const DIR_RE = /^([A-Z0-9.^-]+?)-(\d{4}-\d{2}-\d{2})$/;
const cutoff = Date.now() - days * 86400_000;

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

// DIR ล่าสุดต่อ ticker (ไม่นับ -review-)
const latest = new Map();
for (const d of readdirSync(BASE)) {
  const m = d.match(DIR_RE);
  if (!m || d.includes("-review-")) continue;
  const [, ticker, date] = m;
  if (onlyTicker && ticker !== onlyTicker) continue;
  if (!existsSync(join(BASE, d, "research.json"))) continue;
  const prev = latest.get(ticker);
  if (!prev || date > prev.date) latest.set(ticker, { ticker, date, dir: join(BASE, d) });
}

const db = openDb();
const has = (dir, f) => existsSync(join(dir, f));
const mtime = (dir, f) => (has(dir, f) ? statSync(join(dir, f)).mtimeMs : 0);

const pending = [];
const duplicates = [];
for (const r of latest.values()) {
  const researchMtime = statSync(join(r.dir, "research.json")).mtimeMs;
  if (researchMtime < cutoff) continue; // research เก่าเกินไป — รันใหม่ดีกว่าทำต่อ

  const since = new Date(researchMtime).toISOString().replace("T", " ").slice(0, 19);
  const ing = await db.execute({
    sql: "SELECT id FROM research_runs WHERE ticker = ? AND created_at >= ? ORDER BY id DESC LIMIT 1",
    args: [r.ticker, since],
  });
  if (ing.rows.length) continue;

  const research = readJson(join(r.dir, "research.json"));
  const cov = research?.coverage ?? {};
  let step;
  if (!research) step = { step: "2", what: "research.json พัง — รัน researcher ใหม่" };
  else if (cov.status && cov.status !== "complete")
    step = { step: "2", what: `research ค้าง (${cov.status}) — researcher โหมดทำต่อ`, web: true, missing: cov.missing ?? [] };
  else if (!has(r.dir, "sanity.json")) step = { step: "2.5", what: "เช็ค hint → 2.6 → data-sanity" };
  else if (!has(r.dir, "analysis.json")) step = { step: "3", what: "รัน check-sanity ยืนยัน exit 0 → analyst" };
  else if (!has(r.dir, "theories.json")) step = { step: "4", what: "theorist" };
  else if (!has(r.dir, "compliance.json")) step = { step: "4.5", what: "stock-compliance" };
  else if (mtime(r.dir, "compliance.json") < Math.max(mtime(r.dir, "analysis.json"), mtime(r.dir, "theories.json")))
    step = { step: "4.5", what: "analyst/theorist แก้ตามด่านภาษาแล้ว — spawn stock-compliance ใหม่ + check-compliance" };
  else if (!has(r.dir, "bundle.json") || mtime(r.dir, "bundle.json") < mtime(r.dir, "compliance.json"))
    step = { step: "5", what: "รัน check-compliance ยืนยัน exit 0 → assemble-bundle" };
  else step = { step: "6", what: "ingest bundle.json" };

  // รอบนี้เกิดจาก reviewer ยกธงไหม — ดูรอบทบทวนวันเดียวกันหรือก่อนหน้าไม่เกิน 3 วัน
  let review = null;
  for (let back = 0; back <= 3 && !review; back++) {
    const d = new Date(`${r.date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - back);
    const rv = readJson(join(BASE, `${r.ticker}-review-${d.toISOString().slice(0, 10)}`, "review.json"));
    if (rv?.stance === "escalate") review = "latest";
  }
  const meta = readJson(join(r.dir, "run-args.json"));
  if (meta?.review) review = meta.review;

  // รอบทบทวนที่ยกธงถูกตอบด้วย run อื่นไปแล้ว = DIR นี้คือการรันซ้ำ (MA 2026-09-28 รันสองรอบใน 2 session)
  if (review) {
    const rv = await db.execute({
      sql: "SELECT id, resulting_run_id FROM reviews WHERE ticker = ? ORDER BY id DESC LIMIT 1",
      args: [r.ticker],
    });
    const last = rv.rows[0];
    if (last?.resulting_run_id) {
      duplicates.push({ ticker: r.ticker, dir: r.dir.replaceAll("\\", "/"), review_id: last.id, run_id: last.resulting_run_id });
      continue;
    }
  }

  pending.push({
    ticker: r.ticker,
    dir: r.dir.replaceAll("\\", "/"),
    ...step,
    review,
    hint_context: has(r.dir, "hint-context.md") || has(r.dir, "orchestrator-notes.md"),
  });
}

if (!json)
  for (const d of duplicates)
    console.log(`${d.ticker.padEnd(6)} ซ้ำ — review #${d.review_id} ได้ run #${d.run_id} ไปแล้ว ข้าม ${d.dir} (อย่า ingest)`);

if (json) {
  console.log(JSON.stringify({ pending, duplicates }, null, 2));
} else if (!pending.length) {
  // preflight ของ run ใหม่: ticker นี้เพิ่งมี run ไปไม่เกิน 3 วันไหม — กันรันซ้ำข้าม session (ASML/ATI/MA 2026-09-28)
  if (onlyTicker) {
    const recent = await db.execute({
      sql: "SELECT id, run_date, created_at FROM research_runs WHERE ticker = ? AND created_at >= datetime('now', '-3 days') ORDER BY id DESC LIMIT 1",
      args: [onlyTicker],
    });
    const last = recent.rows[0];
    if (last) {
      console.log(`${onlyTicker} มี run #${last.id} (${last.run_date}, บันทึก ${last.created_at} UTC) ไปแล้วไม่เกิน 3 วัน — ถาม user ก่อนรันซ้ำ`);
      process.exitCode = 5;
    }
  }
  if (process.exitCode !== 5) console.log(onlyTicker ? `ไม่มีงานค้างของ ${onlyTicker} — รัน /research-stock ${onlyTicker} ปกติได้` : "ไม่มีงานค้าง");
} else {
  for (const p of pending) {
    const flags = [p.web ? "ใช้โควตาค้นเว็บ" : "ไม่ค้นเว็บ", p.review ? `--review=${p.review}` : null, p.hint_context ? "มี hint-context" : null]
      .filter(Boolean)
      .join(" · ");
    console.log(`${p.ticker.padEnd(6)} ขั้น ${p.step.padEnd(4)} ${p.what}`);
    console.log(`       ${p.dir}  (${flags})`);
    console.log(`       → /research-stock ${p.ticker} --resume${p.review ? ` --review=${p.review}` : ""}`);
  }
}

if (process.exitCode === undefined) process.exitCode = pending.length ? 0 : 4;
