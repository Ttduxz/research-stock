import type { Metadata } from "next";
import { listHints, listStockSectors } from "@/lib/cached";
import { segmentsOfHint } from "@/lib/segments";
import { isActiveHint } from "@/lib/hint-status";
import { tickersOf } from "@/lib/insight-meta";
import { fmtDate } from "@/lib/stock-price";
import InsightsBrowser, { type HintWithSegments, type InsightFilters } from "@/components/InsightsBrowser";
import "../insights.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Industry Insights | Tee Stock Research",
  description: "เข้าใจการเปลี่ยนแปลงของอุตสาหกรรมและผลกระทบต่อบริษัทต่าง ๆ — ประเด็นที่กระทบกว้างกว่าหุ้นตัวเดียว ทั้งความเสี่ยงและโอกาส",
};

type SP = { q?: string; dir?: string; status?: string; month?: string; seg?: string; sort?: string };

const maxDate = (ds: (string | null | undefined)[]) =>
  ds.reduce<string | null>((m, d) => (d && (!m || d > m) ? d : m), null);

/**
 * /insights — Industry Insights (docs/design-brief.md PAGE 6 · inbox 2026-11-30-redesign-all-pages ขั้น C)
 * หัวหน้า (จำนวนเรื่อง x/y ที่ยังมีผล · รายงาน/ทบทวนล่าสุดแยกป้าย) → ค้นหา/กรอง/เรียง → การ์ด (components/InsightsBrowser.tsx)
 * ตัวเลขทุกตัวมาจาก DB (listHints) · กลุ่มอุตสาหกรรมอนุมานจากหุ้นต้นทาง (lib/segments.ts — ชุดเดียวกับหน้าแรก)
 */
export default async function InsightsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const [hints, sectors] = await Promise.all([listHints(), listStockSectors()]);
  // แปะ segment/ticker ตั้งแต่ฝั่ง server — ไม่ต้องส่งตาราง sector ของหุ้นทุกตัวไปให้ client
  const items: HintWithSegments[] = hints.map((h) => ({
    ...h,
    segments: segmentsOfHint(h.discovered_from, (t) => sectors[t]),
    tickers: tickersOf(h.discovered_from),
  }));

  const active = hints.filter((h) => isActiveHint(h.status)).length;
  const lastReport = maxDate(hints.map((h) => h.run_date));
  const lastReview = maxDate(hints.map((h) => h.last_checked_on));
  const initial: InsightFilters = {
    q: (sp.q ?? "").slice(0, 60),
    dir: sp.dir ?? null,
    status: sp.status ?? null,
    month: sp.month ?? null,
    seg: sp.seg ?? null,
    sort: sp.sort ?? null,
  };

  return (
    <div className="ins">
      <header className="ins-hero">
        <h1 className="ins-title">Industry Insights</h1>
        <p className="ins-lede">เข้าใจการเปลี่ยนแปลงของอุตสาหกรรมและผลกระทบต่อบริษัทต่าง ๆ</p>
        <p className="ins-sub">ประเด็นที่ทีมเจอระหว่างวิเคราะห์หุ้น แล้วพบว่ากระทบบริษัทมากกว่าหนึ่งแห่ง — ทั้งความเสี่ยงและโอกาส</p>
        {hints.length > 0 && (
          <dl className="ins-meta">
            <div>
              <dt>ยังมีผลอยู่</dt>
              <dd>
                {active}
                <span className="ins-of">/{hints.length} เรื่อง</span>
              </dd>
            </div>
            <div>
              <dt>รายงานล่าสุด</dt>
              <dd>{lastReport ? fmtDate(lastReport) : "–"}</dd>
            </div>
            <div>
              <dt>ทบทวนล่าสุด</dt>
              <dd>{lastReview ? fmtDate(lastReview) : "ยังไม่มี"}</dd>
            </div>
          </dl>
        )}
      </header>

      {items.length === 0 ? (
        <p className="ins-empty">ยังไม่มี insight — จะขึ้นที่นี่เมื่อทีมเจอประเด็นที่สำคัญพอ</p>
      ) : (
        <InsightsBrowser hints={items} initial={initial} />
      )}
    </div>
  );
}
