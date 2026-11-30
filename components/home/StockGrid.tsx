import Link from "next/link";
import SectionHeader from "@/components/home/SectionHeader";
import { VERDICT_META, VERDICT_CAVEAT } from "@/components/home/status";

export interface StockCardData {
  ticker: string;
  name: string;
  /** ชื่อกลุ่มอุตสาหกรรม (lib/sectors.ts) */
  group: string;
  verdict: string | null;
  price: number | null;
  currency: string;
  /** % วันนี้ จากราคาสด (lib/quote.ts) — null = ไม่มีราคาสด ไม่แสดง % */
  move: number | null;
  /** ป้ายที่มาของราคา: "ราคาล่าสุด" (สด) หรือ "ราคา ณ 19 พ.ย." (จาก DB) */
  priceNote: string | null;
  /** วันที่รายงานฉบับล่าสุด (research_runs.run_date) — "26 พ.ย." */
  reportDate: string | null;
  /** วันที่รอบทบทวนล่าสุด (reviews.review_date) — "19 พ.ย." */
  reviewDate: string | null;
  /** ผลตรวจล่าสุดของสมมติฐานหลักของหุ้นตัวนี้ — null = ยังไม่มีรอบทบทวน */
  checks: { confirmed: number; weakened: number; broken: number } | null;
}

function Move({ v }: { v: number }) {
  // ทิศดูจากค่าที่ปัดแล้ว ไม่ให้เกิด "−0.0%"
  const m = Math.round(v * 10) / 10;
  const dir = m > 0 ? "up" : m < 0 ? "down" : "flat";
  return (
    <span className="hp-move" data-dir={dir} title="เปลี่ยนแปลงวันนี้">
      <span aria-hidden="true">{dir === "up" ? "▲" : dir === "down" ? "▼" : "•"}</span>
      {m > 0 ? "+" : m < 0 ? "−" : ""}
      {Math.abs(m).toFixed(1)}%<span className="hp-move-k">วันนี้</span>
    </span>
  );
}

function StockCard({ s }: { s: StockCardData }) {
  const v = s.verdict ? VERDICT_META[s.verdict] ?? VERDICT_META.neutral : null;
  return (
    <li>
      <Link href={`/stock/${s.ticker}`} className="hp-stock">
        <p className="hp-stock-group">{s.group}</p>
        <div className="hp-stock-top">
          <div className="hp-stock-id">
            <span className="hp-stock-tk">{s.ticker}</span>
            <span className="hp-stock-name" title={s.name}>
              {s.name}
            </span>
          </div>
          {v ? (
            <span className="hp-view" data-tone={v.tone} title={`${v.label}: ${v.desc}`}>
              {v.label}
            </span>
          ) : (
            <span className="hp-faint">ยังไม่มีรายงาน</span>
          )}
        </div>

        <div className="hp-stock-px">
          {s.price != null ? (
            <span className="hp-price">
              {s.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              {s.currency && <span className="hp-ccy">{s.currency}</span>}
            </span>
          ) : (
            <span className="hp-faint">ยังไม่มีราคา</span>
          )}
          {s.move != null && <Move v={s.move} />}
        </div>
        {s.priceNote && <p className="hp-stock-note">{s.priceNote}</p>}

        <dl className="hp-stock-dates">
          <div>
            <dt>รายงานล่าสุด</dt>
            <dd>{s.reportDate ?? "–"}</dd>
          </div>
          <div>
            <dt>ทบทวนล่าสุด</dt>
            <dd>{s.reviewDate ?? "ยังไม่มี"}</dd>
          </div>
        </dl>

        <div className="hp-stock-foot">
          {s.checks ? (
            <ul className="hp-checks" aria-label="ผลตรวจสมมติฐานหลัก">
              <li className="ui-status" data-s="confirmed">
                ยืนยัน <b>{s.checks.confirmed}</b>
              </li>
              <li className="ui-status" data-s="weakened">
                อ่อนลง <b>{s.checks.weakened}</b>
              </li>
              <li className="ui-status" data-s="invalidated">
                หักล้าง <b>{s.checks.broken}</b>
              </li>
            </ul>
          ) : (
            <span className="hp-faint">ยังไม่มีรอบทบทวน</span>
          )}
        </div>
      </Link>
    </li>
  );
}

/** สำรวจบริษัทที่เรากำลังติดตาม — การ์ดหุ้นที่มีงานใหม่ล่าสุด + คำอธิบายมุมมอง + ลิงก์ไปหน้ารวมหุ้น */
export default function StockGrid({ stocks, total }: { stocks: StockCardData[]; total: number }) {
  return (
    <section className="hp-sec" id="stocks" aria-labelledby="hp-stocks-title">
      <SectionHeader
        id="hp-stocks-title"
        eyebrow="สำรวจหุ้น"
        title="สำรวจบริษัทที่เรากำลังติดตาม"
        desc={
          total > 0
            ? `ติดตามอยู่ ${total.toLocaleString("en-US")} บริษัท · แสดง ${stocks.length} บริษัทที่มีรายงานหรือรอบทบทวนใหม่ล่าสุด`
            : undefined
        }
        action={total > 0 ? { href: "/stocks", label: `ดูหุ้นทั้งหมด ${total.toLocaleString("en-US")} บริษัท` } : undefined}
      />
      {stocks.length === 0 ? (
        <p className="hp-empty">ยังไม่มีบริษัทในระบบ</p>
      ) : (
        <>
          <ul className="hp-views" aria-label="ความหมายของมุมมอง">
            {Object.values(VERDICT_META).map((v) => (
              <li key={v.label}>
                <span className="hp-view" data-tone={v.tone}>
                  {v.label}
                </span>
                <span>{v.desc}</span>
              </li>
            ))}
          </ul>
          <ul className="hp-stocks">
            {stocks.map((s) => (
              <StockCard key={s.ticker} s={s} />
            ))}
          </ul>
          <p className="hp-fine">
            {VERDICT_CAVEAT} · ผลตรวจบนการ์ดนับเฉพาะสมมติฐานหลัก จากผลตัดสินล่าสุดของแต่ละข้อ
          </p>
        </>
      )}
    </section>
  );
}
