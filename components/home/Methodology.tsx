import Link from "next/link";
import SectionHeader from "@/components/home/SectionHeader";
import { STEPS } from "@/components/home/steps";

/**
 * วิธีการทำงาน — 5 ขั้นของ pipeline จริง (components/home/steps.ts)
 * desktop = timeline แนวนอน · แท็บเล็ต/มือถือ = แนวตั้ง
 * CTA "เรียนรู้วิธีการวิเคราะห์" → /methodology (หน้าวิธีวิจัยฉบับเต็ม — เดิมชี้ /track-record ซึ่งไม่ตรงป้าย)
 */
export default function Methodology({ cta = true }: { cta?: boolean } = {}) {
  return (
    <section className="hp-sec hp-how" id="how" aria-labelledby="hp-how-title">
      <SectionHeader
        id="hp-how-title"
        eyebrow="วิธีวิจัย"
        title="Tee/Research ทำงานอย่างไร"
        desc="ทุกรายงานผ่าน 5 ขั้นเดียวกัน ด่านตรวจไม่ผ่าน = ไม่ขึ้นเว็บ และทุกสมมติฐานถูกนำกลับมาตัดสินซ้ำ"
      />
      <ol className="hp-steps">
        {STEPS.map((s, i) => (
          <li key={s.t} className="hp-step">
            <span className="hp-step-n" aria-hidden="true">
              {i + 1}
            </span>
            <div className="hp-step-text">
              <h3 className="hp-step-t">{s.t}</h3>
              <p className="hp-step-d">{s.d}</p>
            </div>
          </li>
        ))}
      </ol>
      {/* หน้า /login ปิดปุ่ม (ยังไม่ login เปิด /methodology ไม่ได้) */}
      {cta && (
        <Link href="/methodology" className="ui-btn ui-btn-primary hp-how-cta">
          เรียนรู้วิธีการวิเคราะห์
        </Link>
      )}
    </section>
  );
}
