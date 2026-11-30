import Link from "next/link";
import { InlineMarkdown } from "@/components/Markdown";
import SectionHeader from "@/components/home/SectionHeader";

export interface UpdateItem {
  ticker: string;
  name: string;
  date: string;
  /** stance ของรอบทบทวน (same | shifted | escalate) */
  stance: string;
  /** บรรทัดแรกของบันทึกรอบทบทวน (markdown ตรงตัว — ป้าย [assume] ต้องติดมาด้วย) */
  headline: string | null;
  /** ผลตัดสินสมมติฐานหลักในรอบนี้ */
  checks: { confirmed: number; weakened: number; broken: number; pending: number };
  /** จำนวนลิงก์แหล่งอ้างอิงที่ไม่ซ้ำ ในบันทึก + หลักฐานของผลตัดสินรอบนี้ */
  sources: number;
}

/** ป้าย stance — คำเดียวกับหน้าหุ้นรายตัว (app/stock/[ticker]/page.tsx) */
const STANCE: Record<string, { label: string; tone: string }> = {
  same: { label: "ยังมองเหมือนเดิม", tone: "same" },
  shifted: { label: "น้ำหนักเปลี่ยน", tone: "shifted" },
  escalate: { label: "ต้องทบทวนใหญ่", tone: "escalate" },
};

function Checks({ c }: { c: UpdateItem["checks"] }) {
  const parts = [
    { k: "confirmed", label: "ยืนยัน", n: c.confirmed },
    { k: "weakened", label: "อ่อนลง", n: c.weakened },
    { k: "invalidated", label: "หักล้าง", n: c.broken },
    { k: "pending", label: "รอผล", n: c.pending },
  ].filter((p) => p.n > 0);
  if (parts.length === 0) return <span className="hp-faint">รอบนี้ไม่มีผลตัดสินสมมติฐานหลัก</span>;
  return (
    <ul className="hp-checks">
      {parts.map((p) => (
        <li key={p.k} className="ui-status" data-s={p.k}>
          {p.label} <b>{p.n}</b>
        </li>
      ))}
    </ul>
  );
}

/** 6.5 อัปเดตงานวิจัยล่าสุด — รอบทบทวนล่าสุดของแต่ละบริษัท เรียงใหม่สุดก่อน (listLatestReviews) */
export default function UpdatesFeed({
  items,
  lastReview,
  lastReport,
}: {
  items: UpdateItem[];
  /** reviews.review_date ล่าสุด — ตรงกับ hero */
  lastReview: string | null;
  /** research_runs.run_date ล่าสุด — บอกว่ารายงานฉบับใหม่กว่ารอบทบทวนได้ (คนละชนิดงาน) */
  lastReport: string | null;
}) {
  if (items.length === 0) return null;
  return (
    <section className="hp-sec hp-upd" id="updates" aria-labelledby="hp-upd-title">
      <SectionHeader
        id="hp-upd-title"
        eyebrow={lastReview ? `รอบทบทวนล่าสุด · ${lastReview}` : "รอบทบทวนล่าสุด"}
        title="อัปเดตงานวิจัยล่าสุด"
        desc={
          <>
            รอบทบทวนรายสัปดาห์นำสมมติฐานเดิมมาตัดสินด้วยหลักฐานใหม่ที่มีลิงก์อ้างอิง
            {lastReport && lastReview && lastReport !== lastReview && (
              <> · รายงานฉบับล่าสุดออก {lastReport} อ่านได้ในหน้าของแต่ละบริษัท</>
            )}
          </>
        }
      />
      <ol className="hp-feed">
        {items.map((u) => {
          const st = STANCE[u.stance] ?? { label: u.stance, tone: "same" };
          return (
            <li key={`${u.ticker}-${u.date}`} className="hp-feed-item">
              <div className="hp-feed-when">
                <time>{u.date}</time>
                <span className="hp-feed-kind">รอบทบทวน</span>
              </div>
              <div className="hp-feed-body">
                <div className="hp-feed-head">
                  <Link href={`/stock/${u.ticker}`} className="hp-feed-co">
                    <span className="hp-feed-tk">{u.ticker}</span>
                    <span className="hp-feed-name">{u.name}</span>
                  </Link>
                  <span className="hp-stance" data-tone={st.tone}>
                    {st.label}
                  </span>
                </div>
                {u.headline && (
                  <p className="hp-feed-text">
                    <span className="hp-feed-k">มีอะไรเปลี่ยน</span> <InlineMarkdown text={u.headline} />
                  </p>
                )}
                <div className="hp-feed-foot">
                  <span className="hp-feed-k">ผลตัดสินรอบนี้</span>
                  <Checks c={u.checks} />
                  <span className="hp-feed-src">
                    {u.sources > 0 ? `แหล่งอ้างอิง ${u.sources} ลิงก์` : "ไม่มีลิงก์อ้างอิงในรอบนี้"}
                  </span>
                  <Link href={`/stock/${u.ticker}`} className="hp-feed-link">
                    อ่านรายงาน {u.ticker}
                  </Link>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
