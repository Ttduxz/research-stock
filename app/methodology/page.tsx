import type { Metadata } from "next";
import Link from "next/link";
import type { TrackRecordSlimRow } from "@/lib/db";
import { listTrackRecordSlim } from "@/lib/cached";
import { STATUS_ORDER, MIN_RESOLVED, tally, isThesisClaim, outOf10 } from "@/lib/track-record";
import { fmtDate } from "@/lib/stock-price";
import { STEPS } from "@/components/home/steps";
import { STATUS_META, VERDICT_META, VERDICT_CAVEAT } from "@/components/home/status";
import GlossaryText from "@/components/GlossaryText";
import StockSections from "@/components/StockSections";
import "../home.css";
import "./methodology.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "วิธีวิจัย | Tee Stock Research",
  description: "Tee/Research วิจัยหุ้นอย่างไร: 5 ขั้นของ pipeline ด่านตรวจข้อมูลและภาษา และการทบทวนสมมติฐานทุกสัปดาห์",
};

const TOC = [
  { id: "steps", label: "5 ขั้นก่อนขึ้นเว็บ" },
  { id: "read", label: "อ่านผลอย่างไร" },
  { id: "rate", label: "ตัวเลข “ใน 10”" },
  { id: "limits", label: "สิ่งที่ควรรู้" },
];

const n = (v: number) => v.toLocaleString("en-US");

/**
 * /methodology — วิธีวิจัยฉบับเต็ม (inbox home-review-r2 ข้อ 6 · รีดีไซน์ 2026-12-01 ขั้น C ให้เข้าชุดกับ /insights /track-record)
 * เนื้อหาวิธีวิจัยมาจากของที่มีใน repo เท่านั้น: CLAUDE.md · docs/gates.md · docs/review.md · .claude/commands/research-stock.md
 * · .claude/agents/*.md · lib/track-record.ts — ห้ามเติมข้อเท็จจริงใหม่เรื่องวิธีวิจัย
 * ตัวอย่างการคำนวณ "ใน 10" ใช้ตัวเลขจริงจาก DB ณ ตอนเปิด (listTrackRecordSlim → สูตรเดียวกับหน้าแรก//track-record)
 * DB ล่ม = ซ่อนตัวอย่าง หน้ายังขึ้นได้ · ศัพท์กดดูความหมายได้ (lib/glossary.ts)
 */
export default async function MethodologyPage() {
  const rows = await listTrackRecordSlim().catch(() => [] as TrackRecordSlimRow[]);
  const thesisRows = rows.filter(isThesisClaim);
  const thesis = tally(thesisRows);
  const asOf = thesisRows.reduce<string | null>((m, r) => (r.review_date && (!m || r.review_date > m) ? r.review_date : m), null);
  const pending = thesis.counts["too-early"];
  const enough = thesis.confirmRate != null && thesis.resolved >= MIN_RESOLVED;

  return (
    <article className="hp mt">
      <header className="mt-hero">
        <p className="hp-eyebrow">วิธีวิจัย</p>
        <h1 className="mt-title">Tee/Research วิจัยหุ้นอย่างไร</h1>
        <GlossaryText
          className="mt-lede"
          text="ทีม AI หลายทีมแบ่งงานกันเป็น pipeline: ทีมหนึ่งค้นข้อมูล อีกทีมวิเคราะห์และตั้งสมมติฐาน มีด่านตรวจคั่นก่อนขึ้นเว็บ แล้วทุกสัปดาห์มีผู้ตัดสินแยกต่างหากนำสมมติฐานเดิมกลับมาตัดสินด้วยหลักฐานใหม่"
        />
        <dl className="mt-facts">
          <div>
            <dt>ขั้นก่อนขึ้นเว็บ</dt>
            <dd>{STEPS.length} ขั้น</dd>
          </div>
          <div>
            <dt>ด่านตรวจ</dt>
            <dd>ข้อมูล + ภาษา</dd>
          </div>
          <div>
            <dt>ทบทวนสมมติฐาน</dt>
            <dd>ทุกสัปดาห์</dd>
          </div>
          {asOf && (
            <div>
              <dt>ข้อมูลผลตรวจ ณ รอบทบทวน</dt>
              <dd>{fmtDate(asOf)}</dd>
            </div>
          )}
        </dl>
      </header>

      <StockSections className="mt-body" toc=".mt-toc">
        <nav className="mt-toc" aria-label="หัวข้อในหน้านี้">
          <ul>
            {TOC.map((t) => (
              <li key={t.id}>
                <a href={`#${t.id}`}>{t.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <section className="mt-sec" id="steps" aria-labelledby="mt-steps-title">
          <p className="hp-eyebrow">Research pipeline</p>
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
                  <h3 className="mt-step-t">
                    <span className="u-sr">ขั้นที่ {i + 1}: </span>
                    {s.t}
                  </h3>
                  <p className="mt-step-who">{s.who}</p>
                  <GlossaryText className="mt-step-d" text={s.d} />
                  <ul>
                    {s.more.map((m) => (
                      <li key={m}>
                        <GlossaryText className="mt-step-li" text={m} />
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-sec" id="read" aria-labelledby="mt-read-title">
          <p className="hp-eyebrow">How to read</p>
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
          <p className="hp-eyebrow">Track record</p>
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

          {thesis.total > 0 && (
            <figure className="mt-example" id="mt-example">
              <figcaption className="mt-example-h">
                ตัวอย่างจากข้อมูลจริง{asOf ? ` ณ รอบทบทวน ${fmtDate(asOf)}` : ""}
              </figcaption>
              <p className="mt-example-row">
                <span className="mt-example-k">1. รู้ผลแล้ว</span>
                <span className="mt-example-v">
                  ยืนยัน <b data-k="confirmed">{n(thesis.counts.confirmed)}</b> + อ่อนลง <b data-k="weakened">{n(thesis.counts.weakened)}</b> + ถูกหักล้าง{" "}
                  <b data-k="broken">{n(thesis.counts.broken)}</b> = <b data-k="resolved">{n(thesis.resolved)}</b> ข้อ
                </span>
              </p>
              <p className="mt-example-row">
                <span className="mt-example-k">2. ไม่นับ</span>
                <span className="mt-example-v">
                  ยังรอผล <b data-k="pending">{n(pending)}</b> ข้อ (สมมติฐานหลักทั้งหมด <b data-k="total">{n(thesis.total)}</b> ข้อ)
                </span>
              </p>
              {thesis.confirmRate != null && (
                <p className="mt-example-row">
                  <span className="mt-example-k">3. สัดส่วน</span>
                  <span className="mt-example-v">
                    <b>{n(thesis.counts.confirmed)}</b> ÷ <b>{n(thesis.resolved)}</b> ={" "}
                    <b data-k="pct">{Math.round((thesis.counts.confirmed / thesis.resolved) * 100)}%</b>
                    {enough && (
                      <>
                        {" "}
                        → ประมาณ <b data-k="out10">{outOf10(thesis.confirmRate)} ใน 10</b>
                      </>
                    )}
                  </span>
                </p>
              )}
            </figure>
          )}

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
      </StockSections>
    </article>
  );
}
