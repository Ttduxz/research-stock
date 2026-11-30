import type { Metadata } from "next";
import type { TrackRecordSlimRow } from "@/lib/db";
import { listStocksWithLatest, listTrackRecordSlim } from "@/lib/cached";
import { auth } from "@/auth";
import { listWatchTickers, watchlistAvailable } from "@/lib/watchlist";
import { sectorGroup, currencyCode, SECTOR_GROUPS } from "@/lib/sectors";
import { isThesisClaim } from "@/lib/track-record";
import { quotesWithin, dbPriceOf, fmtDay, fmtDate } from "@/lib/stock-price";
import StockBrowser, { type ExploreStock, type ExploreFilters } from "@/components/StockBrowser";
import "./stocks.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สำรวจหุ้น | Tee Stock Research",
  description: "ทำความเข้าใจบริษัทที่เราติดตาม ผ่านข้อมูลพื้นฐานและสมมติฐานที่ตรวจสอบได้",
};

/** ค่ามากสุดของวันที่ 'YYYY-MM-DD' (null = ไม่มี) */
const maxDate = (ds: (string | null | undefined)[]) =>
  ds.reduce<string | null>((m, d) => (d && (!m || d > m) ? d : m), null);

type SP = { q?: string; group?: string; view?: string; status?: string; sort?: string };

/**
 * /stocks — สำรวจหุ้น (docs/design-brief.md PAGE 2 · inbox 2026-11-30-redesign-all-pages ขั้น C)
 * หัวหน้า → ค้นหา/กรอง/เรียง → ตารางหุ้น (จอ ≤1000px เป็นการ์ด) · กรองฝั่ง client (รายชื่อไม่กี่สิบตัว)
 *
 * ตัวเลขทุกตัวมาจาก DB:
 *   ผลตรวจ = listTrackRecordSlim (ผลล่าสุดของแต่ละข้อ) เฉพาะสมมติฐานหลัก (isThesisClaim) — สูตรเดียวกับหน้าแรก/track-record
 *   วันที่สองชนิดแยกป้ายเสมอ: "รายงาน" = research_runs.run_date · "ทบทวน" = reviews.review_date
 *   ราคา: ราคาสด (lib/quote.ts) ถ้าดึงทัน ไม่งั้นราคาใน DB พร้อมป้าย "ณ วันที่"
 * ตัวกรองเก็บใน URL (?q= &group= &view= &status= &sort=) — ช่องค้นหาบนหัวเว็บส่ง ?q= มา
 */
export default async function StocksPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  // รายการติดตามเป็นของแต่ละคน — อ่านสด (ไม่ผ่าน cache) คู่ขนานกับข้อมูลหุ้นที่ cache ร่วมกัน
  const session = await auth();
  const email = session?.user?.email ?? null;
  const [stocks, watched, trackRows] = await Promise.all([
    listStocksWithLatest(),
    email ? listWatchTickers(email) : Promise.resolve([] as string[]),
    // ผลตรวจเป็นส่วนประกอบ — query นี้พังต้องไม่ทำให้รายชื่อหุ้นหาย
    listTrackRecordSlim().catch(() => [] as TrackRecordSlimRow[]),
  ]);

  const quotes = await quotesWithin(stocks.map((s) => s.ticker));

  const byTicker = new Map<string, ExploreStock["checks"] & object>();
  for (const r of trackRows) {
    if (!isThesisClaim(r)) continue;
    const t = byTicker.get(r.ticker) ?? { confirmed: 0, weakened: 0, broken: 0, pending: 0 };
    if (r.status === "confirmed") t.confirmed++;
    else if (r.status === "weakened") t.weakened++;
    else if (r.status === "broken") t.broken++;
    else t.pending++;
    byTicker.set(r.ticker, t);
  }

  const watchedSet = new Set(watched);
  const rows: ExploreStock[] = stocks.map((s) => {
    const q = quotes.get(s.ticker);
    const db = dbPriceOf(s);
    const g = sectorGroup(s.sector);
    const report = s.latest_run_date;
    const review = s.latest_review_date;
    // "อัปเดตล่าสุด" = งานที่ใหม่กว่าระหว่างรายงานกับรอบทบทวน — ป้ายบอกชนิดเสมอ
    const updated = maxDate([report, review]);
    const updatedKind: ExploreStock["updatedKind"] = !updated ? null : review && review === updated && review !== report ? "review" : "report";
    return {
      ticker: s.ticker,
      name: s.name,
      group: g.key,
      groupLabel: g.label,
      verdict: s.latest_verdict,
      price: q ? q.price : db.price,
      currency: currencyCode(q?.currency) || currencyCode(s.currency),
      move: q?.changePct != null ? q.changePct * 100 : null,
      priceAsOf: !q && db.price != null && db.date ? fmtDay(db.date) : null,
      updated,
      updatedLabel: updated ? fmtDay(updated) : null,
      updatedKind,
      watched: watchedSet.has(s.ticker),
      checks: byTicker.get(s.ticker) ?? null,
    };
  });
  rows.sort((a, b) => a.ticker.localeCompare(b.ticker));

  const lastReport = maxDate(stocks.map((s) => s.latest_run_date));
  const lastReview = maxDate(stocks.map((s) => s.latest_review_date));

  const initial: ExploreFilters = {
    q: (sp.q ?? "").slice(0, 60),
    group: sp.group ?? null,
    view: sp.view ?? null,
    status: sp.status ?? null,
    sort: sp.sort ?? null,
  };

  return (
    <div className="xs">
      <header className="xs-hero">
        <h1 className="xs-title">สำรวจหุ้น</h1>
        <p className="xs-lede">ทำความเข้าใจบริษัทที่เราติดตาม ผ่านข้อมูลพื้นฐานและสมมติฐานที่ตรวจสอบได้</p>
        {stocks.length > 0 && (
          <dl className="xs-meta">
            <div>
              <dt>บริษัทที่ติดตาม</dt>
              <dd>{stocks.length.toLocaleString("en-US")}</dd>
            </div>
            <div>
              <dt>รายงานฉบับล่าสุด</dt>
              <dd>{lastReport ? fmtDate(lastReport) : "–"}</dd>
            </div>
            <div>
              <dt>รอบทบทวนล่าสุด</dt>
              <dd>{lastReview ? fmtDate(lastReview) : "ยังไม่มี"}</dd>
            </div>
          </dl>
        )}
      </header>

      {stocks.length === 0 ? (
        <p className="xs-empty">ยังไม่มีบริษัทในระบบ</p>
      ) : (
        <StockBrowser
          stocks={rows}
          groups={SECTOR_GROUPS}
          canWatch={!!email && watchlistAvailable}
          initial={initial}
          hasChecks={trackRows.length > 0}
        />
      )}
    </div>
  );
}
