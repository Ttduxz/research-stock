/**
 * แก้ข้อความผิดของ run ที่ ingest ไปแล้ว โดยไม่สร้าง run ใหม่ (ingest.mjs เพิ่ม run เสมอ — ใช้แก้คำผิดไม่ได้)
 *
 * Usage: node scripts/correct-run.mjs <run-dir> --run=<id> [--apply]
 *   ไม่ใส่ --apply = dry run พิมพ์ว่าจะเปลี่ยนอะไร
 *
 * ขั้นตอนที่ต้องทำก่อน (เหมือนแก้ในรอบปกติ): ทีมที่เขียน (analyst/theorist) แก้ไฟล์ใน <run-dir> →
 * stock-compliance ตรวจใหม่ → สคริปต์นี้รัน check-compliance.mjs เองและปฏิเสธถ้าไม่ exit 0
 *
 * แก้ได้เฉพาะ "ถ้อยคำ" — ปฏิเสธถ้าคำตัดสินหรือตัวเลขเปลี่ยน:
 *   - analyses: content_md, key_points (verdict / fundamentals_score / momentum_score / risk_level ต้องเท่าเดิม)
 *   - research_runs: summary_md (entry_plan ต้องเท่าเดิม)
 *   - theories: thesis_md เท่านั้น จับคู่ด้วย title — assumptions/catalysts/risks ห้ามเปลี่ยน เพราะรอบทบทวน
 *     อ้าง claim ด้วยข้อความเดิมตรงตัวอักษร (ingest-review.mjs) แก้แล้วผลตรวจเก่าจะหลุดจากข้อความที่มันตัดสิน
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { openDb } from "./db-client.mjs";

const argv = process.argv.slice(2);
const dir = argv.find((a) => !a.startsWith("--"));
const runId = Number(argv.find((a) => a.startsWith("--run="))?.slice(6));
const apply = argv.includes("--apply");
if (!dir || !runId) {
  console.error("Usage: node scripts/correct-run.mjs <run-dir> --run=<id> [--apply]");
  process.exit(1);
}

const die = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};
const read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const j = (v) => (v == null ? null : JSON.stringify(v));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const parse = (s) => (s == null ? null : JSON.parse(s));

const gate = spawnSync(process.execPath, ["scripts/check-compliance.mjs", dir], { encoding: "utf8" });
if (gate.status !== 0) die(`check-compliance ไม่ผ่าน (exit ${gate.status}) — แก้ให้ผ่านด่านก่อน\n${gate.stdout}${gate.stderr}`);

const analysis = read("analysis.json");
const theoriesFile = read("theories.json");
const ticker = String(read("research.json").stock?.ticker ?? "").toUpperCase();

const db = openDb();
const run = (await db.execute({ sql: "SELECT * FROM research_runs WHERE id = ?", args: [runId] })).rows[0];
if (!run) die(`ไม่พบ run #${runId}`);
if (run.ticker !== ticker) die(`run #${runId} เป็นของ ${run.ticker} แต่ไฟล์เป็นของ ${ticker}`);

const changes = [];
const a = (await db.execute({ sql: "SELECT * FROM analyses WHERE run_id = ?", args: [runId] })).rows[0];
if (!a) die(`run #${runId} ไม่มี analysis`);
for (const k of ["verdict", "fundamentals_score", "momentum_score", "risk_level"])
  if (String(a[k] ?? "") !== String(analysis[k] ?? "")) die(`analysis.${k} เปลี่ยน (${a[k]} → ${analysis[k]}) — คำตัดสินเปลี่ยนต้องเป็นรอบใหม่ ไม่ใช่การแก้คำ`);
if (a.content_md !== (analysis.content_md ?? "") || !same(parse(a.key_points), analysis.key_points))
  changes.push({ label: "analysis (content_md/key_points)", sql: "UPDATE analyses SET content_md = ?, key_points = ? WHERE id = ?", args: [analysis.content_md ?? "", j(analysis.key_points), a.id] });

if (!same(parse(run.entry_plan_json), theoriesFile.entry_plan)) die("entry_plan เปลี่ยน — โซนไม้/สัดส่วนเปลี่ยนต้องเป็นรอบใหม่");
if ((run.summary_md ?? null) !== (theoriesFile.summary_md ?? null))
  changes.push({ label: "run summary_md", sql: "UPDATE research_runs SET summary_md = ? WHERE id = ?", args: [theoriesFile.summary_md ?? null, runId] });

const dbTheories = (await db.execute({ sql: "SELECT * FROM theories WHERE run_id = ?", args: [runId] })).rows;
for (const t of theoriesFile.theories ?? []) {
  const row = dbTheories.find((r) => r.title === t.title);
  if (!row) die(`ไม่พบทฤษฎี "${t.title}" ใน run #${runId} (ห้ามเปลี่ยนชื่อทฤษฎีตอนแก้คำ)`);
  for (const k of ["assumptions", "catalysts", "risks", "scenarios"])
    if (!same(parse(row[k]), t[k])) die(`ทฤษฎี "${t.title}" ${k} เปลี่ยน — แก้ได้แค่ thesis_md (${k} ผูกกับผลทบทวน/เป้าราคา)`);
  if (String(row.confidence ?? "") !== String(t.confidence ?? "")) die(`ทฤษฎี "${t.title}" confidence เปลี่ยน`);
  if (row.thesis_md !== (t.thesis_md ?? ""))
    changes.push({ label: `theory "${t.title}" thesis_md`, sql: "UPDATE theories SET thesis_md = ? WHERE id = ?", args: [t.thesis_md ?? "", row.id] });
}

if (!changes.length) {
  console.log(`ไม่มีอะไรต่างจาก DB ของ run #${runId}`);
} else if (!apply) {
  console.log(`dry run — จะแก้ ${changes.length} จุดของ ${ticker} run #${runId}:`);
  for (const c of changes) console.log(`  - ${c.label}`);
  console.log("ใส่ --apply เพื่อเขียนจริง");
} else {
  await db.batch(changes.map(({ sql, args }) => ({ sql, args })), "write");
  console.log(`✔ corrected ${ticker} run #${runId}: ${changes.map((c) => c.label).join(", ")}`);
}
