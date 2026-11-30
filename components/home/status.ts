import type { Status } from "@/lib/track-record";

/**
 * ชื่อและความหมายของสถานะ/มุมมองบนหน้าแรก + หน้า /methodology — ที่เดียว ใช้ซ้ำทุกจุด
 *
 * สถานะสมมติฐาน: ความหมายตาม .claude/agents/stock-reviewer.md (ตัวที่ reviewer ใช้ตัดสินจริง)
 *   confirmed = มีหลักฐานใหม่ที่ทำให้ข้อความเป็นจริงชัดขึ้น · weakened = มีหลักฐานสวนทางแต่ยังไม่ถึงขั้นล้ม
 *   broken = หลักฐานหักล้างชัดเจน ใช้ไม่ได้แล้ว · too-early = ยังไม่ถึงเวลาพิสูจน์ / ไม่มีข้อมูลใหม่
 * มุมมอง: `verdict` ของ .claude/agents/stock-analyst.md = "มุมมองรวมจากหลักฐานทั้งหมด" ณ วันที่ออกรายงาน
 *   (reviewer แก้ verdict เองไม่ได้ — docs/review.md)
 */
export const STATUS_META: Record<
  Status,
  { key: "confirmed" | "weakened" | "invalidated" | "pending"; th: string; en: string; desc: string }
> = {
  confirmed: { key: "confirmed", th: "ยืนยันแล้ว", en: "Confirmed", desc: "มีหลักฐานใหม่ที่ทำให้ข้อความนี้เป็นจริงชัดขึ้น" },
  weakened: { key: "weakened", th: "อ่อนลง", en: "Weakened", desc: "มีหลักฐานสวนทาง แต่ยังไม่ถึงขั้นล้ม" },
  broken: { key: "invalidated", th: "ถูกหักล้าง", en: "Invalidated", desc: "หลักฐานหักล้างชัดเจน ข้อความนี้ใช้ไม่ได้แล้ว" },
  "too-early": { key: "pending", th: "รอผล", en: "Pending", desc: "ยังไม่ถึงเวลาพิสูจน์ หรือยังไม่มีข้อมูลใหม่มาตัดสิน" },
};

export const VERDICT_META: Record<string, { label: string; th: string; tone: "up" | "down" | "flat"; desc: string }> = {
  bullish: {
    label: "Bullish",
    th: "มุมมองบวก",
    tone: "up",
    desc: "ชั่งหลักฐานทั้งหมดแล้ว ด้านบวกของบริษัทมีน้ำหนักมากกว่า",
  },
  neutral: {
    label: "Neutral",
    th: "มุมมองกลาง",
    tone: "flat",
    desc: "หลักฐานด้านบวกและด้านลบยังถ่วงกันอยู่ ไม่มีด้านไหนชัดกว่า",
  },
  bearish: {
    label: "Bearish",
    th: "มุมมองลบ",
    tone: "down",
    desc: "ชั่งหลักฐานทั้งหมดแล้ว ด้านลบของบริษัทมีน้ำหนักมากกว่า",
  },
};

/** ประโยคกำกับมุมมองทุกจุดที่แสดง — มุมมองของรายงาน ≠ คำแนะนำการลงทุน */
export const VERDICT_CAVEAT = "มุมมองของรายงาน ณ วันที่ออก ไม่ใช่คำแนะนำให้ซื้อหรือขาย และไม่ใช่การคาดราคา";
