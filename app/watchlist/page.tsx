import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@/auth";
import {
  listStocksWithLatest,
  listLatestReviews,
  listHints,
  listLatestRunInsightSlugs,
  listLatestSnapshots,
} from "@/lib/cached";
import { listWatchTickers, watchlistAvailable } from "@/lib/watchlist";
import { getBriefBaseline, getWatchBrief } from "@/lib/watch-brief";
import { isActiveHint } from "@/lib/hint-status";
import { getLatestQuotes, type Quote } from "@/lib/quote";
import type { Review, StockOverview } from "@/lib/db";
import WatchlistSeen from "@/components/WatchlistSeen";
import { parseTranches, zoneInfo } from "@/components/PlanZone";
import WatchFilter from "@/components/WatchFilter";
import { Card, PLAN_ORDER, PLAN_SHORT, changeTags, type WatchRow } from "./views";
import "../home.css";
import "../utility.css";
import "./watchlist.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "หุ้นที่ฉันติดตาม | Tee Stock Research",
  description: "หุ้นที่คุณกดติดตามไว้ อะไรใหม่ตั้งแต่ครั้งก่อน และราคาเทียบแผนของแต่ละตัว",
};

/**
 * หน้านี้ต้องสแกนได้ในไม่กี่วินาที — ผู้ใช้บอกว่าแบบแถว+ประโยค "ตัวหนังสือ overload ไม่น่าอ่าน"
 * ข้อความยาว (action_md ของรอบทบทวน, insight) อยู่ตอนกดเท่านั้น · หุ้นแต่ละตัวอยู่ที่เดียวบนหน้า
 * การ์ดอยู่ app/watchlist/views.tsx · ชิปสถานะด้านบนกดกรองได้ (components/WatchFilter.tsx)
 */

/** เวลาเก็บเป็น UTC ('YYYY-MM-DD HH:MM:SS') — แสดงเป็นเวลาไทย */
const fmtSince = (since: string) =>
  new Date(since.replace(" ", "T") + "Z").toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** วันที่ 'YYYY-MM-DD' → "21 ก.ย." */
const fmtDay = (d: string) =>
  new Date(d + "T00:00:00Z").toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short" });

/** เวลาของราคาสด (เวลาไทย) — วันเดียวกันบอกแค่เวลา ถ้าเป็นราคาปิดของวันก่อน (ตลาดปิด) บอกวันที่แทน */
function fmtQuoteTime(asOf: string | null): string | null {
  if (!asOf) return null;
  const t = new Date(asOf);
  if (Number.isNaN(t.getTime())) return null;
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  return day(t) === day(new Date())
    ? t.toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" })
    : t.toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short" });
}

/**
 * รายการติดตามเป็นของแต่ละคน (อ่านสดจาก lib/watchlist.ts + lib/watch-brief.ts ไม่ผ่าน cache)
 * ส่วนข้อมูลหุ้น/ผลทบทวน/แผนเป็นของกลาง ใช้ query ที่ cache ร่วมกับหน้าอื่นได้
 */
