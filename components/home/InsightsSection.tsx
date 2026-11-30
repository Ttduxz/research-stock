import Link from "next/link";
import SectionHeader from "@/components/home/SectionHeader";
import GlossaryText from "@/components/GlossaryText";
import Icon from "@/components/Icon";
import { insightSummary } from "@/components/home/insight-summary";

export interface InsightCardData {
  slug: string;
  title: string;
  dek: string | null;
  /** ชื่อกลุ่มอุตสาหกรรม อนุมานจากหุ้นต้นทาง (lib/segments.ts — ชุดเดียวกับตัวกรองหน้า /insights) */
  categories: string[];
  /** ทิศทางผลกระทบ: positive | negative | mixed */
  direction: string | null;
  date: string;
  /** ticker ที่เจอประเด็นนี้ (discovered_from) */
  related: string[];
}

const DIRECTION: Record<string, { label: string; tone: string }> = {
  positive: { label: "โอกาส", tone: "up" },
  negative: { label: "ความเสี่ยง", tone: "down" },
  mixed: { label: "ผลกระทบผสม", tone: "mixed" },
};

/**
 * การ์ดอ่านเร็วสำหรับมือใหม่ (inbox 2026-11-30-home-review-r3 ข้อ 1):
 * ป้ายโอกาส/ความเสี่ยง → หัวข้อ → ประเด็นหลัก 1 ประโยค (ตัดจาก dek ตรงตัว · ศัพท์กดดูคำอธิบายได้) → หุ้นที่เกี่ยวข้อง
 * ย่อหน้าเต็ม ตัวเลข และลิงก์แหล่งที่มาอยู่หน้า /insights/[slug]
 */
function InsightCard({ h, lead }: { h: InsightCardData; lead: boolean }) {
  const dir = h.direction ? DIRECTION[h.direction] : undefined;
  const summary = insightSummary(h.dek);
  return (
    <li className={lead ? "hp-ins-lead" : undefined}>
      <article className="hp-ins">
        <p className="hp-ins-cat">
          {dir && (
            <span className="hp-ins-dir" data-tone={dir.tone}>
              {dir.label}
            </span>
          )}
          {h.categories.length > 0 && <span>{h.categories.join(" · ")}</span>}
        </p>
        <h3 className="hp-ins-title">
          <Link href={`/insights/${h.slug}`}>{h.title}</Link>
        </h3>
        {summary && <GlossaryText text={summary} className="hp-ins-dek" />}
        <dl className="hp-ins-meta">
          {h.related.length > 0 && (
            <div>
              <dt>หุ้นที่เกี่ยวข้อง</dt>
              <dd>{h.related.join(", ")}</dd>
            </div>
          )}
          <div>
            <dt>วันที่รายงาน</dt>
            <dd>{h.date}</dd>
          </div>
        </dl>
        <span className="hp-ins-more" aria-hidden="true">
          อ่านฉบับเต็ม + แหล่งที่มา
          <Icon name="arrow-right" size={14} />
        </span>
      </article>
    </li>
  );
}

/** 6.4 สิ่งที่กำลังเกิดขึ้นในแต่ละอุตสาหกรรม — insight ที่ยังมีผลอยู่ คัดตาม impact (เกณฑ์เดียวกับหน้าแรกเดิม) */
export default function InsightsSection({ items, total }: { items: InsightCardData[]; total: number }) {
  if (items.length === 0) return null;
  return (
    <section className="hp-sec" id="insights" aria-labelledby="hp-ins-title">
      <SectionHeader
        id="hp-ins-title"
        eyebrow="Industry Insights"
        title="สิ่งที่กำลังเกิดขึ้นในแต่ละอุตสาหกรรม"
        desc="ประเด็นที่ทีมเจอระหว่างวิเคราะห์ และกระทบบริษัทมากกว่าหนึ่งแห่ง · กดคำที่ขีดเส้นประเพื่อดูความหมาย"
        action={{ href: "/insights", label: `ดู Insights ทั้งหมด ${total.toLocaleString("en-US")} เรื่อง` }}
      />
      <ul className="hp-ins-grid">
        {items.map((h, i) => (
          <InsightCard key={h.slug} h={h} lead={i === 0} />
        ))}
      </ul>
    </section>
  );
}
