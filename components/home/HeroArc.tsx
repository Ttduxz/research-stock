import type { CSSProperties } from "react";

/**
 * วงแสงบนสุดของ hero (inbox 2026-12-30-home-hero-trustflow แบบ D) — ข้อมูลจริง ไม่ใช่ภาพประดับ
 *   1 แท่ง = 1 บริษัท (เรียงตามชื่อย่อ) · 1 ขีด = สมมติฐานหลัก 1 ข้อ (ผลตัดสินล่าสุด ชุดเดียวกับ ResearchPerformance)
 *   ขีดเขียวจากขอบโค้ง = ยืนยันแล้ว · ขีดจางถัดไป = อ่อนลง / ถูกหักล้าง / รอผล
 * แท่งชี้เข้าหาจุดศูนย์กลางวงกลม · ความสูงภาพคำนวณจากแท่งที่สูงที่สุดจริง จึงไม่มีขีดไหนถูกตัด
 * คำอธิบาย (1 แท่ง = …) อยู่ใน Hero ใต้ปุ่ม · ท่าแท่งขึ้นอยู่ใน app/home.css (CSS ล้วน ไม่รอ JS)
 */
export interface SkylineBar {
  ticker: string;
  confirmed: number;
  total: number;
}

const W = 1040; // ความกว้างภาพ
const R = 1200; // รัศมีขอบโค้ง
const HALF = 484; // ระยะแนวนอนจากกลางถึงแท่งริม
const LEN = 100; // ความยาวแท่งที่มีข้อมากที่สุด
const PAD = 14; // เผื่อแสงใต้ขอบโค้ง

const n2 = (v: number) => Math.round(v * 100) / 100;

export default function HeroArc({ bars }: { bars: SkylineBar[] }) {
  const unit = n2(LEN / Math.max(1, ...bars.map((b) => b.total))); // ความยาวต่อ 1 ข้อ (ปัดก่อนใช้ ไม่งั้นขีดเลื่อนสะสมจนเกินจำนวนจริง)
  const half = Math.asin(HALF / R);
  const width = n2(((2 * half * R) / bars.length) * 0.58);
  const items = bars.map((b, i) => {
    const t = bars.length > 1 ? -half + (2 * half * i) / (bars.length - 1) : 0;
    return { ...b, t, top: R - (R - b.total * unit) * Math.cos(t) + (width / 2) * Math.abs(Math.sin(t)) };
  });
  const base = Math.ceil(Math.max(...items.map((b) => b.top))) + 4; // y ของจุดต่ำสุดของขอบโค้ง
  const edge = n2(base - R + Math.sqrt(R * R - (W / 2) ** 2));
  const rim = `M0 ${edge}A${R} ${R} 0 0 0 ${W} ${edge}`;

  return (
    <svg className="hp-arc" viewBox={`0 0 ${W} ${base + PAD}`} aria-hidden="true">
      <defs>
        <linearGradient id="hp-arc-rim">
          <stop className="hp-arc-s0" offset="0.02" />
          <stop className="hp-arc-s1" offset="0.5" />
          <stop className="hp-arc-s0" offset="0.98" />
        </linearGradient>
      </defs>
      <g strokeWidth={width} strokeDasharray={`${n2(unit * 0.5)} ${n2(unit - n2(unit * 0.5))}`}>
        {items.map((b) => (
          <g key={b.ticker} transform={`translate(${n2(W / 2 + R * Math.sin(b.t))} ${n2(base - R + R * Math.cos(b.t))}) rotate(${n2((-b.t * 180) / Math.PI)})`}>
            <g className="hp-arc-bar" style={{ "--d": n2(Math.abs(b.t) / half) } as CSSProperties}>
              {b.confirmed > 0 && <path className="hp-arc-ok" d={`M0 0V${n2(-b.confirmed * unit)}`} />}
              {b.total > b.confirmed && <path className="hp-arc-rest" d={`M0 ${n2(-b.confirmed * unit)}V${n2(-b.total * unit)}`} />}
            </g>
          </g>
        ))}
      </g>
      <path className="hp-arc-halo" d={rim} />
      <path className="hp-arc-rim" d={rim} />
    </svg>
  );
}
