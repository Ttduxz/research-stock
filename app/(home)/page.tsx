import type { TrackRecordSlimRow } from "@/lib/db";
import {
  listStocksWithLatest,
  listHints,
  listTrackRecordSlim,
  getTrackRecordDetailsSmall,
  listLatestReviews,
  listStockSectors,
} from "@/lib/cached";
import { isActiveHint } from "@/lib/hint-status";
import { tally, isThesisClaim } from "@/lib/track-record";
import { sectorGroup, currencyCode } from "@/lib/sectors";
import { segmentsOfHint, segmentLabel } from "@/lib/segments";
import { quotesWithin, dbPriceOf, fmtDay, fmtDate } from "@/lib/stock-price";
import Hero from "@/components/home/Hero";
import PageIndex from "@/components/home/PageIndex";
import ReadGuide from "@/components/home/ReadGuide";
import ResearchPerformance from "@/components/home/ResearchPerformance";
import StockGrid, { type StockCardData } from "@/components/home/StockGrid";
import InsightsSection, { type InsightCardData } from "@/components/home/InsightsSection";
import UpdatesFeed, { type UpdateItem } from "@/components/home/UpdatesFeed";
import Methodology from "@/components/home/Methodology";
import "../home.css";

export const dynamic = "force-dynamic";

/** การ์ดหุ้นบนหน้าแรก — ที่เหลืออยู่ /stocks */
const GRID_SIZE = 6;
/** insight บนหน้าแรก — ที่เหลืออยู่ /insights */
const INSIGHT_SIZE = 3;
/** รายการรอบทบทวนล่าสุด */
const FEED_SIZE = 4;

const URL_RE = /https?:\/\/[^\s)\]"'<>]+/g;

function sourceUrls(rows: { sources_json: string | null }[], reviewMd: string | null): number {
  const urls = new Set<string>();
  for (const m of (reviewMd ?? "").matchAll(URL_RE)) urls.add(m[0]);
  for (const r of rows) {
    try {
      const list = r.sources_json ? (JSON.parse(r.sources_json) as { url?: string }[]) : [];
      for (const s of list ?? []) if (s?.url) urls.add(s.url);
    } catch {
      // sources_json เสีย = ไม่นับ ไม่ทำให้หน้าพัง
    }
  }
  return urls.size;
}

