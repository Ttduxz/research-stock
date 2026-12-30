import { MIN_RESOLVED, outOf10, type Tally, type Status } from "@/lib/track-record";
import { STATUS_META } from "@/components/home/status";
import SectionHeader from "@/components/home/SectionHeader";

const n = (v: number) => v.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");

const RESOLVED: Status[] = ["confirmed", "weakened", "broken"];

/**
 * ผลการตรวจสมมติฐาน (brief 6.2 + inbox home-review-r2 ข้อ 4)
 * ตัวเลขทุกตัวมาจาก listTrackRecordSlim() → filter(isThesisClaim) → tally() ชุดเดียวกับหน้า /track-record
 *
 * ทำให้ความสัมพันธ์ของตัวเลขเห็นในภาพเดียว:
 *   สมมติฐานหลักทั้งหมด = รู้ผลแล้ว (ฐานของ "7 ใน 10") + ยังรอผล (ไม่นับ)
 *   แถบแบ่งสองโซน — โซนรู้ผลสีเต็ม · โซนรอผลลายขีด · % ของสถานะที่รู้ผลคิดจากตัวหารที่รู้ผลแล้ว
 * ขอบเขต = สมมติฐานหลัก (assumption + catalyst) เท่านั้น — ความเสี่ยงที่เตือนไว้ (risk) ไม่รวม
 * เพราะความเสี่ยงที่ "ยืนยัน" คือเรื่องร้ายเกิดจริง ไม่ใช่ทฤษฎีถูก (lib/track-record.ts)
 */
