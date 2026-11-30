import type { Metadata } from "next";
import { listStocksWithLatest, listTrackRecordSlim } from "@/lib/cached";
import { auth } from "@/auth";
import { listWatchTickers, watchlistAvailable } from "@/lib/watchlist";
import { sectorGroup, currencyCode, SECTOR_GROUPS } from "@/lib/sectors";
import { quotesWithin, dbPriceOf, fmtDay } from "@/lib/stock-price";
import StockBrowser, { type HomeStock } from "@/components/StockBrowser";
import { emptyTally, TALLY_KEY, type Tally4 } from "@/components/ScoreStrip";
import "./stocks.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สำรวจหุ้น | Tee Stock Research",
  description: "รายชื่อหุ้นทั้งหมดที่ทีมวิเคราะห์ พร้อมราคาล่าสุด มุมมอง และผลตรวจข้อสมมุติ",
};

/**
 * /stocks — รายชื่อหุ้นทั้งหมด (ค้นหา + แท็บกลุ่ม + ดาวติดตาม)
 * ตารางนี้เดิมอยู่หน้าแรก ย้ายมา 2026-11-30 ตอนหน้าแรกเปลี่ยนเป็นภาพรวมตาม docs/design-brief.md
 * logic เหมือนเดิมทุกอย่าง (หน้านี้ยังไม่ได้รีดีไซน์ — brief หน้า 2 "Explore Stocks")
 */
export default async function StocksPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  // รายการติดตามเป็นของแต่ละคน — อ่านสด (ไม่ผ่าน cache) คู่ขนานกับข้อมูลหุ้นที่ cache ร่วมกัน
  const session = await auth();
  const email = session?.user?.email ?? null;
  const [stocks, watched, trackRows] = await Promise.all([
    listStocksWithLatest(),
    email ? listWatchTickers(email) : Promise.resolve([] as string[]),
    // ผลตรวจเป็นส่วนประกอบ — query นี้พังต้องไม่ทำให้รายชื่อหุ้นหาย
    listTrackRecordSlim().catch(() => []),
  ]);

  const quotes = await quotesWithin(stocks.map((s) => s.ticker));

  const byTicker = new Map<string, Tally4>();
  for (const r of trackRows) {
    const k = TALLY_KEY[r.status];
    if (!k) continue;
    const t = byTicker.get(r.ticker) ?? emptyTally();
    t[k]++;
    byTicker.set(r.ticker, t);
  }

  const watchedSet = new Set(watched);
  const rows: HomeStock[] = stocks.map((s) => {
    const q = quotes.get(s.ticker);
    const db = dbPriceOf(s);
    return {
      ticker: s.ticker,
      name: s.name,
      group: sectorGroup(s.sector).key,
      verdict: s.latest_verdict,
      price: q ? q.price : db.price,
      currency: currencyCode(q?.currency) || currencyCode(s.currency),
      move: q?.changePct != null ? q.changePct * 100 : null,
      asOf: !q && db.price != null && db.date ? `ณ ${fmtDay(db.date)}` : null,
      watched: watchedSet.has(s.ticker),
      tally: byTicker.get(s.ticker) ?? null,
    };
  });
  rows.sort((a, b) => a.ticker.localeCompare(b.ticker));

  return (
    <div className="hm">
      <section className="hm-all" aria-labelledby="hm-all-title">
        <div className="hm-sec-head">
          <h1 id="hm-all-title" className="hm-sec-title">
            สำรวจหุ้น <span className="hm-sec-count">{stocks.length}</span>
          </h1>
        </div>

        {stocks.length === 0 ? (
          <div className="empty-state">
            ยังไม่มีข้อมูลหุ้นในระบบ สั่ง research หุ้นตัวแรกผ่าน Claude Code ด้วยคำสั่ง <code>/research-stock &lt;TICKER&gt;</code>
          </div>
        ) : (
          <StockBrowser
            stocks={rows}
            groups={SECTOR_GROUPS}
            canWatch={!!email && watchlistAvailable}
            initialQuery={(q ?? "").slice(0, 60)}
          />
        )}
      </section>
    </div>
  );
}
