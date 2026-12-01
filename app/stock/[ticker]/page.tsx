import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { RunDetails, EntryPlan, ThesisCheck, StockOverview, HintSummary } from "@/lib/db";
import {
  getStock,
  listRuns,
  listReviews,
  listThesisChecks,
  getRunBundle,
  listHints,
  listLatestRunInsightSlugs,
  listStocksWithLatest,
} from "@/lib/cached";
import { quotesWithin, fmtDate, fmtDay } from "@/lib/stock-price";
import { sectorGroup, currencyCode } from "@/lib/sectors";
import { isThesisClaim } from "@/lib/track-record";
import Markdown, { InlineMarkdown } from "@/components/Markdown";
import LazyDetails from "@/components/LazyDetails";
import GlossaryText from "@/components/GlossaryText";
import { NoteRail, BusinessNote, FinancialNote, hasBusiness, hasFinancials } from "@/components/ResearchNote";
import ScenarioLadder from "@/components/ScenarioLadder";
import CategoryIcon from "@/components/CategoryIcon";
import ClaimList, { type DatedCheck } from "@/components/ClaimStatus";
import WatchButton from "@/components/WatchButton";
import PlanZone, { parseTranches, zoneInfo } from "@/components/PlanZone";
import StockSections from "@/components/StockSections";
import Icon from "@/components/Icon";
import { STATUS_META, VERDICT_META, VERDICT_CAVEAT } from "@/components/home/status";
import { auth } from "@/auth";
import { isWatching, watchlistAvailable } from "@/lib/watchlist";
import { PLAN_STATUS_LABEL } from "@/lib/plan-status";
import { PLAN_SHORT } from "@/app/watchlist/views";
import { HINT_STATUS_LABEL } from "@/lib/hint-status";
import "./stock.css";

export const dynamic = "force-dynamic";

/**
 * หน้าหุ้น /stock/[ticker] — docs/design-brief.md PAGE 3 (inbox 2026-11-30-redesign-all-pages ขั้น C)
 *
 * ลำดับตาม brief: หัวบริษัท (3.1) → ภาพรวมจากรายงาน → บริษัทนี้ทำอะไร? (3.2) → ทำไมน่าสนใจ? (3.3)
 *   → อะไรที่อาจทำให้ผิด? (3.4) → ติดตามสมมติฐาน + รอบทบทวน (3.5) → แผนสะสมแบบแบ่งไม้ (ของเดิม)
 *   → งบการเงิน (3.6) → insight/บริษัทที่เกี่ยวข้อง (3.7) → แหล่งข้อมูล (3.8)
 * ข้อมูลทุกชิ้นมาจาก DB · ส่วนที่รายงานไม่มีข้อมูล = ซ่อน หรือบอกตรงๆ ว่าไม่มี (ไม่สร้างของแทน)
 * ลิงก์ #id เดิม (#summary #review #entry-plan #analysis #company #theories #raw #business #pl #balance #current #drivers) ยังเปิดถึง
 *
 * ผลตรวจ: ผลล่าสุดของแต่ละข้อ (เรียง review_date ใหม่สุด → review_id → id) — กฎเดียวกับ listTrackRecordSlim
 *   ตัวเลขบนหัว = สมมติฐานหลัก (assumption + catalyst) ทุกฉบับของหุ้นตัวนี้ → ตรงกับแถวเดียวกันในหน้า /stocks
 * CSS: ./stock.css (คลาส sd-*) · token จาก app/tokens.css
 */

const CATEGORY_LABELS: Record<string, string> = {
  news: "ข่าว",
  financials: "งบการเงิน",
  filing: "เอกสารทางการ",
  industry: "อุตสาหกรรม",
  sentiment: "ความเห็นตลาด",
  other: "อื่นๆ",
};

const STANCE_LABEL: Record<string, string> = {
  same: "ยังมองเหมือนเดิม",
  shifted: "น้ำหนักเปลี่ยน",
  escalate: "ต้องวิเคราะห์ใหม่",
};

const DIRECTION_LABEL: Record<string, string> = {
  positive: "โอกาส",
  negative: "ความเสี่ยง",
  mixed: "ผลกระทบผสม",
};

const RISK_LABEL: Record<string, string> = {
  low: "ต่ำ",
  medium: "ปานกลาง",
  mid: "ปานกลาง",
  high: "สูง",
  "very high": "สูงมาก",
};

function parseJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