/** บรรทัดแรกที่มีเนื้อหาของบันทึกรอบทบทวน (ตัด "- " นำหน้า) — ข้อความตรงตัว ไม่เรียบเรียงใหม่ */
function firstLine(md: string | null): string | null {
  const line = (md ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !/^#+\s/.test(l));
  return line ? line.replace(/^[-*]\s+/, "") : null;
}

/** ค่ามากสุดของวันที่ 'YYYY-MM-DD' (null = ไม่มี) */
const maxDate = (ds: (string | null | undefined)[]) =>
  ds.reduce<string | null>((m, d) => (d && (!m || d > m) ? d : m), null);

/**
 * หน้าแรก / Market Overview (docs/design-brief.md ข้อ 6 + inbox 2026-11-30-home-review-r2)
 * ลำดับ (inbox 2026-12-30-home-hero-trustflow): บอกว่าทำอะไร → แผงผลตรวจย้อนหลังในจอแรก → สารบัญ → อ่านผลอย่างไร → พาไปหุ้น / Insights / รอบทบทวนล่าสุด / วิธีวิจัย
 *
 * วันที่ (ข้อ 7) — มีสองชนิด แสดงแยกป้ายเสมอ ไม่รวมเป็น "วิจัยล่าสุด" อันเดียว:
 *   "รายงานฉบับล่าสุด" = research_runs.run_date · "รอบทบทวนล่าสุด" = reviews.review_date
 *   hero / การ์ดหุ้น ใช้ listStocksWithLatest (query เดียวกัน) · ฟีดใช้ listLatestReviews · "ข้อมูล ณ" ของผลตรวจ = review_date ของแถวที่นับ
 * ตัวเลขทุกตัวมาจาก DB ผ่าน lib/cached.ts + lib/track-record.ts (สูตรเดียวกับ /track-record) และราคาสดจาก lib/quote.ts
 * query ส่วนประกอบพัง (ผลตรวจ/รอบทบทวน) ต้องไม่ทำให้หน้าแรกพัง — ส่วนนั้นหายไปเฉยๆ
 */
export default async function HomePage() {
  const [stocks, hints, sectors, trackRows, reviews] = await Promise.all([
    listStocksWithLatest(),
    listHints(),
    listStockSectors().catch(() => ({}) as Record<string, string | null>),
    // แบบเบา (ไม่มีข้อความ) — ตัวเลขชุดเดียวกับ /track-record · ข้อความเต็มดึงเฉพาะข้อของรอบทบทวนในฟีดด้านล่าง
    listTrackRecordSlim().catch(() => [] as TrackRecordSlimRow[]),
    listLatestReviews().catch(() => []),
  ]);

  // ---- วันที่ล่าสุด: จากแถวหุ้นชุดเดียวกับการ์ด ----
  const lastReport = maxDate(stocks.map((s) => s.latest_run_date));
  const lastReview = maxDate(stocks.map((s) => s.latest_review_date));

  // ---- ผลตรวจ: ชุดเดียวกับ /track-record ----
  const thesisRows = trackRows.filter(isThesisClaim);
  const thesis = tally(thesisRows);
  const riskTotal = trackRows.length - thesisRows.length;
  const checkedAsOf = maxDate(thesisRows.map((r) => r.review_date));

  // ---- การ์ดหุ้น: มีงานใหม่ล่าสุดก่อน (รายงานหรือรอบทบทวน แล้วแต่อันไหนใหม่กว่า) ----
  const byTicker = new Map<string, { confirmed: number; weakened: number; broken: number }>();
  for (const r of thesisRows) {
    const t = byTicker.get(r.ticker) ?? { confirmed: 0, weakened: 0, broken: 0 };
    if (r.status === "confirmed") t.confirmed++;
    else if (r.status === "weakened") t.weakened++;
    else if (r.status === "broken") t.broken++;
    byTicker.set(r.ticker, t);
  }
  // ---- ลายเส้นใน hero: 1 แท่งต่อบริษัท จากแถวชุดเดียวกับผลตรวจ ----
  const totals = new Map<string, number>();
  for (const r of thesisRows) totals.set(r.ticker, (totals.get(r.ticker) ?? 0) + 1);
  const bars = [...totals]
    .map(([ticker, total]) => ({ ticker, total, confirmed: byTicker.get(ticker)?.confirmed ?? 0 }))
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
  const newest = (s: (typeof stocks)[number]) => maxDate([s.latest_run_date, s.latest_review_date]) ?? "";
  const picked = [...stocks]
    .sort((a, b) => newest(b).localeCompare(newest(a)) || a.ticker.localeCompare(b.ticker))
    .slice(0, GRID_SIZE);
  const quotes = await quotesWithin(picked.map((s) => s.ticker));
  const cards: StockCardData[] = picked.map((s) => {
    const q = quotes.get(s.ticker);
    const db = dbPriceOf(s);
    return {
      ticker: s.ticker,
      name: s.name,
      group: sectorGroup(s.sector).label,
      verdict: s.latest_verdict,
      price: q ? q.price : db.price,
      currency: currencyCode(q?.currency) || currencyCode(s.currency),
      move: q?.changePct != null ? q.changePct * 100 : null,
      priceNote: q ? "ราคาล่าสุด" : db.price != null && db.date ? `ราคา ณ ${fmtDay(db.date)} · ราคาสดไม่พร้อม` : null,
      reportDate: s.latest_run_date ? fmtDay(s.latest_run_date) : null,
      reviewDate: s.latest_review_date ? fmtDay(s.latest_review_date) : null,
      checks: byTicker.get(s.ticker) ?? null,
    };
  });

  // ---- insight: ที่ยังมีผลอยู่ impact สูงสุด (เกณฑ์เดียวกับหน้าแรกเดิม) ----
  const insightCards: InsightCardData[] = hints
    .filter((h) => isActiveHint(h.status))
    .sort((a, b) => (b.impact_score ?? 0) - (a.impact_score ?? 0) || b.run_date.localeCompare(a.run_date))
    .slice(0, INSIGHT_SIZE)
    .map((h) => ({
      slug: h.slug,
      title: h.title,
      dek: h.dek,
      categories: segmentsOfHint(h.discovered_from, (t) => sectors[t]).map(segmentLabel),
      direction: h.direction,
      date: fmtDate(h.run_date),
      related: (h.discovered_from ?? "")
        .split(",")
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean),
    }));

  // ---- รอบทบทวนล่าสุด: รอบล่าสุดของแต่ละบริษัท ----
  const nameOf = new Map(stocks.map((s) => [s.ticker, s.name]));
  const feedReviews = [...reviews]
    .sort((a, b) => b.review_date.localeCompare(a.review_date) || a.ticker.localeCompare(b.ticker))
    .slice(0, FEED_SIZE);
  // จำนวนแหล่งอ้างอิงต้องใช้ sources_json → ดึงข้อความเต็มเฉพาะแถวของรอบในฟีด (ไม่กี่สิบแถว)
  const inFeed = (r: TrackRecordSlimRow) => feedReviews.some((rv) => rv.ticker === r.ticker && rv.review_date === r.review_date);
  const feedDetails = await getTrackRecordDetailsSmall(trackRows.filter(inFeed).map((r) => r.id)).catch(() => []);
  const feed: UpdateItem[] = feedReviews.map((rv) => {
      const rows = thesisRows.filter((r) => r.ticker === rv.ticker && r.review_date === rv.review_date);
      const t = tally(rows);
      return {
        ticker: rv.ticker,
        name: nameOf.get(rv.ticker) ?? "",
        date: fmtDate(rv.review_date),
        stance: rv.stance,
        headline: firstLine(rv.review_md),
        checks: { confirmed: t.counts.confirmed, weakened: t.counts.weakened, broken: t.counts.broken, pending: t.counts["too-early"] },
        sources: sourceUrls(
          feedDetails.filter((r) => r.ticker === rv.ticker && r.review_date === rv.review_date),
          rv.review_md
        ),
      };
    });

  return (
    <div className="hp">
      <Hero bars={bars} />
      {trackRows.length > 0 && (
        <ResearchPerformance panel thesis={thesis} riskTotal={riskTotal} asOf={checkedAsOf ? fmtDate(checkedAsOf) : null} />
      )}
      <PageIndex
        companies={stocks.length}
        lastReport={lastReport ? fmtDate(lastReport) : null}
        lastReview={lastReview ? fmtDate(lastReview) : null}
      />
      <ReadGuide />
      <StockGrid stocks={cards} total={stocks.length} />
      <InsightsSection items={insightCards} total={hints.length} />
      <UpdatesFeed
        items={feed}
        lastReview={lastReview ? fmtDate(lastReview) : null}
        lastReport={lastReport ? fmtDate(lastReport) : null}
      />
      <Methodology />
    </div>
  );
}
