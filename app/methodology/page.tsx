import type { Metadata } from "next";
import Link from "next/link";
import { STATUS_ORDER, MIN_RESOLVED } from "@/lib/track-record";
import { STEPS } from "@/components/home/steps";
import { STATUS_META, VERDICT_META, VERDICT_CAVEAT } from "@/components/home/status";
import "../home.css";
import "./methodology.css";

export const metadata: Metadata = {
  title: "วิธีวิจัย | Tee Stock Research",
  description: "Tee/Research วิจัยหุ้นอย่างไร: 5 ขั้นของ pipeline ด่านตรวจข้อมูลและภาษา และการทบทวนสมมติฐานทุกสัปดาห์",
};

/**
 * /methodology — วิธีวิจัยฉบับเต็ม (inbox home-review-r2 ข้อ 6: เดิม CTA "เรียนรู้วิธีการวิเคราะห์" ชี้ /track-record ซึ่งไม่ตรงป้าย)
 * เนื้อหามาจากของที่มีใน repo เท่านั้น: CLAUDE.md · docs/gates.md · docs/review.md · .claude/commands/research-stock.md
 * · .claude/agents/*.md · lib/track-record.ts — ห้ามเติมข้อเท็จจริงใหม่เรื่องวิธีวิจัย
 * หน้าคงที่ ไม่อ่าน DB (ตัวเลขผลตรวจอยู่หน้าแรกและ /track-record)
 */
export default function MethodologyPage() {
  return (
    <article className="hp mt">
      <header className="mt-head">
        <p className="hp-eyebrow">วิธีวิจัย</p>
        <h1 className="mt-title">Tee/Research วิจัยหุ้นอย่างไร</h1>
        <p className="mt-lede">
          ทีม AI หลายทีมแบ่งงานกัน: ทีมหนึ่งค้นข้อมูล อีกทีมวิเคราะห์และตั้งสมมติฐาน มีด่านตรวจคั่นก่อนขึ้นเว็บ แล้วทุกสัปดาห์มีผู้ตัดสินแยกต่างหาก
          นำสมมติฐานเดิมกลับมาตัดสินด้วยหลักฐานใหม่
        </p>
        <nav className="mt-toc" aria-label="ในหน้านี้">
          <a href="#steps">5 ขั้นก่อนขึ้นเว็บ</a>
          <a href="#read">อ่านผลอย่างไร</a>
          <a href="#rate">ตัวเลข “ใน 10” คิดอย่างไร</a>
          <a href="#limits">สิ่งที่ควรรู้</a>
        </nav>
      </header>

      <section className="mt-sec" id="steps" aria-labelledby="mt-steps-title">
        <h2 id="mt-steps-title" className="hp-h2">
          5 ขั้นก่อนรายงานขึ้นเว็บ
        </h2>
        <p className="mt-p">
          หลักร่วมของทุกด่าน: <b>ทีม AI หาและชี้ปัญหา สคริปต์ตัดสินว่าผ่านไหม คนแก้คือทีมที่เขียน</b> — ด่านไม่แก้ข้อความหรือตัวเลขเอง
        </p>
        <ol className="mt-steps">
          {STEPS.map((s, i) => (
            <li key={s.t} className="mt-step">
              <span className="hp-step-n" aria-hidden="true">
                {i + 1}
              </span>
              <div className="mt-step-body">
                <h3 className="mt-step-t">{s.t}</h3>
                <p className="mt-step-who">{s.who}</p>
                <p className="mt-step-d">{s.d}</p>
                <ul>
                  {s.more.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-sec" id="read" aria-labelledby="mt-read-title">
        <h2 id="mt-read-title" className="hp-h2">
          อ่านผลอย่างไร
        </h2>
        <div className="mt-two">
          <div>
            <h3 className="hp-read-h">มุมมองของรายงาน</h3>
            <p className="mt-p">มุมมองรวมจากหลักฐานทั้งหมด ที่ทีมวิเคราะห์ให้ไว้ ณ วันที่ออกรายงาน ผู้ตัดสินรายสัปดาห์เปลี่ยนเองไม่ได้</p>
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
          <div>
            <h3 className="hp-read-h">สถานะของสมมติฐาน</h3>
            <p className="mt-p">ผู้ตัดสินให้สถานะแต่ละข้อทุกรอบทบทวน โดยคัดลอกข้อความเดิมมาตรงตัว ไม่เรียบเรียงใหม่</p>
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
            <p className="hp-read-note">“ไม่มีอะไรเปลี่ยน” เป็นผลปกติของสัปดาห์ส่วนใหญ่ ข้อที่ยังไม่มีข่าวมาแตะจะเป็น “รอผล”</p>
          </div>
        </div>
      </section>

      <section className="mt-sec" id="rate" aria-labelledby="mt-rate-title">
        <h2 id="mt-rate-title" className="hp-h2">
          ตัวเลข “ใน 10” คิดอย่างไร
        </h2>
        <ul className="mt-list">
          <li>
            <b>นับเฉพาะสมมติฐานหลัก</b> คือข้อสมมุติและปัจจัยกระตุ้นที่รายงานหวังว่าจะเกิด ความเสี่ยงที่เตือนไว้นับแยก เพราะความเสี่ยงที่ “ยืนยัน”
            คือเรื่องร้ายเกิดจริง ไม่ใช่ทฤษฎีถูก
          </li>
          <li>
            <b>ตัวหาร = ข้อที่รู้ผลแล้ว</b> (ยืนยันแล้ว + อ่อนลง + ถูกหักล้าง) ข้อที่ยังรอผลไม่นับว่าถูกหรือผิด
          </li>
          <li>
            <b>ใช้ผลตัดสินล่าสุดของแต่ละข้อ</b> และถ้ารู้ผลแล้วไม่ถึง {MIN_RESOLVED} ข้อ จะไม่สรุปเป็นสัดส่วน
          </li>
          <li>
            <b>ไม่ใช่ความน่าจะเป็นของผลตอบแทน</b> หรือโอกาสทำกำไรในอนาคต และไม่ได้ใช้ราคาหุ้นเป็นหลักฐาน
          </li>
        </ul>
        <Link href="/track-record" className="hp-more">
          ดูผลงานย้อนหลังทั้งหมด
        </Link>
      </section>

      <section className="mt-sec mt-limits" id="limits" aria-labelledby="mt-limits-title">
        <h2 id="mt-limits-title" className="hp-h2">
          สิ่งที่ควรรู้
        </h2>
        <ul className="mt-list">
          <li>เนื้อหาทั้งหมดสร้างโดย AI pipeline เพื่อการศึกษาเท่านั้น ไม่ใช่คำแนะนำการลงทุน และระบบไม่สั่งซื้อขายจริงทุกกรณี</li>
          <li>แผนในรายงานเป็นโซนราคาพร้อมเงื่อนไขและเหตุผล ไม่ใช่คำสั่ง</li>
          <li>ข้อมูลที่พบว่าผิดหลังเผยแพร่ จะถูกแก้ในรายงานเดิมผ่านด่านตรวจภาษาอีกรอบ</li>
          <li>โปรดตรวจสอบข้อมูลจากแหล่งทางการก่อนตัดสินใจใดๆ — รายงานแต่ละฉบับมีลิงก์แหล่งข้อมูลให้ตรวจต้นทางได้</li>
        </ul>
        <div className="mt-cta">
          <Link href="/stocks" className="ui-btn ui-btn-primary">
            สำรวจหุ้น
          </Link>
          <Link href="/" className="ui-btn ui-btn-ghost">
            กลับหน้าภาพรวม
          </Link>
        </div>
      </section>
    </article>
  );
}