export default function ResearchPerformance({
  thesis,
  riskTotal,
  asOf,
  link = true,
  panel = false,
}: {
  thesis: Tally;
  riskTotal: number;
  /** review_date ล่าสุดของแถวที่นับ (ข้อความไทยที่จัดรูปแล้ว) */
  asOf: string | null;
  /** ลิงก์ "ดูผลงานย้อนหลังทั้งหมด" — หน้า /login ปิด (ยังไม่ login เปิด /track-record ไม่ได้) */
  link?: boolean;
  /** หน้าแรก: ทั้ง section เป็นแผงขาวต่อท้าย hero (เห็นในจอแรก) · /login ใช้แบบเดิม */
  panel?: boolean;
}) {
  const enough = thesis.confirmRate != null && thesis.resolved >= MIN_RESOLVED;
  const pending = thesis.counts["too-early"];

  return (
    <section className={`hp-sec hp-perf${panel ? " hp-panel" : ""}`} id="record" aria-labelledby="hp-perf-title">
      <SectionHeader
        id="hp-perf-title"
        eyebrow="ผลตรวจที่ผ่านมา"
        title="สมมติฐานที่เราตั้งไว้ ถูกยืนยันแค่ไหน"
        desc={asOf ? `นับจากผลตัดสินล่าสุดของแต่ละข้อ · ข้อมูล ณ รอบทบทวน ${asOf}` : "นับจากผลตัดสินล่าสุดของแต่ละข้อ"}
        action={link ? { href: "/track-record", label: "ดูผลงานย้อนหลังทั้งหมด" } : undefined}
      />

      <div className="hp-perf-card">
        <div className="hp-perf-main">
          {enough ? (
            <p className="hp-perf-big">
              <span className="hp-perf-num">
                {outOf10(thesis.confirmRate!)}
                <span className="hp-perf-of"> ใน </span>10
              </span>
              <span className="hp-perf-claim">สมมติฐานที่รู้ผลแล้วได้รับการยืนยัน</span>
            </p>
          ) : (
            <p className="hp-perf-big">
              <span className="hp-perf-claim">
                ยังมีสมมติฐานที่รู้ผลแล้วไม่ถึง {MIN_RESOLVED} ข้อ — ยังเร็วเกินไปที่จะสรุปเป็นสัดส่วน
              </span>
            </p>
          )}
          <p className="hp-perf-eq" aria-label={`ยืนยัน ${thesis.counts.confirmed} หารด้วย รู้ผลแล้ว ${thesis.resolved}`}>
            <span className="hp-eq-term" data-s="confirmed">
              <b>{n(thesis.counts.confirmed)}</b>
              <small>ยืนยันแล้ว</small>
            </span>
            <span className="hp-eq-op" aria-hidden="true">
              ÷
            </span>
            <span className="hp-eq-term">
              <b>{n(thesis.resolved)}</b>
              <small>รู้ผลแล้ว</small>
            </span>
            {thesis.confirmRate != null && (
              <>
                <span className="hp-eq-op" aria-hidden="true">
                  =
                </span>
                <span className="hp-eq-term">
                  <b>{pct(thesis.counts.confirmed, thesis.resolved)}</b>
                  <small>อัตรายืนยัน</small>
                </span>
              </>
            )}
          </p>
          <p className="hp-perf-scope">
            ตัวหารคือข้อที่รู้ผลแล้วเท่านั้น ข้อที่ยังรอผล {n(pending)} ข้อไม่นับว่าถูกหรือผิด
          </p>
        </div>

        <figure className="hp-dist">
          <figcaption className="hp-dist-cap">
            สมมติฐานหลักทั้งหมด <b>{n(thesis.total)}</b> ข้อ = รู้ผลแล้ว <b>{n(thesis.resolved)}</b> + ยังรอผล{" "}
            <b>{n(pending)}</b>
          </figcaption>

          {thesis.total > 0 && (
            <div className="hp-split">
              <div className="hp-split-labels" aria-hidden="true">
                {thesis.resolved > 0 && (
                  <span className="hp-split-lab" data-zone="resolved" style={{ flexGrow: thesis.resolved }}>
                    รู้ผลแล้ว {n(thesis.resolved)}
                  </span>
                )}
                {pending > 0 && (
                  <span className="hp-split-lab" data-zone="pending" style={{ flexGrow: pending }}>
                    รอผล {n(pending)}
                  </span>
                )}
              </div>
              <div
                className="hp-bar"
                role="img"
                aria-label={`รู้ผลแล้ว ${thesis.resolved} ข้อ: ${RESOLVED.map((s) => `${STATUS_META[s].th} ${thesis.counts[s]}`).join(", ")} · ยังรอผล ${pending} ข้อ`}
              >
                {RESOLVED.map((s) =>
                  thesis.counts[s] > 0 ? (
                    <span
                      key={s}
                      className="hp-bar-seg"
                      data-s={STATUS_META[s].key}
                      style={{ flexGrow: thesis.counts[s] }}
                      title={`${STATUS_META[s].th}: ${thesis.counts[s]}`}
                    />
                  ) : null
                )}
                {pending > 0 && (
                  <span className="hp-bar-seg" data-s="pending" style={{ flexGrow: pending }} title={`รอผล: ${pending}`} />
                )}
              </div>
            </div>
          )}

          <div className="hp-legends">
            <div className="hp-legend-group">
              <p className="hp-legend-h">
                รู้ผลแล้ว {n(thesis.resolved)} ข้อ <span>% ของที่รู้ผล</span>
              </p>
              <ul className="hp-legend">
                {RESOLVED.map((s) => (
                  <li key={s}>
                    <span className="hp-sw" data-s={STATUS_META[s].key} aria-hidden="true" />
                    <span className="hp-legend-label">
                      {STATUS_META[s].th}
                      <small>{STATUS_META[s].en}</small>
                    </span>
                    <b>{n(thesis.counts[s])}</b>
                    <span className="hp-legend-pct">{pct(thesis.counts[s], thesis.resolved)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="hp-legend-group" data-zone="pending">
              <p className="hp-legend-h">
                ยังไม่รู้ผล <span>ไม่นับในสัดส่วน</span>
              </p>
              <ul className="hp-legend">
                <li>
                  <span className="hp-sw" data-s="pending" aria-hidden="true" />
                  <span className="hp-legend-label">
                    {STATUS_META["too-early"].th}
                    <small>{STATUS_META["too-early"].en}</small>
                  </span>
                  <b>{n(pending)}</b>
                  <span className="hp-legend-pct" title="สัดส่วนของสมมติฐานหลักทั้งหมด">
                    {pct(pending, thesis.total)}
                  </span>
                </li>
              </ul>
              <p className="hp-legend-foot">% ของสมมติฐานหลักทั้งหมด</p>
            </div>
          </div>
        </figure>
      </div>

      <p className="hp-note">
        คำนวณจากสมมติฐานหลักที่มีผลการประเมินแล้ว ไม่ใช่ความน่าจะเป็นของผลตอบแทนหรือโอกาสทำกำไรในอนาคต ·
        สมมติฐานหลัก = ข้อสมมุติและปัจจัยกระตุ้นของรายงาน ไม่รวมความเสี่ยงที่เตือนไว้ {n(riskTotal)} ข้อ {link ? "(นับแยกที่หน้าผลงานย้อนหลัง)" : "(นับแยก)"} ·
        ใช้ผลตัดสินล่าสุดของแต่ละข้อ ไม่ใช้ราคาหุ้นเป็นหลักฐาน
      </p>
    </section>
  );
}
