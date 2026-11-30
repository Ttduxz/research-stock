/**
 * ป้ายและค่าที่คำนวณจากคอลัมน์ของ hints — ใช้ร่วมกันระหว่าง /insights (รายการ) และ /insights/[slug] (รายงาน)
 * ไม่มีตัวเลขสมมุติ: ทุกค่าอ่านจากแถวใน DB ตรงตัว (docs/design-brief.md PAGE 6)
 */

/** ทิศทางผลกระทบ (hints.direction) — ภาษาเดียวกับการ์ด insight บนหน้าแรก */
export const INSIGHT_DIRECTION: Record<string, { label: string; tone: "up" | "down" | "mixed"; desc: string }> = {
  positive: { label: "โอกาส", tone: "up", desc: "ประเด็นที่อาจเป็นผลดีต่อบริษัทที่เกี่ยวข้อง" },
  negative: { label: "ความเสี่ยง", tone: "down", desc: "ประเด็นที่อาจเป็นผลเสียต่อบริษัทที่เกี่ยวข้อง" },
  mixed: { label: "ผลกระทบผสม", tone: "mixed", desc: "บางบริษัทได้ประโยชน์ บางบริษัทเสียประโยชน์" },
};

/** ขนาดผลกระทบ (hints.magnitude) */
export const INSIGHT_MAGNITUDE: Record<string, string> = { high: "สูง", mid: "ปานกลาง", low: "จำกัด" };

/** สถานะหลังรอบทบทวน (hints.status) — ความหมายตาม .claude/agents/hint-reviewer.md */
export const INSIGHT_STATUS: Record<string, { label: string; desc: string }> = {
  active: { label: "ยังมีผลอยู่", desc: "ประเด็นยังส่งผลต่อบริษัทที่เกี่ยวข้อง และยังต้องติดตามต่อ" },
  "played-out": { label: "เกิดขึ้นครบแล้ว", desc: "เหตุการณ์เกิดขึ้นครบและผลกระทบส่งผ่านไปแล้ว ไม่ต้องคาดการณ์ต่อ" },
  invalidated: { label: "ถูกหักล้างแล้ว", desc: "ข้อเท็จจริงใหม่หักล้างสมมติฐานหลักของรายงาน" },
};
export const STATUS_ORDER = ["active", "played-out", "invalidated"];

/** ticker ใน discovered_from ("NVDA,MSFT") → ["NVDA","MSFT"] */
export const tickersOf = (discoveredFrom: string | null | undefined) =>
  [
    ...new Set(
      (discoveredFrom ?? "")
        .split(",")
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean)
    ),
  ];

/** วันที่อัปเดตล่าสุด = รอบทบทวนล่าสุด ถ้าใหม่กว่าวันที่รายงาน — ป้ายบอกชนิดเสมอ (รายงาน ≠ ทบทวน) */
export function updatedOf(h: { run_date: string; last_checked_on: string | null }): {
  date: string;
  kind: "report" | "review";
} {
  const r = h.run_date.slice(0, 10);
  const c = h.last_checked_on?.slice(0, 10);
  return c && c > r ? { date: c, kind: "review" } : { date: r, kind: "report" };
}

/** "2026-11" ของวันที่รายงาน — ใช้กรองตามเดือน */
export const monthOf = (d: string) => d.slice(0, 7);
export const fmtMonth = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("th-TH", { timeZone: "UTC", month: "long", year: "numeric" });
