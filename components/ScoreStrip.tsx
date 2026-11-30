/** จำนวนข้อสมมุติแยกตามผลตรวจล่าสุด (ข้อละครั้ง) — ใช้ร่วมหน้าแรก/หน้าหุ้น */
export interface Tally4 {
  confirmed: number;
  weakened: number;
  broken: number;
  early: number;
}

export const emptyTally = (): Tally4 => ({ confirmed: 0, weakened: 0, broken: 0, early: 0 });

/** status ใน DB → ช่องของ Tally4 */
export const TALLY_KEY: Record<string, keyof Tally4> = {
  confirmed: "confirmed",
  weakened: "weakened",
  broken: "broken",
  "too-early": "early",
};

/** นับผลตรวจจากแถวที่มี status (ผลล่าสุดของแต่ละข้อแล้ว เช่น listTrackRecordSlim) */
export function countTally(rows: { status: string }[]): Tally4 {
  const t = emptyTally();
  for (const r of rows) {
    const k = TALLY_KEY[r.status];
    if (k) t[k]++;
  }
  return t;
}

/**
 * แถบผลตรวจ (design v2 "ใบคะแนน"): หนึ่งขีดคือหนึ่งข้อสมมุติ เรียง ยืนยัน → อ่อนลง → พัง → ยังบอกไม่ได้
 * สีมาจาก CSS (.st-strip i.ok/.warn/.bad/.wait ใน theme-v2.css) — ตัวคอมโพเนนต์ไม่มี state ใช้ได้ทั้ง server/client
 */
export default function ScoreStrip({ t, size = "sm" }: { t: Tally4; size?: "sm" | "lg" }) {
  const parts: [number, string][] = [
    [t.confirmed, "ok"],
    [t.weakened, "warn"],
    [t.broken, "bad"],
    [t.early, "wait"],
  ];
  return (
    <span className={`st-strip${size === "lg" ? " lg" : ""}`} aria-hidden="true">
      {parts.map(([n, cls]) => Array.from({ length: n }, (_, i) => <i key={cls + i} className={cls} />))}
    </span>
  );
}
