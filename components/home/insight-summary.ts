/**
 * ข้อความย่อของ insight บนหน้าแรก (inbox 2026-11-30-home-review-r3 ข้อ 1)
 * ย่อที่ชั้นแสดงผลเท่านั้น — ตัดจาก dek ของรายงานตรงตัว ไม่เรียบเรียง/ไม่เติมเนื้อหาใหม่ · ข้อมูลใน DB ไม่ถูกแก้
 * dek ส่วนใหญ่เขียนเป็น "ประเด็นหลัก — รายละเอียด/ผลต่อเนื่อง" → เอาเฉพาะประเด็นหลัก (ก่อนขีดยาว)
 * ถ้ายังยาวเกิน ตัดที่ช่องว่าง (ขอบวลีภาษาไทย) ก่อนถึงเพดาน ไม่ตัดกลางวงเล็บ แล้วปิดด้วย "…"
 * ฉบับเต็มอยู่หน้า /insights/[slug] เสมอ
 */
export const SUMMARY_MAX = 130;

export function insightSummary(dek: string | null, max = SUMMARY_MAX): string | null {
  const full = (dek ?? "").replace(/\s+/g, " ").trim();
  if (!full) return null;
  const core = full.split(/\s[—–]\s/)[0].trim();
  if (core.length <= max) return core;

  let cut = core.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  if (sp > max * 0.5) cut = cut.slice(0, sp);
  // วงเล็บเปิดค้าง = ตัดกลางวงเล็บ → ถอยไปก่อนวงเล็บ
  const open = cut.lastIndexOf("(");
  if (open > cut.lastIndexOf(")")) cut = cut.slice(0, open);
  cut = cut.replace(/[\s,;:·/]+$/, "");
  return `${cut}…`;
}
