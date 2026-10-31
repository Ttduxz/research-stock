/**
 * ทดสอบด่าน check-compliance (precheck + coverage) และ check-sanity (รูป checks_passed) — ไม่แตะ DB ไม่เรียก model
 * Usage: node scripts/test-gates.mjs · exit 1 ถ้ามีเคสไม่ตรง
 * เคสมาจากรอบ full run 30-31 ต.ค.: LLY (compliance อ่านไม่ครบก็ pass / theories.json พังแต่ได้ pass) · INTC SNDK MSFT (sanity.json ผิดรูป)
 */
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const TMP_ROOT = join(SCRIPTS, "..", "pipeline", "output", "_test-tmp");
mkdirSync(TMP_ROOT, { recursive: true });

let bad = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : ` ${extra}`}`);
  if (!cond) bad++;
};
const run = (script, ...args) => {
  const r = spawnSync(process.execPath, [join(SCRIPTS, script), ...args], { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const put = (dir, f, v) => writeFileSync(join(dir, f), typeof v === "string" ? v : JSON.stringify(v));

const item = (i) => ({ url: `https://example.com/${i}`, published_at: "2026-10-20", category: "news", importance: 3, content_md: "x" });
const research = (n) => ({
  stock: { ticker: "TEST" },
  price_at_run: 100,
  coverage: { status: "complete", resolve_round: 1 },
  research_items: Array.from({ length: n }, (_, i) => item(i)),
});
const analysis = { content_md: "วิเคราะห์เพื่อการศึกษา" };
const theories = { entry_plan: { invalidation_md: "เพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน" } };
const verdictPass = { verdict: "pass", findings: [] };

const mk = () => mkdtempSync(join(TMP_ROOT, "t-"));
const dirs = [];
const fresh = (n = 12) => {
  const d = mk();
  dirs.push(d);
  put(d, "research.json", research(n));
  put(d, "analysis.json", analysis);
  put(d, "theories.json", theories);
  return d;
};

try {
  // ---- ข้อ 1: compliance ต้องมีหลักฐานว่าอ่าน research ครบ ----
  let d = fresh(12);
  put(d, "compliance.json", { ...verdictPass, coverage: { research_items_total: 12, research_items_checked: 12 } });
  ok("compliance: coverage ครบ 12/12 → ผ่าน", run("check-compliance.mjs", d).code === 0);

  d = fresh(12);
  put(d, "compliance.json", { ...verdictPass, coverage: { research_items_total: 12, research_items_checked: 7 } });
  let r = run("check-compliance.mjs", d);
  ok("compliance (LLY): อ่าน 7 จาก 12 แต่รายงาน pass → ไม่ผ่าน", r.code === 1 && /ตรวจ research ครบ/.test(r.out), r.out);

  d = fresh(12);
  put(d, "compliance.json", verdictPass);
  r = run("check-compliance.mjs", d);
  ok("compliance: pass โดยไม่มี coverage → ไม่ผ่าน", r.code === 1, r.out);

  d = fresh(12);
  put(d, "compliance.json", { ...verdictPass, coverage: { research_items_total: 5, research_items_checked: 5 } });
  ok("compliance: agent นับ total ผิด (5 ≠ 12 จริง) → ไม่ผ่าน", run("check-compliance.mjs", d).code === 1);

  // ---- ข้อ 2: ไฟล์ JSON พังต้องไม่ผ่าน ไม่ว่า agent จะให้ pass ----
  d = fresh(12);
  put(d, "theories.json", '{"entry_plan": {"invalidation_md": "เพื่อการศึกษา ไม่ใช่คำแนะนำ"'); // ตัดกลางไฟล์
  put(d, "compliance.json", { ...verdictPass, coverage: { research_items_total: 12, research_items_checked: 12 } });
  r = run("check-compliance.mjs", d);
  ok("compliance (LLY): theories.json parse ไม่ได้แต่ agent ให้ pass → ไม่ผ่าน + บอกว่าไฟล์ไหน", r.code === 1 && /theories\.json parse ไม่ได้/.test(r.out), r.out);
  r = run("check-compliance.mjs", d, "--precheck");
  ok("precheck: ไฟล์พัง → exit 1 ก่อน spawn agent", r.code === 1 && /theories\.json/.test(r.out), r.out);
  d = fresh(12);
  ok("precheck: ไฟล์ปกติ → exit 0 (ไม่ต้องมี compliance.json)", run("check-compliance.mjs", d, "--precheck").code === 0);

  // ---- ข้อ 4: sanity checks_passed รูปแบบที่ agent เขียนจริงต้องไม่ถูกตีว่าผิดรูป ----
  const sanity = (checks_passed, flags = []) => ({ verdict: "FLAGS", flags, checks_passed });
  const names = ["staleness", "contradiction", "aggregation", "magnitude", "completeness", "duplication", "sourcing"];
  d = fresh(12);
  put(d, "sanity.json", sanity(names));
  ok("sanity: checks_passed ชื่อตรงตัว → ผ่าน", run("check-sanity.mjs", d).code === 0);

  d = fresh(12);
  put(d, "sanity.json", sanity([
    "staleness (ส่วนงบ: FQ1'27 ประกาศ 29 ต.ค. เป็นไตรมาสล่าสุด ณ 31 ต.ค.)", // รูปจริงของ SNDK: ชื่อข้อตรวจตามด้วยคำอธิบาย
    "Contradiction: ok",
    { check: "aggregation", note: "segments รวมตรง" },
    "MAGNITUDE",
    "completeness — ครบ",
    "duplication",
    "sourcing",
  ]));
  r = run("check-sanity.mjs", d);
  ok("sanity (SNDK/MSFT): ชื่อข้อตรวจมีคำอธิบายต่อท้าย/ตัวพิมพ์ใหญ่/เป็น object → ผ่าน", r.code === 0, r.out);

  d = fresh(12);
  put(d, "sanity.json", sanity(names.filter((n) => n !== "magnitude")));
  r = run("check-sanity.mjs", d);
  ok("sanity (INTC): ขาดข้อ magnitude จริง → ยังไม่ผ่าน (ไม่อ่อนลง)", r.code === 1 && /magnitude/.test(r.out), r.out);

  d = fresh(12);
  put(d, "sanity.json", sanity([...names.filter((n) => n !== "magnitude"), "magnitude_not_checked_yet"]));
  ok("sanity: ชื่อที่ขึ้นต้นเหมือนแต่ไม่ใช่ข้อตรวจ (magnitude_…) ไม่นับ → ไม่ผ่าน", run("check-sanity.mjs", d).code === 1);
} finally {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  rmSync(TMP_ROOT, { recursive: true, force: true });
}

console.log(bad ? `\n${bad} เคสไม่ผ่าน` : "\nผ่านทุกเคส");
process.exit(bad ? 1 : 0);
