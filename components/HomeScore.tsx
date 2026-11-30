import Link from "next/link";
import type { Tally4 } from "@/components/ScoreStrip";

const KEYS: { k: keyof Tally4; label: string; cls: string }[] = [
  { k: "confirmed", label: "ยืนยัน", cls: "ok" },
  { k: "weakened", label: "อ่อนลง", cls: "warn" },
  { k: "broken", label: "พัง", cls: "bad" },
  { k: "early", label: "ยังบอกไม่ได้", cls: "wait" },
];

/**
 * หัวหน้าแรก (design v2 "ใบคะแนน"): ประโยคเดียว + waffle ที่หนึ่งช่องคือข้อสมมุติจริงหนึ่งข้อในระบบ
 * นี่คือ "สิ่งเดียวที่เด่น" ของทั้งเว็บ — ภาพที่มาจากข้อมูลของเราเอง ไม่ใช่กราฟิกตกแต่ง
 * ไม่มีแอนิเมชัน ไม่มีตัวเลขนับขึ้น ช่องวาดด้วย CSS (ไม่มี JS ฝั่ง client)
 */
export default function HomeScore({
  tally,
  accuracy,
  action,
  accLink = true,
}: {
  tally: Tally4;
  /** สูตรเดียวกับหน้า /track-record (นับเฉพาะ assumption/catalyst ที่รู้ผลแล้ว) — null ถ้าตัวอย่างยังน้อย */
  accuracy: { outOf10: number; resolved: number } | null;
  /** ปุ่มใต้ข้อความ — หน้า /login ใส่ปุ่ม Google */
  action?: React.ReactNode;
  /** ลิงก์ไปหน้า /track-record (หน้า login ไม่ใส่ เพราะยังเปิดไม่ได้) */
  accLink?: boolean;
}) {
  const total = tally.confirmed + tally.weakened + tally.broken + tally.early;
  return (
    <section className="hs" aria-labelledby="hs-title">
      <div className="hs-text">
        <h1 id="hs-title" className="hs-title">
          เราตั้งข้อสมมุติเรื่องหุ้น แล้วกลับมาตัดสินทุกสัปดาห์
        </h1>
        <p className="hs-lede">
          แต่ละช่องในภาพคือข้อสมมุติหนึ่งข้อจากรายงานของเรา รวม {total.toLocaleString("en-US")} ข้อ สีบอกผลตรวจล่าสุด
          ข้อที่ผิดไม่ถูกลบ เนื้อหาเพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน
        </p>
        {accuracy && (
          <p className="hs-acc">
            ข้อสมมุติหลักที่รู้ผลแล้ว {accuracy.resolved} ข้อ ทายถูก <b>{accuracy.outOf10} ใน 10</b>
            {accLink && (
              <>
                {" "}
                <Link href="/track-record">ดูวิธีนับและผลรายข้อ</Link>
              </>
            )}
          </p>
        )}
        {action && <div className="hs-action">{action}</div>}
      </div>

      <figure className="hs-fig">
        <div className="hs-waffle" role="img" aria-label={KEYS.map(({ k, label }) => `${label} ${tally[k]} ข้อ`).join(" ")}>
          {KEYS.map(({ k, cls }) =>
            Array.from({ length: tally[k] }, (_, i) => <i key={`${k}${i}`} className={cls} />)
          )}
        </div>
        <figcaption className="hs-key">
          {KEYS.map(({ k, label, cls }) => (
            <div key={k} className="hs-key-item">
              <span className={`hs-sw ${cls}`} aria-hidden="true" />
              <b>{tally[k].toLocaleString("en-US")}</b>
              <span>{label}</span>
            </div>
          ))}
        </figcaption>
      </figure>
    </section>
  );
}
