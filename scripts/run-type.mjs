/**
 * นิยามชนิดรอบ (run_type) ที่ assemble-bundle ใส่ลง bundle.json — ที่เดียว
 *
 * บั๊กเดิม (inbox 2026-12-23 ข้อ 4): `--review=<id>` ผูกรอบกับ review แล้วตั้ง run_type "update" ให้เองเสมอ
 * ทั้งที่ /research-stock รัน pipeline เต็ม (researcher + sanity + analyst + theorist) → ตัวนับ
 * "N สัปดาห์ตั้งแต่ full run" ใน price-delta / prev-context ไม่นับรอบเหล่านี้ (MRVL #211 NVDA #216 QBTS #217)
 *
 * กติกาใหม่: การผูก review (review_id) กับชนิดรอบเป็นคนละเรื่อง
 *   - ค่าเริ่มต้น = "full" ไม่ว่าจะผูก review หรือไม่
 *   - "update" ต้องระบุเอง (--run-type=update) และต้องผูก review (update = รอบที่ reviewer ยกธง)
 */
export const RUN_TYPES = ["full", "update"];

/**
 * นิยาม "นับเป็น full run" สำหรับตัวนับ "N สัปดาห์ตั้งแต่ full run" (price-delta / prev-context) — ที่เดียว
 * เงื่อนไข SQL บนแถว research_runs: run_type full (หรือว่าง = แถวก่อนมีคอลัมน์)
 * หรือ update ที่มีทั้ง analyses และ theories ของรอบตัวเอง (แถวเก่าจากบั๊ก --review ที่รัน pipeline เต็มจริง)
 * @param {string} t ชื่อตารางหรือ alias ของ research_runs ใน query
 */
export const countsAsFullRunSql = (t = "research_runs") =>
  `(COALESCE(${t}.run_type, 'full') = 'full' OR (${t}.run_type = 'update'
    AND EXISTS (SELECT 1 FROM analyses fa WHERE fa.run_id = ${t}.id)
    AND EXISTS (SELECT 1 FROM theories ft WHERE ft.run_id = ${t}.id)))`;

export function bundleRunMeta({ reviewId = null, runType = null } = {}) {
  const type = runType ?? "full";
  if (!RUN_TYPES.includes(type)) {
    throw new Error(`run_type ต้องเป็น ${RUN_TYPES.join(" | ")} (ได้ "${type}")`);
  }
  if (reviewId != null && !(Number.isInteger(reviewId) && reviewId > 0)) {
    throw new Error(`review_id ต้องเป็นจำนวนเต็มบวก (ได้ "${reviewId}")`);
  }
  if (type === "update" && reviewId == null) {
    throw new Error(`run_type "update" ต้องผูก review (--review=<id>|latest)`);
  }
  return { run_type: type, ...(reviewId != null ? { review_id: reviewId } : {}) };
}
