/**
 * ทดสอบชนิดรอบใน bundle (scripts/run-type.mjs + assemble-bundle.mjs) + กฎ "นับเป็น full run" (prev-context)
 * ไม่แตะ DB จริง (ใช้ไฟล์ DB ชั่วคราว) ไม่เรียกเครือข่าย
 * บั๊กที่ปิด (inbox 2026-12-23 ข้อ 4): full run ที่ผูก review ถูกบันทึก run_type=update → ตัวนับ full run ผิด
 * Usage: node scripts/test-run-type.mjs   (exit 1 ถ้ามีเคสไม่ตรง)
 */
import { mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createClient } from "@libsql/client";
import { bundleRunMeta, countsAsFullRunSql } from "./run-type.mjs";
import { applySchema } from "./schema.mjs";

let bad = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : ` ${extra}`}`);
  if (!cond) bad++;
};
const throws = (fn) => {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- กฎ "นับเป็น full run" (ตัวนับสัปดาห์) บน DB ชั่วคราว ----
// โหมดลูก: สร้าง DB + ข้อมูลจำลอง แล้วพิมพ์ผล query ออกมา — โปรเซสแม่ไม่เปิดไฟล์ DB จึงลบโฟลเดอร์ได้บน Windows
async function seedAndQuery(url) {
  const db = createClient({ url });
  await applySchema(db);
  const addRun = async (ticker, date, type, { analysis = true, theories = true } = {}) => {
    await db.execute({ sql: "INSERT OR IGNORE INTO stocks (ticker, name) VALUES (?, ?)", args: [ticker, ticker] });
    const r = await db.execute({ sql: "INSERT INTO research_runs (ticker, run_date, run_type) VALUES (?, ?, ?)", args: [ticker, date, type] });
    const id = Number(r.lastInsertRowid);
    if (analysis) await db.execute({ sql: "INSERT INTO analyses (run_id, ticker, verdict, content_md) VALUES (?, ?, 'neutral', 't')", args: [id, ticker] });
    if (theories) await db.execute({ sql: "INSERT INTO theories (run_id, ticker, title, thesis_md) VALUES (?, ?, 't', 't')", args: [id, ticker] });
    return id;
  };
  await addRun("TFULL", "2026-01-05", "full");
  await addRun("TUPD", "2026-01-05", "full");
  const updFull = await addRun("TUPD", "2026-03-02", "update");
  const onlyFull = await addRun("TPART", "2026-01-05", "full");
  await addRun("TPART", "2026-03-02", "update", { theories: false });
  await addRun("TPART", "2026-03-09", "update", { analysis: false });
  await addRun("TPART", "2026-03-16", "review");
  await addRun("TNONE", "2026-03-02", "update", { analysis: false, theories: false });
  await db.execute("INSERT OR IGNORE INTO stocks (ticker, name) VALUES ('TEMPTY', 'TEMPTY')");

  const rows = (await db.execute(
    `SELECT ticker, MAX(run_date) AS d FROM research_runs WHERE ${countsAsFullRunSql()} GROUP BY ticker`
  )).rows;
  db.close();
  return { updFull, onlyFull, rows: rows.map((r) => [r.ticker, r.d]) };
}
const seedArg = process.argv.find((a) => a.startsWith("--seed="));
if (seedArg) {
  console.log(JSON.stringify(await seedAndQuery(seedArg.slice(7))));
  process.exit(0);
}

// ---- ฟังก์ชันล้วน ----
ok("ไม่ผูก review → full", eq(bundleRunMeta(), { run_type: "full" }));
ok("ผูก review (เคสจริง MRVL #211 / NVDA #216 / QBTS #217) → ยัง full + review_id", eq(bundleRunMeta({ reviewId: 216 }), { run_type: "full", review_id: 216 }));
ok("ระบุ update + review → update", eq(bundleRunMeta({ reviewId: 12, runType: "update" }), { run_type: "update", review_id: 12 }));
ok("ระบุ full ตรงๆ + review → full", eq(bundleRunMeta({ reviewId: 12, runType: "full" }), { run_type: "full", review_id: 12 }));
ok("update ไม่ผูก review → ปฏิเสธ", throws(() => bundleRunMeta({ runType: "update" })));
ok("ชนิดแปลก 'review' → ปฏิเสธ (review ไม่ใช่ research run)", throws(() => bundleRunMeta({ runType: "review", reviewId: 3 })));
ok("review_id ไม่ใช่จำนวนเต็มบวก → ปฏิเสธ", throws(() => bundleRunMeta({ reviewId: 0 })) && throws(() => bundleRunMeta({ reviewId: 1.5 })));

// ---- end-to-end ผ่าน CLI (โฟลเดอร์ชั่วคราวในโปรเจค ลบทิ้งท้าย · --review เป็นเลข จึงไม่แตะ DB) ----
const dir = join("pipeline", "output", `_test-run-type-${process.pid}`);
mkdirSync(dir, { recursive: true });
try {
  writeFileSync(join(dir, "research.json"), JSON.stringify({ stock: { ticker: "TEST" }, coverage: { status: "complete" }, research_items: [] }));
  writeFileSync(join(dir, "analysis.json"), JSON.stringify({ verdict: "neutral" }));
  writeFileSync(join(dir, "theories.json"), JSON.stringify({ theories: [] }));
  const cli = (...extra) => {
    const r = spawnSync(process.execPath, ["scripts/assemble-bundle.mjs", dir, "2026-12-23", ...extra], { encoding: "utf8" });
    const run = r.status === 0 ? JSON.parse(readFileSync(join(dir, "bundle.json"), "utf8")).run : null;
    return { status: r.status, run };
  };
  let r = cli();
  ok("CLI ไม่มี --review → run_type full ไม่มี review_id", r.status === 0 && r.run.run_type === "full" && r.run.review_id === undefined, JSON.stringify(r));
  r = cli("--review=217");
  ok("CLI --review=217 → run_type full + review_id 217 (บั๊กเดิมได้ update)", r.status === 0 && r.run.run_type === "full" && r.run.review_id === 217, JSON.stringify(r));
  r = cli("--review=217", "--run-type=update");
  ok("CLI --review=217 --run-type=update → update", r.status === 0 && r.run.run_type === "update" && r.run.review_id === 217, JSON.stringify(r));
  r = cli("--run-type=update");
  ok("CLI --run-type=update ไม่มี --review → exit ≠ 0", r.status !== 0, JSON.stringify(r));
  r = cli("--review=217", "--run-type=partial");
  ok("CLI --run-type แปลก → exit ≠ 0", r.status !== 0, JSON.stringify(r));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const dbDir = join("pipeline", "output", `_test-full-count-${process.pid}`);
mkdirSync(dbDir, { recursive: true });
const url = `file:${dbDir.replaceAll("\\", "/")}/t.db`;
try {
  const s = spawnSync(process.execPath, ["scripts/test-run-type.mjs", `--seed=${url}`], { encoding: "utf8" });
  if (s.status !== 0) throw new Error(s.stderr);
  const { updFull, onlyFull, rows } = JSON.parse(s.stdout);
  const last = new Map(rows);
  ok("run full → นับ", last.get("TFULL") === "2026-01-05", String(last.get("TFULL")));
  ok("update มี analysis+theories → นับ", last.get("TUPD") === "2026-03-02", String(last.get("TUPD")));
  ok("update ขาด theories / ขาด analysis / review → ไม่นับ", last.get("TPART") === "2026-01-05", String(last.get("TPART")));
  ok("มีแต่ update เปล่า → ไม่มี full run", !last.has("TNONE"));
  ok("ไม่เคยมี run → ไม่มี full run", !last.has("TEMPTY"));

  // prev-context.mjs ตัวจริง ชี้ DB ชั่วคราว
  const ctx = (ticker) => {
    const r = spawnSync(process.execPath, ["scripts/prev-context.mjs", ticker], {
      encoding: "utf8",
      env: { ...process.env, TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: "" },
    });
    try {
      return JSON.parse(r.stdout);
    } catch {
      return { error: r.stderr || r.stdout, status: r.status };
    }
  };
  let c = ctx("TUPD");
  ok("prev-context: update เต็มเป็น last_full_run", c.last_full_run?.id === updFull, JSON.stringify(c).slice(0, 300));
  c = ctx("TPART");
  ok("prev-context: update ไม่ครบ → ยังใช้ full เดิม", c.last_full_run?.id === onlyFull, JSON.stringify(c).slice(0, 300));
  c = ctx("TNONE");
  ok("prev-context: ไม่มี full run → null", c.last_full_run === null && c.weeks_since_full_run === null, JSON.stringify(c).slice(0, 300));
} finally {
  rmSync(dbDir, { recursive: true, force: true });
}

console.log(bad ? `\n✖ ${bad} เคสไม่ผ่าน` : "\n✔ ผ่านทุกเคส");
process.exit(bad ? 1 : 0);
