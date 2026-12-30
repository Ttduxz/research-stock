/**
 * ฉากหลังลายเส้นของ hero (inbox 2026-12-30-home-hero-trustflow) — ข้อมูลจริง ไม่ใช่ภาพประดับ
 *   1 แท่ง = 1 บริษัท (เรียงตามชื่อย่อ) · 1 ขีด = สมมติฐานหลัก 1 ข้อ (ผลตัดสินล่าสุด ชุดเดียวกับ ResearchPerformance)
 *   ขีดเขียวจากฐาน = ยืนยันแล้ว · ขีดเทาด้านบน = อ่อนลง / ถูกหักล้าง / รอผล
 * ขีดวาดด้วย stroke-dasharray บน path เดียวต่อสี (dash เริ่มใหม่ทุก subpath) → HTML ไม่บวมตามจำนวนข้อ
 */
export interface SkylineBar {
  ticker: string;
  confirmed: number;
  total: number;
}

const STEP = 12; // ระยะระหว่างแท่ง
const WIDTH = 8; // ความกว้างแท่ง
const FLOOR = 4; // ความสูงต่อ 1 ข้อ
const TICK = 1.4; // ความหนาของขีด

export default function HeroSkyline({ bars }: { bars: SkylineBar[] }) {
  const w = bars.length * STEP - (STEP - WIDTH);
  const h = Math.max(...bars.map((b) => b.total)) * FLOOR;
  const line = (from: (b: SkylineBar) => number, to: (b: SkylineBar) => number) =>
    bars
      .map((b, i) => ({ x: i * STEP + WIDTH / 2, a: from(b), z: to(b) }))
      .filter((s) => s.z > s.a)
      .map((s) => `M${s.x} ${h - s.a * FLOOR}V${h - s.z * FLOOR}`)
      .join("");

  return (
    <figure className="hp-sky">
      <figcaption>
        1 แท่ง = 1 บริษัท · 1 ขีด = 1 สมมติฐานหลัก · <span className="hp-sky-key">ขีดเขียว</span> = ยืนยันแล้ว
      </figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true" strokeWidth={WIDTH} strokeDasharray={`${TICK} ${FLOOR - TICK}`}>
        <path className="hp-sky-ok" d={line(() => 0, (b) => b.confirmed)} />
        <path className="hp-sky-rest" d={line((b) => b.confirmed, (b) => b.total)} />
      </svg>
    </figure>
  );
}