export default async function WatchlistPage() {
  const session = await auth();
  const email = session?.user?.email ?? null;

  const [tickers, stocks, reviews, hints, insightSlugs, snapshots, baseline] = await Promise.all([
    email ? listWatchTickers(email) : Promise.resolve([] as string[]),
    listStocksWithLatest(),
    listLatestReviews(),
    listHints(),
    listLatestRunInsightSlugs(),
    listLatestSnapshots(),
    email && watchlistAvailable ? getBriefBaseline(email) : Promise.resolve(null),
  ]);
  const stockBy = new Map(stocks.map((s) => [s.ticker, s]));
  const reviewBy = new Map(reviews.map((r) => [r.ticker, r]));
  const planBy = new Map(snapshots.map((s) => [s.stock.ticker, s.run.entry_plan_json]));
  const activeHints = hints.filter((h) => isActiveHint(h.status));
  // หุ้นที่ถูกลบออกจากระบบไปแล้วแต่ยังค้างในรายการติดตาม — ข้ามไป ไม่ทำให้หน้าพัง
  const items = tickers
    .map((t) => ({ stock: stockBy.get(t), review: reviewBy.get(t) ?? null }))
    .filter((x): x is { stock: StockOverview; review: Review | null } => !!x.stock);

  // ราคาสดยิงพร้อมกับ brief — ดึงไม่ได้/ช้าเกิน timeout ของ lib/quote.ts = ตัวนั้น fallback เป็นราคาจากรอบทบทวน หน้าไม่พัง
  const watched = items.map((x) => x.stock.ticker);
  const [brief, quotes] = await Promise.all([
    baseline ? getWatchBrief(watched, baseline, insightSlugs) : Promise.resolve(null),
    watched.length > 0 ? getLatestQuotes(watched).catch(() => new Map<string, Quote>()) : Promise.resolve(new Map<string, Quote>()),
  ]);
  const changeBy = new Map((brief?.entries ?? []).map((e) => [e.ticker, e]));

  const rows: WatchRow[] = items.map(({ stock, review }) => {
    // ราคาสดใช้แค่แสดงราคา + ตำแหน่งบนแถบไม้ — สถานะแผนยังมาจาก plan_status ของรอบทบทวนเท่านั้น
    const quote = quotes.get(stock.ticker) ?? null;
    const fallback = review?.price_at_review ?? stock.latest_price;
    const price = quote ? quote.price : fallback;
    const fallbackDate = review?.price_at_review != null ? review.review_date : stock.latest_run_date;
    const priceLabel = quote
      ? { text: `ราคา ${fmtQuoteTime(quote.asOf) ?? "ล่าสุด"}`, live: true }
      : fallback != null && fallbackDate
        ? { text: `ราคา ณ ${review?.price_at_review != null ? "ทบทวน" : "รายงาน"} ${fmtDay(fallbackDate)}`, live: false }
        : null;
    const change = changeBy.get(stock.ticker) ?? null;
    const slugs = new Set(insightSlugs[stock.ticker] ?? []);
    const tranches = parseTranches(planBy.get(stock.ticker) ?? null);
    return {
      stock,
      review,
      plan: review?.plan_status ?? "none",
      price,
      move: quote ? (quote.changePct != null ? quote.changePct * 100 : null) : (review?.price_move_pct ?? null),
      moveTitle: quote ? "เปลี่ยนแปลงวันนี้" : "เทียบราคาวันที่ทำรายงาน",
      priceLabel,
      tranches,
      zone: price != null ? zoneInfo(tranches, price) : null,
      change,
      tags: change ? changeTags(change) : [],
      insights: activeHints.filter((h) => slugs.has(h.slug)),
    };
  });
  const rowBy = new Map(rows.map((r) => [r.stock.ticker, r]));
  const rank = (p: string) => PLAN_ORDER.indexOf(p) + 1 || 9;
  // มีเรื่องใหม่: เรียงตามความสำคัญของสิ่งที่เปลี่ยน (lib/watch-brief.ts) · ที่เหลือ: ตามสถานะแผน แล้วตามตัวอักษร
  const fresh = (brief?.entries ?? []).map((e) => rowBy.get(e.ticker)!).filter(Boolean);
  const rest = rows
    .filter((r) => !r.change)
    .sort((a, b) => rank(a.plan) - rank(b.plan) || a.stock.ticker.localeCompare(b.stock.ticker));
  const counts = PLAN_ORDER.map((plan) => ({ plan, label: PLAN_SHORT[plan] ?? plan, n: rows.filter((r) => r.plan === plan).length })).filter(
    (c) => c.n > 0
  );
  const sinceText = brief ? (brief.firstVisit ? "ใน 7 วันที่ผ่านมา" : `ตั้งแต่ ${fmtSince(brief.since)}`) : null;

  const liveN = rows.filter((r) => r.priceLabel?.live).length;

  return (
    <article className="hp ut wl">
      <header className="ut-hero">
        <p className="hp-eyebrow">รายการติดตาม</p>
        <h1 className="ut-title">หุ้นที่ฉันติดตาม</h1>
        <p className="ut-lede">อะไรใหม่ตั้งแต่ครั้งก่อน และราคาตอนนี้อยู่ตรงไหนของแผนสะสมแบ่งไม้ในรายงาน · เห็นเฉพาะคุณ</p>
        {rows.length > 0 && (
          <dl className="ut-facts">
            <div>
              <dt>ติดตาม</dt>
              <dd>{rows.length} ตัว</dd>
            </div>
            <div>
              <dt>มีเรื่องใหม่{sinceText ? ` ${sinceText}` : ""}</dt>
              <dd>
                {fresh.length}/{rows.length} ตัว
              </dd>
            </div>
            <div>
              <dt>ราคาสด</dt>
              <dd>
                {liveN}/{rows.length} ตัว {liveN < rows.length && <small>ที่เหลือใช้ราคา ณ วันทบทวน/รายงาน</small>}
              </dd>
            </div>
          </dl>
        )}
      </header>

      {!watchlistAvailable ? (
        <div className="ut-sec">
          <div className="ut-empty">
            <p>ระบบติดตามหุ้นยังใช้ไม่ได้ในโหมดข้อมูลปัจจุบัน</p>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <section className="ut-sec" aria-labelledby="wl-start">
          <div className="ut-empty">
            <h2 id="wl-start" className="hp-h2">
              ยังไม่ได้ติดตามหุ้นตัวไหน
            </h2>
            <ol className="ut-steps">
              <li>
                <span className="ut-step-n" aria-hidden="true">
                  1
                </span>
                <p className="ut-step-body">เปิดหน้าหุ้นที่สนใจจาก “สำรวจหุ้น” หรือช่องค้นหาบนหัวเว็บ</p>
              </li>
              <li>
                <span className="ut-step-n" aria-hidden="true">
                  2
                </span>
                <p className="ut-step-body">
                  กดปุ่ม <b>ติดตาม</b> (รูปดาว) ข้างชื่อหุ้น
                </p>
              </li>
              <li>
                <span className="ut-step-n" aria-hidden="true">
                  3
                </span>
                <p className="ut-step-body">กลับมาหน้านี้เพื่อดูว่ามีรอบทบทวน/รายงานใหม่ไหม และราคาเทียบแผน</p>
              </li>
            </ol>
            <Link href="/stocks" className="ui-btn ui-btn-primary">
              ไปสำรวจหุ้น
            </Link>
          </div>
        </section>
      ) : (
        <>
          <WatchlistSeen />
          <div className="ut-sec">
            <WatchFilter counts={counts}>
              <section className="wl-sec" aria-labelledby="wl-new">
                <div className="wl-sec-head">
                  <h2 id="wl-new" className="wl-sec-title">
                    มีเรื่องใหม่ <span className="wl-sec-n">{fresh.length}</span>
                  </h2>
                  {sinceText && <span className="wl-sec-note">{sinceText}</span>}
                </div>
                {fresh.length > 0 ? (
                  <div className="wl-grid">
                    {fresh.map((r) => (
                      <Card key={r.stock.ticker} row={r} />
                    ))}
                  </div>
                ) : (
                  <p className="wl-none">ไม่มีอะไรใหม่ — สัปดาห์ส่วนใหญ่เป็นแบบนี้</p>
                )}
              </section>
              {rest.length > 0 && (
                <section className="wl-sec" aria-labelledby="wl-rest">
                  <div className="wl-sec-head">
                    <h2 id="wl-rest" className="wl-sec-title">
                      ที่เหลือ <span className="wl-sec-n">{rest.length}</span>
                    </h2>
                    <span className="wl-sec-note">ไม่มีอะไรใหม่ · กดการ์ดเพื่ออ่านรอบทบทวนล่าสุด</span>
                  </div>
                  <div className="wl-grid">
                    {rest.map((r) => (
                      <Card key={r.stock.ticker} row={r} />
                    ))}
                  </div>
                </section>
              )}
            </WatchFilter>
          </div>

          <p className="ut-fine">
            &quot;ไม้&quot; = ช่วงราคาในแผนสะสมแบ่งไม้ของรายงาน (กรอบเพื่อการศึกษา ไม่ใช่คำสั่งซื้อขาย) · สถานะแผนมาจากรอบทบทวนล่าสุด
            {brief && brief.otherNewInsights > 0 && (
              <>
                {" "}
                · <Link href="/insights">insight ใหม่อีก {brief.otherNewInsights} เรื่อง →</Link>
              </>
            )}
          </p>
        </>
      )}
    </article>
  );
}
