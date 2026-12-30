import Link from "next/link";
import HeroArc, { type SkylineBar } from "@/components/home/HeroArc";

/**
 * Hero — headline / supporting text / CTA ตามที่เจ้าของกำหนดใน docs/design-brief.md 6.1 (ห้ามแก้ถ้อยคำเอง)
 * แถบเขียวเกือบดำเต็มจอ (inbox 2026-12-30-home-hero-trustflow แบบ D): วงแสงจากข้อมูลจริงอยู่บนสุด ทุกอย่างจัดกลางใต้แสง
 * แผงผลตรวจ (ResearchPerformance panel) เกยขึ้นมาให้เห็นในจอแรก · สารบัญและวันที่อยู่ PageIndex ใต้แผง
 */
export default function Hero({ bars }: { bars: SkylineBar[] }) {
  return (
    <section className="hp-hero hp-hero--home" aria-labelledby="hp-hero-title">
      {bars.length > 0 && <HeroArc bars={bars} />}
      <div className="hp-hero-main">
        <h1 id="hp-hero-title" className="hp-hero-title">
          เราตั้งข้อสมมุติเรื่องหุ้น <span className="hp-hero-em">แล้วกลับมาตัดสินทุกสัปดาห์</span>
        </h1>
        <p className="hp-hero-lede">
          วิเคราะห์บริษัทด้วยข้อมูลและหลักฐาน ติดตามว่าสมมติฐานที่ตั้งไว้ยังถูกต้องหรือไม่ เพื่อช่วยให้คุณเข้าใจการลงทุนมากขึ้น
        </p>
        <div className="hp-hero-cta">
          <Link href="/stocks" className="ui-btn ui-btn-primary">
            สำรวจหุ้น
          </Link>
          <Link href="/methodology" className="ui-btn ui-btn-ghost">
            ดูวิธีการทำงาน
          </Link>
        </div>
      </div>
      {bars.length > 0 && (
        <p className="hp-arc-key">
          1 แท่ง = 1 บริษัท · 1 ขีด = 1 สมมติฐานหลัก · <b>ขีดเขียว</b> = ยืนยันแล้ว
        </p>
      )}
    </section>
  );
}
