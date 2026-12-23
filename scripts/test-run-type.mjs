/**
 * ทดสอบชนิดรอบใน bundle (scripts/run-type.mjs + assemble-bundle.mjs) — ไม่เขียน DB ไม่เรียกเครือข่าย
 * บั๊กที่ปิด (inbox 2026-12-23 ข้อ 4): full run ที่ผูก review ถูกบันทึก run_type=update → ตัวนับ full run ผิด
 * Usage: node scripts/test-run-type.mjs   (exit 1 ถ้ามีเคสไม่ตรง)
 */
import { mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { bundleRunMeta } from "./run-type.mjs";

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

console.log(bad ? `\n✖ ${bad} เคสไม่ผ่าน` : "\n✔ ผ่านทุกเคส");
process.exit(bad ? 1 : 0);