interface Scenario {
  target?: number;
  probability?: number;
  rationale?: string;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const n = (v: number) => v.toLocaleString("en-US");
const fmtPrice = (v: number) =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** เวลาของราคาสด (เวลาไทย) — วันเดียวกันบอกแค่เวลา ถ้าเป็นราคาปิดของวันก่อน (ตลาดปิด) บอกวันที่แทน — ตรงกับ /watchlist */
function fmtQuoteTime(asOf: string | null): string | null {
  if (!asOf) return null;
  const t = new Date(asOf);
  if (Number.isNaN(t.getTime())) return null;
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  return day(t) === day(new Date())
    ? t.toLocaleTimeString("th-TH", {
        timeZone: "Asia/Bangkok",
        hour: "2-digit",
        minute: "2-digit",
      })
    : t.toLocaleDateString("th-TH", {
        timeZone: "Asia/Bangkok",
        day: "numeric",
        month: "short",
      });
}

type Counts = {
  confirmed: number;
  weakened: number;
  broken: number;
  pending: number;
};
const emptyCounts = (): Counts => ({
  confirmed: 0,
  weakened: 0,
  broken: 0,
  pending: 0,
});
const bump = (c: Counts, status: string | undefined) => {
  if (status === "confirmed") c.confirmed++;
  else if (status === "weakened") c.weakened++;
  else if (status === "broken") c.broken++;
  else c.pending++;
};

/** แถบสัดส่วนผลตรวจ + ตัวเลขทุกสถานะ (สี + ข้อความ ไม่พึ่งสีอย่างเดียว) */
function StatusBar({ c, label }: { c: Counts; label: string }) {
  const total = c.confirmed + c.weakened + c.broken + c.pending;
  const segs: [keyof Counts, "confirmed" | "weakened" | "broken" | "too-early"][] = [
    ["confirmed", "confirmed"],
    ["weakened", "weakened"],
    ["broken", "broken"],
    ["pending", "too-early"],
  ];
  return (
    <div className="sd-bar-wrap">
      {total > 0 && (
        <div className="sd-bar" role="img" aria-label={label}>
          {segs.map(([k, s]) =>
            c[k] > 0 ? (
              <span key={k} className="sd-bar-seg" data-s={STATUS_META[s].key} style={{ flexGrow: c[k] }} />
            ) : null,
          )}
        </div>
      )}
      <ul className="sd-counts">
        {segs.map(([k, s]) => (
          <li key={k} data-zero={c[k] === 0 ? "" : undefined}>
            <span className="ui-status" data-s={STATUS_META[s].key}>
              {STATUS_META[s].th}
            </span>
            <b>{c[k]}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** หัวข้อของแต่ละส่วน — eyebrow (ลำดับ) + หัวข้อ + คำอธิบาย */
function SecHead({
  id,
  title,
  desc,
  eyebrow,
}: {
  id: string;
  title: string;
  desc?: React.ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="sd-head">
      {eyebrow && <p className="sd-eyebrow">{eyebrow}</p>}
      <h2 className="sd-h2" id={`${id}-title`}>
        {title}
      </h2>
      {desc && <p className="sd-head-desc">{desc}</p>}
    </div>
  );
}

/** ป้ายชนิดของข้อความ (brief 3.3: แยกข้อเท็จจริง / การตีความ / สมมติฐาน) */
function Kind({ k }: { k: "fact" | "view" | "hypo" }) {
  const label = k === "fact" ? "ข้อมูลจากต้นทาง" : k === "view" ? "การตีความของทีมวิเคราะห์" : "สมมติฐาน รอพิสูจน์";
  return (
    <span className="sd-kind" data-k={k}>
      {label}
    </span>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ ticker: string }> }): Promise<Metadata> {
  const { ticker } = await params;
  const stock = await getStock(decodeURIComponent(ticker).toUpperCase()).catch(() => null);
  // ไม่พบหุ้น: ตัวหน้าเรียก notFound() เอง (ได้หน้า not-found แบบเดียวกับ /insights/[slug])
  if (!stock) return { title: "ไม่พบหุ้น | Tee Stock Research" };
  return {
    title: `${stock.ticker} ${stock.name} | Tee Stock Research`,
    description: `ทำความเข้าใจ ${stock.name} (${stock.ticker}) — ธุรกิจ สมมติฐาน ความเสี่ยง และผลตรวจรายสัปดาห์ · เพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน`,
  };
}

export default async function StockPage({
  params,
  searchParams,
}: {
  params: Promise<{ ticker: string }>;
  searchParams: Promise<{ run?: string }>;
}) {
  const { ticker: rawTicker } = await params;
  const { run: runParam } = await searchParams;
  const ticker = decodeURIComponent(rawTicker).toUpperCase();

  const stock = await getStock(ticker);
  if (!stock) notFound();

  // สถานะติดตามเป็นของแต่ละคน — อ่านสด คู่ขนานกับข้อมูลหุ้นที่ cache ร่วมกัน
  // ราคาสดมีเพดานเวลา (lib/stock-price.ts) — ดึงไม่ทัน = ใช้ราคาจากรอบทบทวน/รายงาน พร้อมป้ายวันที่
  // insight/บริษัทที่เกี่ยวข้องเป็นส่วนประกอบ — query พังต้องไม่ทำให้หน้าหุ้นหาย
  const session = await auth();
  const email = session?.user?.email ?? null;
  const [runs, reviews, checks, watching, quotes, hints, insightSlugs, allStocks] = await Promise.all([
    listRuns(ticker),
    listReviews(ticker),
    listThesisChecks(ticker),
    email && watchlistAvailable ? isWatching(email, ticker) : Promise.resolve(false),
    quotesWithin([ticker]),
    listHints().catch(() => [] as HintSummary[]),
    listLatestRunInsightSlugs().catch(() => ({}) as Record<string, string[]>),
    listStocksWithLatest().catch(() => [] as StockOverview[]),
  ]);
  const selectedRunId = runParam && runs.some((r) => r.id === Number(runParam)) ? Number(runParam) : runs[0]?.id;
  const isLatestRun = selectedRunId === runs[0]?.id;

  const bundle = selectedRunId ? await getRunBundle(selectedRunId) : null;
  const run = bundle?.run ?? null;
  const keyPoints = parseJson<string[]>(bundle?.analysis?.key_points);
  const details = parseJson<RunDetails>(run?.details_json);
  const entryPlan = parseJson<EntryPlan>(run?.entry_plan_json);
  const a = bundle?.analysis ?? null;
  const theories = bundle?.theories ?? [];
  const runDates = new Map(runs.map((r) => [r.id, r.run_date]));
  const ccy = currencyCode(stock.currency) || stock.currency;

  // ---- ผลตรวจ: ผลล่าสุด + ผลก่อนหน้าของแต่ละข้อ ----
  const reviewDates = new Map(reviews.map((v) => [v.id, v.review_date]));
  const sorted = [...checks].sort(
    (x, y) =>
      (reviewDates.get(y.review_id) ?? "").localeCompare(reviewDates.get(x.review_id) ?? "") ||
      y.review_id - x.review_id ||
      x.id - y.id,
  );
  const nowMap = new Map<string, DatedCheck>();
  const prevMap = new Map<string, DatedCheck>();
  for (const c of sorted) {
    const k = norm(c.claim);
    const cur = nowMap.get(k);
    const dated = { ...c, reviewed_on: reviewDates.get(c.review_id) };
    if (!cur) nowMap.set(k, dated);
    else if (!prevMap.has(k) && cur.review_id !== c.review_id) prevMap.set(k, dated);
  }
  // หัวหน้า: สมมติฐานหลักทุกฉบับของหุ้นตัวนี้ (สูตรเดียวกับ /stocks และหน้าแรก)
  const headCounts = emptyCounts();
  const latestRows: ThesisCheck[] = [...nowMap.values()];
  for (const c of latestRows) if (isThesisClaim(c)) bump(headCounts, c.status);
  const headTotal = headCounts.confirmed + headCounts.weakened + headCounts.broken + headCounts.pending;
  const headDecided = headTotal - headCounts.pending;

  // ---- รอบทบทวน ----
  const runReviews = reviews.filter((v) => v.base_run_id === selectedRunId);
  const latestRunReview = runReviews[0] ?? null; // รอบทบทวนของ "รายงานฉบับที่กำลังดู" (สถานะแผน + ราคาอ้างอิงแถบไม้)
  const lastReview = reviews[0] ?? null; // รอบทบทวนล่าสุดของหุ้นตัวนี้ (อาจทบทวนรายงานฉบับก่อน)

  // ช่วงเป้าราคารวมจากทุกทฤษฎีของรอบนี้ — แสดงเป็นช่วง ไม่เฉลี่ย เพราะแต่ละทฤษฎีมองคนละมุม
  const targetBand = (() => {
    const buckets: Record<"bear" | "base" | "bull", number[]> = {
      bear: [],
      base: [],
      bull: [],
    };
    for (const t of theories) {
      const sc = parseJson<Record<string, Scenario>>(t.scenarios);
      for (const k of ["bear", "base", "bull"] as const) {
        const v = sc?.[k]?.target;
        if (typeof v === "number" && Number.isFinite(v)) buckets[k].push(v);
      }
    }
    const fmt = (xs: number[]) => {
      if (xs.length === 0) return null;
      const lo = Math.min(...xs);
      const hi = Math.max(...xs);
      return lo === hi ? fmtPrice(lo) : `${fmtPrice(lo)}–${fmtPrice(hi)}`;
    };
    const out = {
      bear: fmt(buckets.bear),
      base: fmt(buckets.base),
      bull: fmt(buckets.bull),
    };
    return out.bear || out.base || out.bull ? out : null;
  })();

  // ---- ราคา: สด → รอบทบทวนของรายงานนี้ → ราคาตอนทำรายงาน (ป้ายบอกที่มาเสมอ) ----
  const quote = quotes.get(stock.ticker) ?? null;
  const reviewPrice = latestRunReview?.price_at_review ?? null;
  const runPrice = run?.price_at_run ?? null;
  const fallback = reviewPrice ?? runPrice;
  const fallbackDate = reviewPrice != null ? latestRunReview!.review_date : (run?.run_date ?? null);
  const price = quote ? quote.price : fallback;
  const priceLabel = quote
    ? { text: `ราคา ${fmtQuoteTime(quote.asOf) ?? "ล่าสุด"}`, live: true }
    : fallback != null && fallbackDate
      ? {
          text: `ราคา ณ ${reviewPrice != null ? "วันทบทวน" : "วันทำรายงาน"} ${fmtDay(fallbackDate)}`,
          live: false,
        }
      : null;
  const rawMove = quote
    ? quote.changePct != null
      ? quote.changePct * 100
      : null
    : reviewPrice != null
      ? (latestRunReview?.price_move_pct ?? null)
      : null;
  const move = rawMove != null ? Math.round(rawMove * 10) / 10 : null;
  const moveTitle = quote ? "เปลี่ยนแปลงวันนี้" : "เทียบราคาวันที่ทำรายงาน";
  const plan = latestRunReview?.plan_status ?? "none";
  const tranches = parseTranches(run?.entry_plan_json ?? null);
  const zone = price != null ? zoneInfo(tranches, price) : null;
  // แถบไม้บอก "ราคา ณ ทบทวน" เมื่อไม่มีราคาสด — ถ้าราคาที่มีเป็นของวันทำรายงาน ป้ายจะผิด จึงไม่แสดงแถบ
  const showZone = !!quote || reviewPrice != null;
  const verdict = a ? (VERDICT_META[a.verdict] ?? null) : null;

  // ---- ที่เกี่ยวข้อง (brief 3.7) ----
  const linkedSlugs = new Set(isLatestRun ? (insightSlugs[ticker] ?? []) : []);
  const relatedInsights = hints
    .filter(
      (h) =>
        linkedSlugs.has(h.slug) ||
        (h.discovered_from ?? "")
          .split(",")
          .map((t) => t.trim().toUpperCase())
          .includes(ticker),
    )
    .slice(0, 6);
  const group = sectorGroup(stock.sector);
  const relatedStocks = allStocks
    .filter((s) => s.ticker !== ticker && sectorGroup(s.sector).key === group.key)
    .sort((x, y) => x.ticker.localeCompare(y.ticker))
    .slice(0, 8);

  // ---- ความเสี่ยงจากทฤษฎี + หลักฐานที่สวนทาง (brief 3.4) ----
  const theoryRisks = theories
    .map((t) => ({ title: t.title, items: parseJson<string[]>(t.risks) ?? [] }))
    .filter((t) => t.items.length > 0);
  const detailRisks = details?.risks ?? [];
  const hasRisks = theoryRisks.length > 0 || detailRisks.length > 0;

  const drivers = details?.drivers ?? [];
  const hasThesis = (keyPoints?.length ?? 0) > 0 || drivers.length > 0 || !!a;
  const showBusiness = !!details && (hasBusiness(details) || !!details.company_line);
  const showFin = !!details && (hasFinancials(details) || (details.stats?.length ?? 0) > 0);
  const hasPlan = !!entryPlan?.tranches && entryPlan.tranches.length > 0;
  const hasRelated = relatedInsights.length > 0 || relatedStocks.length > 0;
  const items = bundle?.items ?? [];

  const toc: [string, string, boolean][] = [
    ["summary", "ภาพรวม", !!run],
    ["company", "ธุรกิจ", !!run],
    ["thesis", "จุดน่าสนใจ", hasThesis],
    ["risks", "ความเสี่ยง", hasRisks],
    ["theories", "สมมติฐาน", theories.length > 0 || reviews.length > 0],
    ["entry-plan", "แผนสะสม", hasPlan],
    ["financials", "งบการเงิน", showFin],
    ["related", "ที่เกี่ยวข้อง", hasRelated],
    ["raw", "แหล่งข้อมูล", items.length > 0 || runs.length > 1],
  ];

  return (
    <div className="sd">
      {/* ================= 3.1 หัวบริษัท ================= */}
      <header className="sd-hero">
        <nav className="sd-crumbs" aria-label="ตำแหน่งในเว็บ">
          <Link href="/stocks">สำรวจหุ้น</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{stock.ticker}</span>
        </nav>

        <div className="sd-idrow">
          <div className="sd-id">
            <h1 className="sd-title">
              <span className="sd-tk">{stock.ticker}</span>
              <span className="sd-name">{stock.name}</span>
            </h1>
            <ul className="sd-tags" aria-label="ตลาดและอุตสาหกรรม">
              {stock.exchange && <li>{stock.exchange}</li>}
              {stock.sector && <li title={`อุตสาหกรรม · กลุ่ม ${group.label}`}>{stock.sector}</li>}
            </ul>
          </div>

          <div className="sd-quote">
            {price != null ? (
              <>
                <p className="sd-price">
                  {fmtPrice(price)}
                  <span className="sd-ccy">{ccy}</span>
                </p>
                <p className="sd-price-meta">
                  {move != null && (
                    <span className="sd-move" data-dir={move > 0 ? "up" : move < 0 ? "down" : "flat"} title={moveTitle}>
                      <span aria-hidden="true">{move > 0 ? "▲" : move < 0 ? "▼" : "•"}</span>
                      {move > 0 ? "+" : move < 0 ? "−" : ""}
                      {Math.abs(move).toFixed(1)}%<span className="sd-move-k"> {quote ? "วันนี้" : "จากวันทำรายงาน"}</span>
                    </span>
                  )}
                  {priceLabel && (
                    <span className="sd-asof" data-live={priceLabel.live ? "" : undefined}>
                      {priceLabel.text}
                    </span>
                  )}
                </p>
              </>
            ) : (
              <p className="sd-price-none">ยังไม่มีข้อมูลราคา</p>
            )}
          </div>

          {email && watchlistAvailable && (
            <div className="sd-watch">
              <WatchButton ticker={stock.ticker} watching={watching} />
            </div>
          )}
        </div>

        <dl className="sd-facts">
          <div>
            <dt>มุมมองของรายงาน</dt>
            <dd>
              {verdict ? (
                <span className="sd-view" data-tone={verdict.tone} title={verdict.desc}>
                  {verdict.label}
                  <span className="sd-view-th">{verdict.th}</span>
                </span>
              ) : (
                "ยังไม่มีบทวิเคราะห์"
              )}
            </dd>
          </div>
          <div>
            <dt>รายงานฉบับ</dt>
            <dd>{run ? fmtDate(run.run_date) : "ยังไม่มีรายงาน"}</dd>
          </div>
          <div>
            <dt>รอบทบทวนล่าสุด</dt>
            <dd>{lastReview ? fmtDate(lastReview.review_date) : "ยังไม่ทบทวน"}</dd>
          </div>
          {latestRunReview && (
            <div>
              <dt>สถานะแผนสะสม</dt>
              <dd>
                <a href="#entry-plan" className="sd-plan" data-ps={plan} title={PLAN_STATUS_LABEL[plan] ?? undefined}>
                  {PLAN_SHORT[plan] ?? plan}
                </a>
              </dd>
            </div>
          )}
        </dl>
        {!isLatestRun && run && runs[0] && (
          <p className="sd-oldrun">
            กำลังดูรายงานฉบับเก่า ({fmtDate(run.run_date)}) ·{" "}
            <Link href={`/stock/${stock.ticker}`}>ไปฉบับล่าสุด {fmtDate(runs[0].run_date)}</Link>
          </p>
        )}
      </header>

      {!run && <p className="sd-empty">ยังไม่มีรายงานวิจัยสำหรับหุ้นตัวนี้</p>}

      {run && (
        <StockSections className="sd-body">
          <nav className="sd-toc" aria-label="หัวข้อในหน้านี้">
            <ul>
              {toc
                .filter(([, , show]) => show)
                .map(([id, label]) => (
                  <li key={id}>
                    <a href={`#${id}`}>{label}</a>
                  </li>
                ))}
            </ul>
          </nav>

          {/* ================= ภาพรวมจากรายงาน ================= */}
          <section className="sd-sec" id="summary" aria-labelledby="summary-title">
            <SecHead
              id="summary"
              eyebrow="สรุปก่อนอ่าน"
              title="ภาพรวมจากรายงาน"
              desc={`รายงานฉบับวันที่ ${fmtDate(run.run_date)}${
                runPrice != null ? ` เขียนตอนราคา ${fmtPrice(runPrice)} ${ccy} — ตัวเลขและช่วงราคาในรายงานอ้างอิงราคานั้น` : ""
              }`}
            />
            <div className="sd-cards">
              <article className="sd-card">
                <h3 className="sd-card-k">มุมมองของรายงาน</h3>
                {verdict ? (
                  <>
                    <p className="sd-card-big">
                      <span className="sd-view" data-tone={verdict.tone}>
                        {verdict.label}
                      </span>
                    </p>
                    <p className="sd-card-desc">{verdict.desc}</p>
                  </>
                ) : (
                  <p className="sd-card-desc">รายงานฉบับนี้ยังไม่มีบทวิเคราะห์</p>
                )}
                {(a?.fundamentals_score != null || a?.momentum_score != null || a?.risk_level) && (
                  <dl className="sd-scores">
                    {a?.fundamentals_score != null && (
                      <div>
                        <dt>พื้นฐาน</dt>
                        <dd>
                          {a.fundamentals_score}
                          <small>/10</small>
                        </dd>
                      </div>
                    )}
                    {a?.momentum_score != null && (
                      <div>
                        <dt title="แรงส่งของราคาและข่าว ณ วันทำรายงาน">Momentum</dt>
                        <dd>
                          {a.momentum_score}
                          <small>/10</small>
                        </dd>
                      </div>
                    )}
                    {a?.risk_level && (
                      <div>
                        <dt>ความเสี่ยง</dt>
                        <dd>{RISK_LABEL[a.risk_level.toLowerCase()] ?? a.risk_level}</dd>
                      </div>
                    )}
                  </dl>
                )}
                <p className="sd-caveat">{VERDICT_CAVEAT}</p>
              </article>

              <article className="sd-card">
                <h3 className="sd-card-k">ผลตรวจสมมติฐานหลัก</h3>
                {headTotal > 0 ? (
                  <>
                    <p className="sd-card-big">
                      <b>{headDecided}</b>
                      <span className="sd-of">/{headTotal}</span>
                      <span className="sd-card-unit">ข้อตัดสินแล้ว</span>
                    </p>
                    <StatusBar
                      c={headCounts}
                      label={`ยืนยัน ${headCounts.confirmed} อ่อนลง ${headCounts.weakened} ถูกหักล้าง ${headCounts.broken} รอผล ${headCounts.pending}`}
                    />
                    <p className="sd-card-desc">
                      นับผลล่าสุดของแต่ละข้อ จากรายงานทุกฉบับของ {stock.ticker} · <a href="#theories">ดูหลักฐานรายข้อ</a>
                    </p>
                  </>
                ) : (
                  <p className="sd-card-desc">ยังไม่มีรอบทบทวนที่ตัดสินสมมติฐานของหุ้นตัวนี้</p>
                )}
              </article>

              {targetBand && (
                <article className="sd-card">
                  <h3 className="sd-card-k">เป้าราคาในรายงาน ({ccy})</h3>
                  <dl className="sd-targets">
                    {(["bull", "base", "bear"] as const).map((k) =>
                      targetBand[k] ? (
                        <div key={k} data-k={k}>
                          <dt>{k === "bear" ? "กรณีแย่สุด" : k === "base" ? "กรณีฐาน" : "กรณีดีสุด"}</dt>
                          <dd>{targetBand[k]}</dd>
                        </div>
                      ) : null,
                    )}
                  </dl>
                  <p className="sd-card-desc">
                    เป็นช่วงจากทฤษฎีทั้ง {theories.length} ข้อ ไม่ใช่ค่าเฉลี่ย · เป็นฉากทัศน์ ไม่ใช่การคาดราคา
                  </p>
                </article>
              )}
            </div>

            {latestRunReview?.action_md && (
              <blockquote className="sd-said">
                <p className="sd-said-k">รอบทบทวน {fmtDate(latestRunReview.review_date)} สรุปว่า</p>
                <p className="sd-said-t">{latestRunReview.action_md}</p>
              </blockquote>
            )}

            {run.summary_md && (
              <details className="sd-more">
                <summary>อ่านสรุปรายงานฉบับ {fmtDate(run.run_date)}</summary>
                <div className="sd-more-body">
                  <Markdown text={run.summary_md} level={3} />
                </div>
              </details>
            )}
          </section>

          {/* ================= 3.2 บริษัทนี้ทำอะไร? ================= */}
          <section className="sd-sec" id="company" aria-labelledby="company-title">
            <SecHead id="company" eyebrow="ทำความรู้จักบริษัท" title="บริษัทนี้ทำอะไร?" />
            {showBusiness ? (
              <div className="sd-read">
                {details!.company_line && <GlossaryText text={details!.company_line} className="sd-lead" />}
                <BusinessNote details={details!} />
              </div>
            ) : (
              <p className="sd-none">รายงานฉบับนี้ยังไม่มีส่วนอธิบายธุรกิจ</p>
            )}
          </section>

          {/* ================= 3.3 ทำไมน่าสนใจ ================= */}
          {hasThesis && (
            <section className="sd-sec" id="thesis" aria-labelledby="thesis-title">
              <SecHead
                id="thesis"
                eyebrow="ด้านบวก"
                title="ทำไมบริษัทนี้ถึงน่าสนใจ?"
                desc="ส่วนนี้คือการตีความจากข้อมูลในรายงาน — ข้อที่ยังต้องรอพิสูจน์แยกไว้ในหัวข้อติดตามสมมติฐาน"
              />
              <div className="sd-read">
                {keyPoints && keyPoints.length > 0 && (
                  <div className="sd-block">
                    <div className="sd-block-head">
                      <h3 className="sd-h3">ประเด็นสำคัญจากบทวิเคราะห์</h3>
                      <Kind k="view" />
                    </div>
                    <ul className="sd-points">
                      {keyPoints.map((p, i) => (
                        <li key={i}>
                          <GlossaryText text={p} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {drivers.length > 0 && (
                  <div className="sd-block" id="drivers">
                    <div className="sd-block-head">
                      <h3 className="sd-h3">ตัวหนุนธุรกิจ</h3>
                      <Kind k="view" />
                    </div>
                    <ul className="sd-points sd-md-list" data-tone="up">
                      {drivers.map((x, i) => (
                        <li key={i}>
                          <Markdown text={x} level={4} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {a && (
                  // เนื้อเต็มโหลดเมื่อเปิด (/api/stock/[ticker]/content) — ไม่ส่งมากับหน้าทั้งที่พับอยู่
                  <LazyDetails
                    id="analysis"
                    className="sd-more"
                    bodyClassName="sd-more-body"
                    summary="อ่านบทวิเคราะห์ฉบับเต็ม"
                    src={`/api/stock/${encodeURIComponent(stock.ticker)}/content?run=${run.id}&part=analysis`}
                  />
                )}
              </div>
            </section>
          )}

          {/* ================= 3.4 อะไรที่อาจทำให้ผิด ================= */}
          {hasRisks && (
            <section className="sd-sec" id="risks" aria-labelledby="risks-title">
              <SecHead
                id="risks"
                eyebrow="ด้านลบ"
                title="อะไรที่อาจทำให้สมมติฐานนี้ผิด?"
                desc="ความเสี่ยงและข้อโต้แย้งทั้งหมดที่รายงานเขียนไว้ — ไม่ตัดออกแม้จะไม่เป็นผลดีกับมุมมองของรายงาน"
              />
              <div className="sd-read">
                {(headCounts.weakened > 0 || headCounts.broken > 0) && (
                  <p className="sd-against">
                    <Icon name="shield" size={18} />
                    <span>
                      หลักฐานใหม่สวนทางสมมติฐานหลักแล้ว:{" "}
                      <span className="ui-status" data-s="weakened">
                        อ่อนลง {headCounts.weakened} ข้อ
                      </span>{" "}
                      ·{" "}
                      <span className="ui-status" data-s="invalidated">
                        ถูกหักล้าง {headCounts.broken} ข้อ
                      </span>{" "}
                      — <a href="#theories">ดูหลักฐาน</a>
                    </span>
                  </p>
                )}
                {detailRisks.length > 0 && (
                  <div className="sd-block">
                    <div className="sd-block-head">
                      <h3 className="sd-h3">ความเสี่ยงของธุรกิจ</h3>
                      <Kind k="view" />
                    </div>
                    <ul className="sd-points sd-md-list" data-tone="down">
                      {detailRisks.map((x, i) => (
                        <li key={i}>
                          <Markdown text={x} level={4} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {theoryRisks.length > 0 && (
                  <div className="sd-block">
                    <div className="sd-block-head">
                      <h3 className="sd-h3">ความเสี่ยงที่ทฤษฎีเตือนไว้</h3>
                      <Kind k="hypo" />
                    </div>
                    <p className="sd-note">
                      สถานะของข้อความเสี่ยงอ่านกลับด้าน: <b>ยืนยันแล้ว</b> = ความเสี่ยงนั้นเกิดขึ้นจริง · <b>ถูกหักล้าง</b> =
                      ความเสี่ยงนั้นไม่เกิด
                    </p>
                    {theoryRisks.map((t) => (
                      <div key={t.title} className="sd-risk-group">
                        <h4 className="sd-h4">{t.title}</h4>
                        <ClaimList
                          items={t.items}
                          checks={nowMap}
                          prevChecks={prevMap}
                          className="pill-list risks"
                          runDate={run.run_date}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ================= 3.5 ติดตามสมมติฐาน ================= */}
          {(theories.length > 0 || reviews.length > 0) && (
            <section className="sd-sec" id="theories" aria-labelledby="theories-title">
              <SecHead
                id="theories"
                eyebrow="ตรวจทุกสัปดาห์"
                title="ติดตามสมมติฐาน"
                desc="ทุกรอบทบทวนจะเอาข้อความเดิมในรายงานมาตรวจกับหลักฐานใหม่ทีละข้อ — ข้อที่ผิดไม่ถูกลบ"
              />
              <ul className="sd-legend" aria-label="ความหมายของสถานะ">
                {(["confirmed", "weakened", "broken", "too-early"] as const).map((s) => (
                  <li key={s}>
                    <span className="ui-status" data-s={STATUS_META[s].key}>
                      {STATUS_META[s].th}
                    </span>
                    <span>{STATUS_META[s].desc}</span>
                  </li>
                ))}
              </ul>

              {theories.map((t, ti) => {
                const scenarios = parseJson<Record<string, Scenario>>(t.scenarios);
                const assumptions = parseJson<string[]>(t.assumptions) ?? [];
                const catalysts = parseJson<string[]>(t.catalysts) ?? [];
                const c = emptyCounts();
                let last: string | undefined;
                for (const x of [...assumptions, ...catalysts]) {
                  const hit = nowMap.get(norm(x));
                  bump(c, hit?.status);
                  if (hit?.reviewed_on && (!last || hit.reviewed_on > last)) last = hit.reviewed_on;
                }
                const total = assumptions.length + catalysts.length;
                return (
                  <article key={t.id} className="sd-theory" aria-labelledby={`th-${t.id}`}>
                    <header className="sd-theory-head">
                      <p className="sd-theory-n">สมมติฐาน {ti + 1}</p>
                      <h3 className="sd-theory-title" id={`th-${t.id}`}>
                        {t.title}
                      </h3>
                      <ul className="sd-theory-meta">
                        <li>ตั้งเมื่อ {fmtDate(run.run_date)}</li>
                        <li>{last ? `ทบทวนล่าสุด ${fmtDate(last)}` : "ยังไม่ถูกทบทวน"}</li>
                        {t.confidence != null && <li>ความมั่นใจตอนตั้ง {t.confidence}%</li>}
                        {t.horizon && <li>กรอบเวลา {t.horizon}</li>}
                      </ul>
                    </header>
                    <div className="sd-theory-body">
                      <div className="sd-read">
                        <Markdown text={t.thesis_md} level={4} />
                      </div>
                      {total > 0 && (
                        <StatusBar
                          c={c}
                          label={`ข้อย่อยของสมมติฐานนี้ ${total} ข้อ: ยืนยัน ${c.confirmed} อ่อนลง ${c.weakened} ถูกหักล้าง ${c.broken} รอผล ${c.pending}`}
                        />
                      )}

                      {total > 0 && (
                        <details className="sd-more sd-claims">
                          <summary>ข้อย่อยและหลักฐาน ({total} ข้อ)</summary>
                          <div className="sd-more-body">
                            {assumptions.length > 0 && (
                              <>
                                <h4 className="sd-h4">สิ่งที่ต้องเป็นจริง</h4>
                                <ClaimList
                                  items={assumptions}
                                  checks={nowMap}
                                  prevChecks={prevMap}
                                  className="pill-list"
                                  runDate={run.run_date}
                                />
                              </>
                            )}
                            {catalysts.length > 0 && (
                              <>
                                <h4 className="sd-h4">เหตุการณ์ที่จะช่วยพิสูจน์</h4>
                                <ClaimList
                                  items={catalysts}
                                  checks={nowMap}
                                  prevChecks={prevMap}
                                  className="pill-list catalysts"
                                  runDate={run.run_date}
                                />
                              </>
                            )}
                          </div>
                        </details>
                      )}

                      {scenarios && (scenarios.bull || scenarios.base || scenarios.bear) && (
                        <details className="sd-more">
                          <summary>ฉากทัศน์ราคา: กรณีดีสุด / ฐาน / แย่สุด</summary>
                          <div className="sd-more-body">
                            {runPrice != null && (
                              <ScenarioLadder
                                currentPrice={runPrice}
                                currency={stock.currency}
                                bear={scenarios.bear}
                                base={scenarios.base}
                                bull={scenarios.bull}
                              />
                            )}
                            <div className="scenarios">
                              {(["bull", "base", "bear"] as const).map((key) => {
                                const sc = scenarios[key];
                                if (!sc) return null;
                                return (
                                  <div key={key} className={`scenario ${key}`}>
                                    <div className="sc-name">
                                      {key === "bull"
                                        ? "กรณีดีสุด (bull)"
                                        : key === "base"
                                          ? "กรณีฐาน (base)"
                                          : "กรณีแย่สุด (bear)"}
                                    </div>
                                    {sc.target != null && (
                                      <div className="sc-target">
                                        {fmtPrice(sc.target)} {ccy}
                                      </div>
                                    )}
                                    {sc.probability != null && (
                                      <div className="sc-prob">โอกาสที่ทฤษฎีให้ {(sc.probability * 100).toFixed(0)}%</div>
                                    )}
                                    {sc.rationale && (
                                      <div className="sc-note">
                                        <InlineMarkdown text={sc.rationale} />
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </details>
                      )}
                    </div>
                  </article>
                );
              })}

              {/* รอบทบทวน: ข้อความรอบล่าสุด + ประวัติทุกรอบ */}
              {lastReview && (
                <div className="sd-review" id="review">
                  <div className="sd-block-head">
                    <h3 className="sd-h3">รอบทบทวน</h3>
                    <span className="sd-meta">ตรวจมาแล้ว {reviews.length} ครั้ง</span>
                  </div>
                  <p className="sd-note">
                    รอบทบทวน = ทุกสัปดาห์เอา<strong>รายงานฉบับเดิม</strong>
                    มาตรวจกับข่าวและราคาใหม่ ไม่ใช่รายงานฉบับใหม่
                  </p>
                  <article className="sd-review-card">
                    <header className="sd-review-top">
                      <span className="sd-stance" data-st={lastReview.stance}>
                        {STANCE_LABEL[lastReview.stance] ?? lastReview.stance}
                      </span>
                      <span className="sd-meta">
                        {fmtDate(lastReview.review_date)}
                        {lastReview.base_run_id != null && runDates.get(lastReview.base_run_id) && (
                          <> · ทบทวนรายงานฉบับ {fmtDate(runDates.get(lastReview.base_run_id)!)}</>
                        )}
                      </span>
                      {lastReview.price_move_pct != null && (
                        <span className="sd-meta">
                          ราคา {lastReview.price_move_pct > 0 ? "+" : lastReview.price_move_pct < 0 ? "−" : ""}
                          {Math.abs(lastReview.price_move_pct).toFixed(1)}% จากวันทำรายงานนั้น (ณ วันทบทวน)
                        </span>
                      )}
                    </header>
                    {lastReview.plan_status && PLAN_STATUS_LABEL[lastReview.plan_status] && (
                      <p className="sd-review-plan">
                        สถานะแผน: <strong>{PLAN_STATUS_LABEL[lastReview.plan_status]}</strong>
                      </p>
                    )}
                    {lastReview.action_md && lastReview.id !== latestRunReview?.id && (
                      <p className="sd-review-action">{lastReview.action_md}</p>
                    )}
                    <details className="sd-more">
                      <summary>อ่านผลทบทวนฉบับเต็ม</summary>
                      <div className="sd-more-body">
                        <Markdown text={lastReview.review_md} level={4} />
                      </div>
                    </details>
                    {lastReview.stance === "escalate" && lastReview.escalate_reason && (
                      <p className="sd-escalate">
                        <strong>เหตุผลที่ต้องวิเคราะห์ใหม่:</strong> {lastReview.escalate_reason}
                        {lastReview.resulting_run_id && (
                          <>
                            {" — "}
                            <Link href={`/stock/${stock.ticker}?run=${lastReview.resulting_run_id}`}>
                              ดูรายงานที่ทำใหม่
                            </Link>
                          </>
                        )}
                      </p>
                    )}
                    {lastReview.alternatives_md && (
                      <details className="sd-more">
                        <summary>ทางเลือกที่พิจารณาแล้วไม่เลือก</summary>
                        <div className="sd-more-body">
                          <Markdown text={lastReview.alternatives_md} level={4} />
                        </div>
                      </details>
                    )}
                    {lastReview.data_quality_md && (
                      <details className="sd-more">
                        <summary>ข้อมูลที่ยังสงสัยในรอบนี้</summary>
                        <div className="sd-more-body">
                          <Markdown text={lastReview.data_quality_md} level={4} />
                        </div>
                      </details>
                    )}
                  </article>

                  <details className="sd-more sd-hist">
                    <summary>ประวัติรอบทบทวนทั้งหมด ({reviews.length} ครั้ง)</summary>
                    <ol className="sd-hist-list">
                      {reviews.map((v) => (
                        <li key={v.id}>
                          <span className="sd-hist-date">{fmtDate(v.review_date)}</span>
                          <span className="sd-stance" data-st={v.stance}>
                            {STANCE_LABEL[v.stance] ?? v.stance}
                          </span>
                          {v.action_md && <span className="sd-hist-note">{v.action_md.split(" — ")[0]}</span>}
                        </li>
                      ))}
                    </ol>
                  </details>
                </div>
              )}
            </section>
          )}

          {/* ================= แผนสะสมแบบแบ่งไม้ (ของเดิม — กรอบการศึกษา ไม่ใช่คำสั่ง) ================= */}
          {hasPlan && (
            <section className="sd-sec" id="entry-plan" aria-labelledby="entry-plan-title">
              <SecHead
                id="entry-plan"
                eyebrow="กรอบสำหรับศึกษา"
                title="แผนสะสมแบบแบ่งไม้"
                desc={`ช่วงราคาที่รายงานฉบับ ${fmtDate(run.run_date)} มองว่าน่าสนใจ แบ่งเป็น ${entryPlan!.tranches!.length} ช่วง พร้อมเงื่อนไขและกรณีที่แผนใช้ไม่ได้`}
              />
              <p className="sd-notice">
                <Icon name="shield" size={18} />
                <span>
                  เป็นตัวอย่างวิธีคิดเพื่อการศึกษา <b>ไม่ใช่คำแนะนำหรือคำสั่งซื้อขาย</b> — สถานะแผนมาจากรอบทบทวนเท่านั้น ไม่ได้เดาจากราคา
                  และระบบไม่ส่งคำสั่งซื้อขายใดๆ
                </span>
              </p>
              <div className="sd-plan-box">
                {latestRunReview?.plan_status && PLAN_STATUS_LABEL[latestRunReview.plan_status] && (
                  <p className="sd-plan-status">
                    <span className="sd-plan" data-ps={plan}>
                      {PLAN_SHORT[plan] ?? plan}
                    </span>
                    <span>
                      {PLAN_STATUS_LABEL[latestRunReview.plan_status]} · ณ รอบทบทวน{" "}
                      {fmtDate(latestRunReview.review_date)}
                    </span>
                  </p>
                )}
                {showZone && <PlanZone tranches={tranches} info={zone} price={price} live={!!quote} />}
                {entryPlan!.stance_md && (
                  <div className="sd-read">
                    <Markdown text={entryPlan!.stance_md} level={3} />
                  </div>
                )}
                <ol className="sd-tranches">
                  {entryPlan!.tranches!.map((t) => (
                    <li key={t.level} className="sd-tranche">
                      <div className="sd-tr-top">
                        <span className="sd-tr-n">ไม้ {t.level}</span>
                        <span className="sd-tr-range">{t.price_range}</span>
                        {t.allocation && <span className="sd-tr-alloc">สัดส่วน {t.allocation}</span>}
                      </div>
                      {t.rationale && (
                        <p className="sd-tr-why">
                          <InlineMarkdown text={t.rationale} />
                        </p>
                      )}
                      {t.trigger && (
                        <p className="sd-tr-if">
                          <b>เงื่อนไข:</b> <InlineMarkdown text={t.trigger} />
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
                {entryPlan!.invalidation_md && (
                  <div className="sd-invalid">
                    <h3 className="sd-h4">กรณีที่แผนนี้ใช้ไม่ได้</h3>
                    <Markdown text={entryPlan!.invalidation_md} level={4} />
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ================= 3.6 งบการเงิน ================= */}
          {showFin && (
            <section className="sd-sec" id="financials" aria-labelledby="financials-title">
              <SecHead
                id="financials"
                eyebrow="ตัวเลขตามที่บริษัทรายงาน"
                title="ภาพรวมงบการเงิน"
                desc={`ข้อมูล ณ รายงานฉบับ ${fmtDate(run.run_date)} · ช่วงเวลาของตัวเลขดูจากหัวตารางแต่ละอัน`}
              />
              {(details!.stats?.length ?? 0) > 0 && (
                <div className="sd-block">
                  <h3 className="sd-h3">ตัวเลขสำคัญ ณ วันทำรายงาน</h3>
                  <NoteRail details={details!} />
                </div>
              )}
              <FinancialNote details={details!} />
            </section>
          )}

          {/* ================= 3.7 ที่เกี่ยวข้อง ================= */}
          {hasRelated && (
            <section className="sd-sec" id="related" aria-labelledby="related-title">
              <SecHead id="related" eyebrow="อ่านต่อ" title="Insight และบริษัทที่เกี่ยวข้อง" />
              <div className="sd-related">
                {relatedInsights.length > 0 && (
                  <div className="sd-block">
                    <h3 className="sd-h3">Insight ที่เกี่ยวกับ {stock.ticker}</h3>
                    <ul className="sd-ins">
                      {relatedInsights.map((h) => (
                        <li key={h.slug}>
                          <Link href={`/insights/${h.slug}`} className="sd-ins-a">
                            <span className="sd-ins-title">{h.title}</span>
                            {h.dek && <span className="sd-ins-dek">{h.dek}</span>}
                            <span className="sd-ins-meta">
                              {h.direction && DIRECTION_LABEL[h.direction] && (
                                <span>{DIRECTION_LABEL[h.direction]}</span>
                              )}
                              <span>{fmtDate(h.run_date)}</span>
                              {h.status && <span>{HINT_STATUS_LABEL[h.status] ?? h.status}</span>}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {relatedStocks.length > 0 && (
                  <div className="sd-block">
                    <h3 className="sd-h3">บริษัทกลุ่มเดียวกัน · {group.label}</h3>
                    <ul className="sd-peers">
                      {relatedStocks.map((s) => {
                        const v = s.latest_verdict ? VERDICT_META[s.latest_verdict] : null;
                        return (
                          <li key={s.ticker}>
                            <Link href={`/stock/${s.ticker}`} className="sd-peer">
                              <span className="sd-peer-tk">{s.ticker}</span>
                              <span className="sd-peer-name">{s.name}</span>
                              {v && (
                                <span className="sd-view sm" data-tone={v.tone}>
                                  {v.label}
                                </span>
                              )}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ================= 3.8 แหล่งข้อมูล ================= */}
          {(items.length > 0 || runs.length > 1) && (
            <section className="sd-sec" id="raw" aria-labelledby="raw-title">
              <SecHead
                id="raw"
                eyebrow="ตรวจต้นทางได้"
                title="แหล่งข้อมูลและความโปร่งใส"
                desc={
                  items.length > 0
                    ? `${items.length} แหล่งข่าว/เอกสารที่ใช้ทำรายงานฉบับนี้ · หลักฐานของแต่ละรอบทบทวนแนบลิงก์ไว้ใต้สมมติฐานแต่ละข้อ`
                    : undefined
                }
              />
              {items.length > 0 && (
                <ul className="sd-src">
                  {items.map((item) => (
                    <li key={item.id}>
                      {/* เนื้อหาของแต่ละแหล่งโหลดเมื่อเปิด — หัวรายการ + ลิงก์ต้นทางยังมากับหน้า */}
                      <LazyDetails
                        className="sd-src-item"
                        bodyClassName="sd-src-body"
                        src={`/api/stock/${encodeURIComponent(stock.ticker)}/content?run=${run.id}&part=item&id=${item.id}`}
                        summary={
                          <>
                            <span className="sd-src-title">{item.title}</span>
                            <span className="sd-src-meta">
                              {item.source && <span className="sd-src-from">จาก {item.source}</span>}
                              <span className="sd-src-cat">
                                <CategoryIcon category={item.category} />
                                {CATEGORY_LABELS[item.category] ?? item.category}
                              </span>
                              {item.published_at && <span>เผยแพร่ {item.published_at}</span>}
                              <span>ความสำคัญ {item.importance}/5</span>
                            </span>
                          </>
                        }
                        before={
                          item.url ? (
                            <p className="sd-src-link">
                              <a href={item.url} target="_blank" rel="noopener noreferrer">
                                เปิดต้นทาง ↗
                              </a>
                            </p>
                          ) : (
                            <p className="sd-src-link sd-meta">ไม่มีลิงก์ต้นทาง</p>
                          )
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
              {runs.length > 1 && (
                <div className="sd-block">
                  <h3 className="sd-h3">
                    รายงานทุกฉบับของ {stock.ticker} ({n(runs.length)} ฉบับ)
                  </h3>
                  <ul className="sd-runs">
                    {runs.map((r) => (
                      <li key={r.id}>
                        {r.id === selectedRunId ? (
                          <span aria-current="page">{fmtDate(r.run_date)} · กำลังดู</span>
                        ) : (
                          <Link
                            href={r.id === runs[0].id ? `/stock/${stock.ticker}` : `/stock/${stock.ticker}?run=${r.id}`}
                          >
                            {fmtDate(r.run_date)}
                            {r.id === runs[0].id ? " · ล่าสุด" : ""}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          <p className="sd-disclaimer">
            เนื้อหาทั้งหมดสร้างโดยทีม AI เพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุนหรือคำสั่งซื้อขาย · ความเห็นเป็นของวันที่ระบุ
            ราคาหลังจากนั้นไม่ใช่หลักฐานว่าถูกหรือผิด · <Link href="/methodology">วิธีวิจัยของเรา</Link>
          </p>
        </StockSections>
      )}
    </div>
  );
}
