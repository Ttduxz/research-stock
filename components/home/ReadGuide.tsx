import Link from "next/link";
import { STATUS_ORDER } from "@/lib/track-record";
import { STATUS_META, VERDICT_META, VERDICT_CAVEAT } from "@/components/home/status";
import SectionHeader from "@/components/home/SectionHeader";

/**
 * อ่านผลวิจัยอย่างไร (inbox home-review-r2 ข้อ 3, 5) — คำอธิบายสั้นของคำที่ผู้อ่านจะเจอในหน้านี้
 * ความหมายมาจาก spec ของ pipeline จริงทั้งหมด (ดู components/home/status.ts) ไม่แต่งเพิ่ม
 */
export default function ReadGuide() {
  return (
    <section className="hp-sec hp-read" id="read" aria-labelledby="hp-read-title">
      <SectionHeader
        id="hp-read-title"
        eyebrow="ก่อนอ่าน"
        title="อ่านผลวิจัยของเราอย่างไร"
        desc="ทุกบริษัทมีสองอย่างให้ดู: มุมมองรวมของรายงาน และสมมติฐานแต่ละข้อที่ถูกนำกลับมาตัดสินทุกสัปดาห์"
      />
      <div className="hp-read-grid">
        <div className="hp-read-col">
          <h3 className="hp-read-h">
            <span className="hp-read-n">ก</span> มุมมองของรายงาน
          </h3>
          <dl className="hp-gloss">
            {Object.values(VERDICT_META).map((v) => (
              <div key={v.label}>
                <dt>
                  <span className="hp-view" data-tone={v.tone}>
                    {v.label}
                  </span>
                  <span className="hp-gloss-th">{v.th}</span>
                </dt>
                <dd>{v.desc}</dd>
              </div>
            ))}
          </dl>
          <p className="hp-read-note">{VERDICT_CAVEAT}</p>
        </div>

        <div className="hp-read-col">
          <h3 className="hp-read-h">
            <span className="hp-read-n">ข</span> สถานะของสมมติฐาน
          </h3>
          <dl className="hp-gloss">
            {STATUS_ORDER.map((s) => (
              <div key={s}>
                <dt>
                  <span className="ui-status" data-s={STATUS_META[s].key}>
                    {STATUS_META[s].th}
                  </span>
                  <span className="hp-gloss-th">{STATUS_META[s].en}</span>
                </dt>
                <dd>{STATUS_META[s].desc}</dd>
              </div>
            ))}
          </dl>
          <p className="hp-read-note">ยืนยัน · อ่อนลง · ถูกหักล้าง ต้องมีลิงก์หลักฐานทุกครั้ง ไม่มีหลักฐาน = รอผล</p>
        </div>

        <div className="hp-read-col hp-read-rules">
          <h3 className="hp-read-h">
            <span className="hp-read-n">ค</span> กติกาที่ใช้ตัดสิน
          </h3>
          <ul>
            <li>
              <b>ราคาไม่ใช่หลักฐาน</b> ราคาขึ้นหรือลงไม่ได้ทำให้สมมติฐานถูกหรือผิด ต้องเป็นข้อมูลหรือข่าวที่ตรวจได้
            </li>
            <li>
              <b>คนตั้งกับคนตัดสินแยกกัน</b> ผู้ตัดสินแก้สมมติฐานเดิมไม่ได้ ถ้าหลักฐานเปลี่ยนมาก ต้องทำรายงานฉบับใหม่
            </li>
            <li>
              <b>ไม่มีคำสั่งซื้อขาย</b> เนื้อหาเพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน
            </li>
          </ul>
          <Link href="/methodology" className="hp-more">
            อ่านวิธีวิจัยฉบับเต็ม
          </Link>
        </div>
      </div>
    </section>
  );
}
