import Link from "next/link";
import type { Metadata } from "next";
import type { TrackRecordSlimRow, TrackRecordHistoryRow } from "@/lib/db";
import { listTrackRecordSlim, listTrackRecordHistory, getTrackRecordPreviews } from "@/lib/cached";
import {
  tally,
  byConfidence,
  groupBy,
  isThesisClaim,
  outOf10,
  calibrationVerdict,
  MIN_RESOLVED,
  type Group,
  type Tally,
  type Status,
} from "@/lib/track-record";
import { feedGroup, outcomeOf, plainPreview, CLAIM_TYPE_SHORT, type FeedGroup } from "@/lib/track-claim";
import { segmentOf, segmentLabel } from "@/lib/segments";
import { fmtDate } from "@/lib/stock-price";
import { STATUS_META } from "@/components/home/status";
import ClaimFeed, { ALL_TAB, ALL_STOCKS, feedHref, type FeedTab } from "@/components/ClaimFeed";
import ClaimDialog from "@/components/ClaimDialog";
import "./track-record.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ผลงานย้อนหลัง | Tee Stock Research",
  description: "สมมติฐานที่เราตั้งไว้ ถูกตรวจด้วยหลักฐานใหม่ทุกสัปดาห์ — รวมทั้งข้อที่ยืนยันและข้อที่ไม่เป็นไปตามคาด",
};

/**
 * /track-record — ผลงานย้อนหลัง (docs/design-brief.md PAGE 5 · inbox 2026-11-30-redesign-all-pages ขั้น C)
 *
 * ลำดับ: หัวหน้า → ภาพรวม 6 ตัวเลข (ทั้งหมด / รู้ผลแล้ว / ยืนยัน / อ่อนลง / หักล้าง / รอผล ทุกตัวเห็นตัวหาร)
 * → อัตรายืนยันคิดอย่างไร (ตัวหาร ขอบเขต และ "ไม่ใช่โอกาสทำกำไร") → ผลสะสมรายสัปดาห์ (+ จำนวนบริษัทที่ทบทวน)
 * → แยกตามกลุ่มอุตสาหกรรม → สมมติฐานที่ไม่เป็นไปตามคาด → ทุกข้อที่ตรวจแล้ว (กรอง/แบ่งหน้าผ่าน URL) → ตารางละเอียด
 *
 * ตัวเลขทุกตัวมาจาก DB:
 *   สรุป/กลุ่ม/ตัวกรอง = listTrackRecordSlim (ผลล่าสุดของแต่ละข้อ) ชุดเดียวกับหน้าแรก /stocks /stock — สูตร lib/track-record.ts
 *   รายสัปดาห์ = listTrackRecordHistory (ทุกรอบ) ไล่ทับด้วยกฎ "ผลล่าสุด" เดียวกัน → สัปดาห์สุดท้าย = ตัวเลขสรุป
 *   ข้อที่รอผลไม่นับเป็นถูกหรือผิด · ความเสี่ยงที่เตือนไว้นับแยก (ความเสี่ยงที่ "ยืนยัน" = เรื่องร้ายเกิดจริง)
 * ความเบา: หน้าส่งแค่ข้อความย่อของการ์ดที่แสดง (getTrackRecordPreviews) · รายละเอียดเต็ม + ลิงก์หลักฐาน
 *   โหลดเมื่อกดเปิดจาก /api/track-record/[id] (components/ClaimDialog.tsx)
 */

const n = (v: number) => v.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");

const RESOLVED: Status[] = ["confirmed", "weakened", "broken"];
const ALL_STATUS: Status[] = ["confirmed", "weakened", "broken", "too-early"];

/** ลำดับชิปตัวกรอง — ข้อที่ไม่เป็นไปตามคาดขึ้นก่อน */
const FEED_TABS: (FeedTab & { key: FeedGroup | typeof ALL_TAB })[] = [
  { key: ALL_TAB, label: "ทั้งหมด" },
  { key: "wrong", label: "ถูกหักล้าง", tone: "bad" },
  { key: "weak", label: "อ่อนลง", tone: "warn" },
  { key: "risk-hit", label: "ความเสี่ยงที่กระทบหุ้น", tone: "bad" },
  { key: "right", label: "ยืนยันแล้ว", tone: "good" },
  { key: "risk-miss", label: "ความเสี่ยงที่ไม่กระทบ", tone: "good" },
  { key: "wait", label: "รอผล", tone: "unknown" },
];
const GROUP_RANK = new Map(FEED_TABS.map((t, i) => [t.key, i]));

/** การ์ดต่อหน้าในรายการ — แบ่งหน้าฝั่ง server */
const PAGE_SIZE = 24;
/** การ์ดต่อกลุ่มในส่วน "ไม่เป็นไปตามคาด" — ที่เหลือเปิดในรายการด้านล่าง (ลิงก์ไปแท็บนั้น) */
const MISS_PREVIEW = 4;

const VERDICT_LABEL: Record<string, string> = { bullish: "Bullish", neutral: "Neutral", bearish: "Bearish" };
const CLAIM_TYPE_LABEL: Record<string, string> = {
  assumption: "ข้อสมมุติ (assumption)",
  catalyst: "ปัจจัยกระตุ้น (catalyst)",
  risk: "ความเสี่ยงที่เตือนไว้ (risk)",
};

// ---------- ผลสะสมรายสัปดาห์ ----------

const DAY = 86_400_000;
const dayMs = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const thDay = (ms: number, withMonth = true) =>
  new Date(ms).toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", ...(withMonth ? { month: "short" } : {}) });

interface Week {
  start: string;
  end: string;
  label: string;
  tally: Tally;
  /** บริษัทที่มีรอบทบทวนในสัปดาห์นั้น */
  companies: number;
}

/**
 * ผลของสมมติฐานหลัก "ณ สิ้นแต่ละสัปดาห์" (จันทร์–อาทิตย์ ตามวันที่ของรอบทบทวน)
 * history เรียงจาก DB แล้ว (review_date → review_id ขึ้น, id ลง) → แถวหลังทับแถวก่อน = ผลล่าสุดตามกฎเดิม
 */
function weekly(history: TrackRecordHistoryRow[]): Week[] {
  const dated = history.filter((r) => r.review_date);
  if (dated.length === 0) return [];
  const first = dayMs(dated[0].review_date);
  const last = dayMs(dated[dated.length - 1].review_date);
  let start = first - ((new Date(first).getUTCDay() + 6) % 7) * DAY;
  const latest = new Map<number, { type: string; status: string }>();
  const weeks: Week[] = [];
  let i = 0;
  while (start <= last) {
    const end = start + 6 * DAY;
    const endIso = iso(end);
    const tickers = new Set<string>();
    for (; i < dated.length && dated[i].review_date.slice(0, 10) <= endIso; i++) {
      const r = dated[i];
      latest.set(r.claim_key, { type: r.claim_type, status: r.status });
      tickers.add(r.ticker);
    }
    const thesis = [...latest.values()]
      .filter((v) => isThesisClaim({ claim_type: v.type }))
      .map((v) => ({ claim_type: v.type, status: v.status, confidence: null }));
    const sameMonth = new Date(start).getUTCMonth() === new Date(end).getUTCMonth();
    weeks.push({
      start: iso(start),
      end: endIso,
      label: `${thDay(start, !sameMonth)}–${thDay(end)}`,
      tally: tally(thesis),
      companies: tickers.size,
    });
    start += 7 * DAY;
  }
  return weeks;
}

// ---------- ชิ้นส่วนภาพ ----------

/** แถบสถานะ (สีเต็ม = รู้ผลแล้ว · ลายขีด = รอผล) ความกว้างตาม scale (ค่าเริ่มต้น = ทั้งหมดของแถวนั้น) */
function StatusBar({ t, scale, label }: { t: Tally; scale?: number; label: string }) {
  const whole = scale ?? t.total;
  if (whole === 0) return null;
  return (
    <div
      className="rec-bar"
      role="img"
      aria-label={`${label}: ${ALL_STATUS.map((s) => `${STATUS_META[s].th} ${t.counts[s]}`).join(", ")}`}
    >
      <div className="rec-bar-fill" style={{ width: `${(t.total / whole) * 100}%` }}>
        {ALL_STATUS.map((s) =>
          t.counts[s] > 0 ? (
            <span key={s} className="rec-seg" data-s={STATUS_META[s].key} style={{ flexGrow: t.counts[s] }} />
          ) : null
        )}
      </div>
    </div>
  );
}

/** "ยืนยัน x/y · z%" — ตัวหารคือข้อที่รู้ผลแล้วเสมอ · รู้ผลน้อยกว่าเกณฑ์ติดดอกจัน */
function RateCell({ t }: { t: Tally }) {
  if (t.resolved === 0) return <span className="rec-faint">ยังไม่มีข้อที่รู้ผล</span>;
  const thin = t.resolved < MIN_RESOLVED;
  return (
    <span className={thin ? "rec-rate rec-thin" : "rec-rate"}>
      <b>
        {n(t.counts.confirmed)}/{n(t.resolved)}
      </b>{" "}
      <span>{pct(t.counts.confirmed, t.resolved)}</span>
      {thin && (
        <span className="rec-thin-mark" title={`รู้ผลไม่ถึง ${MIN_RESOLVED} ข้อ ยังอ่านเป็นแนวโน้มไม่ได้`}>
          *
        </span>
      )}
    </span>
  );
}

function GroupRows({ groups, firstCol, scale }: { groups: Group[]; firstCol: string; scale: number }) {
  return (
    <div className="rec-groups" role="table" aria-label={`ผลตรวจแยกตาม${firstCol}`}>
      <div className="rec-g-row rec-g-head" role="row">
        <span role="columnheader">{firstCol}</span>
        <span role="columnheader">สถานะ (ความยาวแถบ = จำนวนข้อ)</span>
        <span role="columnheader">รู้ผล / ทั้งหมด</span>
        <span role="columnheader">ยืนยัน / รู้ผล</span>
      </div>
      {groups.map((g) => (
        <div className="rec-g-row" role="row" key={g.label}>
          <span role="cell" className="rec-g-label">
            {g.label}
          </span>
          <span role="cell" className="rec-g-bar">
            <StatusBar t={g.tally} scale={scale} label={g.label} />
          </span>
          <span role="cell" className="rec-g-num">
            <span className="rec-g-k">รู้ผล </span>
            {n(g.tally.resolved)}/{n(g.tally.total)}
          </span>
          <span role="cell" className="rec-g-num">
            <span className="rec-g-k">ยืนยัน </span>
            <RateCell t={g.tally} />
          </span>
        </div>
      ))}
    </div>
  );
}

function Outcome({ r }: { r: TrackRecordSlimRow }) {
  const o = outcomeOf(r);
  return (
    <span className="rec-out" data-tone={o.tone}>
      {o.text}
    </span>
  );
}

type Preview = { believed: string; reason: string | null };

/** การ์ดในรายการทุกข้อ: บริษัท + ผล / สิ่งที่เคยเชื่อ (ย่อ) / ประเภท + วันตรวจ */
function ClaimCard({ r, p }: { r: TrackRecordSlimRow; p: Preview | undefined }) {
  const o = outcomeOf(r);
  return (
    <ClaimDialog
      id={r.id}
      ticker={r.ticker}
      outcome={o}
      typeLabel={CLAIM_TYPE_SHORT[r.claim_type] ?? r.claim_type}
      className="rec-card"
      face={
        <div className="rec-card-in" data-tone={o.tone}>
          <div className="rec-card-top">
            <span className="rec-tk">{r.ticker}</span>
            <Outcome r={r} />
          </div>
          <p className="rec-card-claim">{p ? plainPreview(p.believed, 170, p.believed.length >= 280) : "–"}</p>
          <div className="rec-card-foot">
            <span>{CLAIM_TYPE_SHORT[r.claim_type] ?? r.claim_type}</span>
            <span>ตรวจ {fmtDate(r.review_date)}</span>
          </div>
        </div>
      }
    />
  );
}

/** การ์ดในส่วน "ไม่เป็นไปตามคาด": เคยเชื่อว่า → หลักฐานใหม่บอกว่า (ย่อ) · เปิดดูหลักฐานเต็ม */
function MissCard({ r, p }: { r: TrackRecordSlimRow; p: Preview | undefined }) {
  const o = outcomeOf(r);
  return (
    <ClaimDialog
      id={r.id}
      ticker={r.ticker}
      outcome={o}
      typeLabel={CLAIM_TYPE_SHORT[r.claim_type] ?? r.claim_type}
      className="rec-miss"
      face={
        <div className="rec-miss-in" data-tone={o.tone}>
          <div className="rec-card-top">
            <span className="rec-tk">{r.ticker}</span>
            <span className="rec-miss-date">ตรวจ {fmtDate(r.review_date)}</span>
          </div>
          <p className="rec-miss-k">เคยเชื่อว่า</p>
          <p className="rec-miss-text">{p ? plainPreview(p.believed, 150, p.believed.length >= 280) : "–"}</p>
          {p?.reason && (
            <>
              <p className="rec-miss-k">หลักฐานใหม่บอกว่า</p>
              <p className="rec-miss-text">{plainPreview(p.reason, 150, p.reason.length >= 280)}</p>
            </>
          )}
          <span className="rec-miss-more">ดูหลักฐานและเหตุผลที่เปลี่ยน →</span>
        </div>
      }
    />
  );
}

type SearchParams = { tab?: string; stock?: string; page?: string };

export default async function TrackRecordPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const [rows, history] = await Promise.all([
    listTrackRecordSlim(),
    // รายสัปดาห์เป็นส่วนประกอบ — query นี้พังต้องไม่ทำให้ทั้งหน้าพัง (ส่วนนั้นหายไป)
    listTrackRecordHistory().catch(() => [] as TrackRecordHistoryRow[]),
  ]);
  const thesis = rows.filter(isThesisClaim);
  const risks = rows.filter((r) => !isThesisClaim(r));
  const T = tally(thesis);
  const riskT = tally(risks);
  const pending = T.counts["too-early"];

  const dates = rows.map((r) => r.review_date).filter(Boolean).sort();
  // เริ่มเก็บผล = รอบทบทวนแรกสุด (รวมข้อที่ถูกทบทวนซ้ำภายหลัง) — วันเดียวกับแถวแรกของตารางรายสัปดาห์
  const firstReview = [history.find((r) => r.review_date)?.review_date, dates[0]].filter(Boolean).sort()[0] as string;
  const lastReview = dates[dates.length - 1];
  const spanDays = firstReview && lastReview ? Math.round((dayMs(lastReview) - dayMs(firstReview)) / DAY) : null;
  const companies = new Set(rows.map((r) => r.ticker)).size;

  const byGroup = new Map<FeedGroup, TrackRecordSlimRow[]>();
  for (const r of rows) byGroup.set(feedGroup(r), [...(byGroup.get(feedGroup(r)) ?? []), r]);
  const newestFirst = (a: TrackRecordSlimRow, b: TrackRecordSlimRow) =>
    b.review_date.localeCompare(a.review_date) || a.ticker.localeCompare(b.ticker);
  const wrong = [...(byGroup.get("wrong") ?? [])].sort(newestFirst);
  const weak = [...(byGroup.get("weak") ?? [])].sort(newestFirst);
  const riskHitN = byGroup.get("risk-hit")?.length ?? 0;

  // แท็บ "ทั้งหมด" = รอบตรวจใหม่สุดก่อน (ข้อที่ไม่เป็นไปตามคาดยกขึ้นไปแสดงแล้วในส่วนก่อนหน้า ไม่ซ้ำที่หัวรายการ)
  const feed = [...rows].sort(
    (a, b) => newestFirst(a, b) || (GROUP_RANK.get(feedGroup(a)) ?? 99) - (GROUP_RANK.get(feedGroup(b)) ?? 99)
  );

  // ---- ตัวกรอง + หน้า (จาก URL — ค่าที่ไม่รู้จักตกเป็นค่าเริ่มต้น) ----
  const tab = FEED_TABS.some((t) => t.key === sp.tab) ? sp.tab! : ALL_TAB;
  const tickerSet = new Set(rows.map((r) => r.ticker));
  const stock = sp.stock && tickerSet.has(sp.stock.toUpperCase()) ? sp.stock.toUpperCase() : ALL_STOCKS;
  const inTab = (r: TrackRecordSlimRow) => tab === ALL_TAB || feedGroup(r) === tab;
  const inStock = (r: TrackRecordSlimRow) => stock === ALL_STOCKS || r.ticker === stock;
  const counts = new Map<string, number>();
  for (const r of feed) {
    if (!inStock(r)) continue;
    counts.set(feedGroup(r), (counts.get(feedGroup(r)) ?? 0) + 1);
    counts.set(ALL_TAB, (counts.get(ALL_TAB) ?? 0) + 1);
  }
  const tickerCounts = new Map<string, number>();
  for (const r of feed) tickerCounts.set(r.ticker, (tickerCounts.get(r.ticker) ?? 0) + (inTab(r) ? 1 : 0));
  const tickers = [...tickerCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const filtered = feed.filter((r) => inTab(r) && inStock(r));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageNo = Math.min(pages, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const pageRows = filtered.slice((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE);

  // ข้อความย่อเฉพาะการ์ดที่แสดง — รายละเอียดเต็มโหลดเมื่อกดเปิด
  const shownWrong = wrong.slice(0, MISS_PREVIEW);
  const shownWeak = weak.slice(0, MISS_PREVIEW);
  const previews = await getTrackRecordPreviews([...shownWrong, ...shownWeak, ...pageRows].map((r) => r.id)).catch(() => []);
  const pv = new Map(previews.map((p) => [Number(p.id), p]));

  const weeks = weekly(history);
  const weekMax = Math.max(1, ...weeks.map((w) => w.tally.total));
  const segments = groupBy(thesis, (r) => segmentLabel(segmentOf(r.sector)));
  const segMax = Math.max(1, ...segments.map((g) => g.tally.total));
  const calib = calibrationVerdict(thesis);
  const enough = T.confirmRate != null && T.resolved >= MIN_RESOLVED;

  const toc = [
    ["summary", "ภาพรวม"],
    ["method", "วิธีคำนวณ"],
    ...(weeks.length > 0 ? [["weekly", "รายสัปดาห์"]] : []),
    ...(segments.length > 0 ? [["industry", "ตามกลุ่มอุตสาหกรรม"]] : []),
    ["misses", "ไม่เป็นไปตามคาด"],
    ["claims", "ทุกข้อที่ตรวจแล้ว"],
  ];

  return (
    <div className="rec">
      <header className="rec-hero">
        <h1 className="rec-title">ผลงานย้อนหลัง</h1>
        <p className="rec-lede">
          สมมติฐานที่เราตั้งไว้ถูกนำมาตรวจด้วยหลักฐานใหม่ทุกสัปดาห์ หน้านี้รวมทั้งข้อที่ยืนยันแล้ว และข้อที่ไม่เป็นไปตามคาด
        </p>
        {rows.length > 0 && (
          <dl className="rec-meta">
            <div>
              <dt>ข้อมูล ณ รอบทบทวน</dt>
              <dd>{fmtDate(lastReview)}</dd>
            </div>
            <div>
              <dt>เริ่มเก็บผล</dt>
              <dd>{fmtDate(firstReview)}</dd>
            </div>
            <div>
              <dt>บริษัท</dt>
              <dd>{n(companies)}</dd>
            </div>
          </dl>
        )}
      </header>

      {rows.length === 0 ? (
        <p className="rec-empty-page">ยังไม่มีผลตรวจ — ต้องทบทวนหุ้นอย่างน้อย 1 รอบก่อนจึงจะมีตัวเลขให้สรุป</p>
      ) : (
        <>
          <nav className="rec-toc" aria-label="หัวข้อในหน้านี้">
            <ul>
              {toc.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`}>{label}</a>
                </li>
              ))}
            </ul>
          </nav>

          {/* ---------- ภาพรวม ---------- */}
          <section className="rec-sec" id="summary" aria-labelledby="summary-h">
            <div className="rec-head">
              <p className="rec-eyebrow">ภาพรวม</p>
              <h2 id="summary-h" className="rec-h2">
                สมมติฐานหลัก {n(T.total)} ข้อ ตรวจแล้วเป็นอย่างไร
              </h2>
              <p className="rec-head-desc">
                นับผลตัดสินล่าสุดของแต่ละข้อ · สมมติฐานหลัก = ข้อสมมุติและปัจจัยกระตุ้นในรายงานของ {n(companies)} บริษัท
              </p>
            </div>

            <div className="rec-board">
              <dl className="rec-metrics">
                <div className="rec-m" data-k="total">
                  <dt>สมมติฐานหลักทั้งหมด</dt>
                  <dd className="rec-m-n">{n(T.total)}</dd>
                  <dd className="rec-m-of">= รู้ผลแล้ว + รอผล</dd>
                </div>
                <div className="rec-m" data-k="resolved">
                  <dt>รู้ผลแล้ว</dt>
                  <dd className="rec-m-n">{n(T.resolved)}</dd>
                  <dd className="rec-m-of">
                    จาก {n(T.total)} · {pct(T.resolved, T.total)}
                  </dd>
                </div>
                {RESOLVED.map((s) => (
                  <div className="rec-m" data-k={STATUS_META[s].key} key={s}>
                    <dt>
                      <span className="rec-sw" data-s={STATUS_META[s].key} aria-hidden="true" />
                      {STATUS_META[s].th} <small>{STATUS_META[s].en}</small>
                    </dt>
                    <dd className="rec-m-n">{n(T.counts[s])}</dd>
                    <dd className="rec-m-of">
                      จาก {n(T.resolved)} ที่รู้ผล · {pct(T.counts[s], T.resolved)}
                    </dd>
                  </div>
                ))}
                <div className="rec-m" data-k="pending">
                  <dt>
                    <span className="rec-sw" data-s="pending" aria-hidden="true" />
                    {STATUS_META["too-early"].th} <small>{STATUS_META["too-early"].en}</small>
                  </dt>
                  <dd className="rec-m-n">{n(pending)}</dd>
                  <dd className="rec-m-of">
                    จาก {n(T.total)} · ไม่นับถูก/ผิด
                  </dd>
                </div>
              </dl>

              {T.total > 0 && (
                <figure className="rec-split">
                  <figcaption className="u-sr">สัดส่วนสถานะของสมมติฐานหลักทั้งหมด</figcaption>
                  <div className="rec-split-labels" aria-hidden="true">
                    {T.resolved > 0 && (
                      <span data-zone="resolved" style={{ flexGrow: T.resolved }}>
                        รู้ผลแล้ว
                      </span>
                    )}
                    {pending > 0 && (
                      <span data-zone="pending" style={{ flexGrow: pending }}>
                        รอผล
                      </span>
                    )}
                  </div>
                  <StatusBar t={T} label="สมมติฐานหลักทั้งหมด" />
                </figure>
              )}

              <p className="rec-risk-note">
                ความเสี่ยงที่เตือนไว้ {n(riskT.total)} ข้อ นับแยก ไม่รวมในตัวเลขข้างบน — ความเสี่ยงที่ &ldquo;ยืนยัน&rdquo;
                คือเรื่องร้ายที่เกิดจริง ไม่ใช่ข้อสรุปที่ถูก · ที่กระทบหุ้นแล้ว{" "}
                <Link href={feedHref("risk-hit", ALL_STOCKS)}>{n(riskHitN)} ข้อ</Link> · รอผล {n(riskT.counts["too-early"])} ข้อ
              </p>
            </div>
          </section>

          {/* ---------- วิธีคำนวณ ---------- */}
          <section className="rec-sec" id="method" aria-labelledby="method-h">
            <div className="rec-head">
              <p className="rec-eyebrow">วิธีคำนวณ</p>
              <h2 id="method-h" className="rec-h2">
                อัตรายืนยันคิดอย่างไร
              </h2>
            </div>

            <div className="rec-method">
              <div className="rec-eq-box">
                <p className="rec-eq" aria-label={`ยืนยันแล้ว ${T.counts.confirmed} หารด้วย รู้ผลแล้ว ${T.resolved}`}>
                  <span className="rec-eq-term" data-s="confirmed">
                    <b>{n(T.counts.confirmed)}</b>
                    <small>ยืนยันแล้ว</small>
                  </span>
                  <span className="rec-eq-op" aria-hidden="true">
                    ÷
                  </span>
                  <span className="rec-eq-term">
                    <b>{n(T.resolved)}</b>
                    <small>รู้ผลแล้ว</small>
                  </span>
                  {T.confirmRate != null && (
                    <>
                      <span className="rec-eq-op" aria-hidden="true">
                        =
                      </span>
                      <span className="rec-eq-term">
                        <b>{pct(T.counts.confirmed, T.resolved)}</b>
                        <small>อัตรายืนยัน</small>
                      </span>
                    </>
                  )}
                </p>
                {enough ? (
                  <p className="rec-eq-read">
                    อ่านว่า <b>{outOf10(T.confirmRate!)} ใน 10</b> ของสมมติฐานหลักที่รู้ผลแล้ว ได้รับการยืนยันจากหลักฐาน
                  </p>
                ) : (
                  <p className="rec-eq-read">รู้ผลแล้วไม่ถึง {MIN_RESOLVED} ข้อ — ยังเร็วเกินไปที่จะสรุปเป็นสัดส่วน</p>
                )}
                <p className="rec-caution">
                  <b>ไม่ใช่โอกาสทำกำไร</b> ตัวเลขนี้วัดว่าข้อสรุปในรายงานตรงกับหลักฐานที่ตามมาแค่ไหน
                  ไม่ได้แปลว่าลงทุนตามรายงานแล้วจะได้กำไร {T.confirmRate != null ? pct(T.counts.confirmed, T.resolved) : ""}{" "}
                  ของครั้ง และไม่ใช่การคาดราคาหุ้น
                </p>
              </div>

              <ul className="rec-rules">
                <li>
                  <b>ตัวหารคือข้อที่รู้ผลแล้วเท่านั้น</b>
                  <span>ข้อที่ยังรอผล {n(pending)} ข้อไม่นับว่าถูกหรือผิด จนกว่าจะมีหลักฐานมาตัดสิน</span>
                </li>
                <li>
                  <b>ขอบเขต: สมมติฐานหลัก</b>
                  <span>ข้อสมมุติและปัจจัยกระตุ้นของทุกรายงาน ไม่รวมความเสี่ยงที่เตือนไว้ {n(riskT.total)} ข้อ</span>
                </li>
                <li>
                  <b>ใช้ผลตัดสินล่าสุดของแต่ละข้อ</b>
                  <span>ข้อที่ถูกทบทวนหลายรอบนับครั้งเดียว ตามผลรอบล่าสุด</span>
                </li>
                <li>
                  <b>ตัดสินด้วยหลักฐาน ไม่ใช่ราคา</b>
                  <span>ผู้ตรวจใช้ข่าว งบ และเอกสารใหม่ที่มีลิงก์อ้างอิง ราคาหุ้นไม่ใช่หลักฐานว่าข้อสรุปถูกหรือผิด</span>
                </li>
                <li>
                  <b>ช่วงเก็บข้อมูลยังสั้น</b>
                  <span>
                    เริ่มเก็บผลเมื่อ {fmtDate(firstReview)}
                    {spanDays != null && ` (${n(spanDays)} วัน)`} ข้อที่รู้ผลเร็วมักเป็นเรื่องใกล้ตัวที่ตัดสินง่าย
                    สัดส่วนช่วงแรกจึงอาจสูงกว่าระยะยาว
                  </span>
                </li>
                <li>
                  <b>ความมั่นใจที่ประกาศในรายงาน เชื่อได้ไหม</b>
                  <span>
                    <span className="rec-calib" data-tone={calib.tone}>
                      {calib.answer}
                    </span>{" "}
                    · {calib.detail}
                  </span>
                </li>
              </ul>
            </div>
          </section>

          {/* ---------- รายสัปดาห์ ---------- */}
          {weeks.length > 0 && (
            <section className="rec-sec" id="weekly" aria-labelledby="weekly-h">
              <div className="rec-head">
                <p className="rec-eyebrow">ตามช่วงเวลา</p>
                <h2 id="weekly-h" className="rec-h2">
                  ผลสะสม ณ สิ้นแต่ละสัปดาห์
                </h2>
                <p className="rec-head-desc">
                  สมมติฐานหลักที่ถูกตรวจแล้วถึงสัปดาห์นั้น พร้อมผลล่าสุด ณ ตอนนั้น · ความยาวแถบ = จำนวนข้อ ·
                  ทบทวน = จำนวนบริษัทที่มีรอบทบทวนในสัปดาห์
                </p>
              </div>
              <div className="rec-groups rec-weeks" role="table" aria-label="ผลสะสมรายสัปดาห์">
                <div className="rec-g-row rec-g-head" role="row">
                  <span role="columnheader">สัปดาห์</span>
                  <span role="columnheader">สถานะสะสม</span>
                  <span role="columnheader">ทบทวน</span>
                  <span role="columnheader">ยืนยัน / รู้ผล</span>
                </div>
                {weeks.map((w) => (
                  <div className="rec-g-row" role="row" key={w.start}>
                    <span role="cell" className="rec-g-label">
                      {w.label}
                    </span>
                    <span role="cell" className="rec-g-bar">
                      <StatusBar t={w.tally} scale={weekMax} label={`สะสมถึง ${w.label}`} />
                    </span>
                    <span role="cell" className="rec-g-num">
                      <span className="rec-g-k">ทบทวน </span>
                      {w.companies > 0 ? `${n(w.companies)} บริษัท` : "–"}
                    </span>
                    <span role="cell" className="rec-g-num">
                      <span className="rec-g-k">ยืนยัน </span>
                      <RateCell t={w.tally} />
                    </span>
                  </div>
                ))}
              </div>
              <Legend />
            </section>
          )}

          {/* ---------- กลุ่มอุตสาหกรรม ---------- */}
          {segments.length > 0 && (
            <section className="rec-sec" id="industry" aria-labelledby="industry-h">
              <div className="rec-head">
                <p className="rec-eyebrow">ตามกลุ่มอุตสาหกรรม</p>
                <h2 id="industry-h" className="rec-h2">
                  แต่ละกลุ่มได้รับการยืนยันแค่ไหน
                </h2>
                <p className="rec-head-desc">
                  เรียงจากกลุ่มที่รู้ผลมากสุด · ติด * = รู้ผลไม่ถึง {MIN_RESOLVED} ข้อ ยังอ่านเป็นแนวโน้มไม่ได้
                </p>
              </div>
              <GroupRows groups={segments} firstCol="กลุ่ม" scale={segMax} />
              <Legend />
            </section>
          )}

          {/* ---------- ไม่เป็นไปตามคาด ---------- */}
          <section className="rec-sec" id="misses" aria-labelledby="misses-h">
            <div className="rec-head">
              <p className="rec-eyebrow">เรียนรู้จากข้อที่พลาด</p>
              <h2 id="misses-h" className="rec-h2">
                สมมติฐานที่ไม่เป็นไปตามคาด
              </h2>
              <p className="rec-head-desc">
                สิ่งที่เคยเชื่อ หลักฐานใหม่ที่พบ และเหตุผลที่ผลเปลี่ยน — กดการ์ดเพื่อดูลิงก์หลักฐานและข้อความเดิมในรายงาน
              </p>
            </div>
            <div className="rec-miss-cols">
              {(
                [
                  ["wrong", "broken", wrong, shownWrong],
                  ["weak", "weakened", weak, shownWeak],
                ] as const
              ).map(([key, s, all, shown]) => (
                <div className="rec-miss-col" key={key}>
                  <h3 className="rec-h3">
                    <span className="ui-status" data-s={STATUS_META[s].key}>
                      {STATUS_META[s].th}
                    </span>
                    <span className="rec-h3-n">
                      {n(all.length)} จาก {n(T.resolved)} ที่รู้ผล
                    </span>
                  </h3>
                  <p className="rec-miss-def">{STATUS_META[s].desc}</p>
                  {shown.length === 0 ? (
                    <p className="rec-empty">ยังไม่มีข้อในกลุ่มนี้</p>
                  ) : (
                    <div className="rec-miss-list">
                      {shown.map((r) => (
                        <MissCard key={r.id} r={r} p={pv.get(r.id)} />
                      ))}
                    </div>
                  )}
                  {all.length > shown.length && (
                    <Link className="rec-link" href={feedHref(key, ALL_STOCKS)}>
                      ดูทั้งหมด {n(all.length)} ข้อ →
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* ---------- ทุกข้อ ---------- */}
          <section className="rec-sec" id="claims" aria-labelledby="claims-h">
            <div className="rec-head">
              <p className="rec-eyebrow">รายการทั้งหมด</p>
              <h2 id="claims-h" className="rec-h2">
                ทุกข้อที่ตรวจแล้ว
              </h2>
              <p className="rec-head-desc">
                รวมความเสี่ยงที่เตือนไว้ด้วย ({n(rows.length)} ข้อ) · กรองตามผลหรือบริษัท แล้วกดการ์ดเพื่อดูหลักฐาน
              </p>
            </div>
            <ClaimFeed tabs={FEED_TABS} counts={counts} tickers={tickers} tab={tab} stock={stock} page={pageNo} pageSize={PAGE_SIZE}>
              {pageRows.map((r) => (
                <ClaimCard key={r.id} r={r} p={pv.get(r.id)} />
              ))}
            </ClaimFeed>
          </section>

          <details className="rec-tables">
            <summary>ตารางละเอียด: แยกตามความมั่นใจ ประเภท และมุมมองของรายงาน</summary>
            <div className="rec-tables-body">
              <h3 className="rec-h3">ความมั่นใจที่ประกาศ เทียบกับผลจริง</h3>
              <p className="rec-head-desc">ถ้าความมั่นใจเชื่อได้ อัตรายืนยันควรสูงขึ้นจากแถวบนลงแถวล่าง</p>
              <GroupRows groups={byConfidence(thesis)} firstCol="ความมั่นใจ" scale={Math.max(1, T.total)} />

              <h3 className="rec-h3">แยกตามประเภท</h3>
              <p className="rec-head-desc">
                แถวความเสี่ยง: &ldquo;ยืนยัน&rdquo; = เรื่องที่เตือนไว้เกิดจริง จึงไม่ใช่ความแม่นของข้อสรุป
              </p>
              <GroupRows
                groups={groupBy(rows, (r) => CLAIM_TYPE_LABEL[r.claim_type] ?? r.claim_type)}
                firstCol="ประเภท"
                scale={Math.max(1, ...groupBy(rows, (r) => r.claim_type).map((g) => g.tally.total))}
              />

              <h3 className="rec-h3">แยกตามมุมมองของรายงานตอนตั้งสมมติฐาน</h3>
              <GroupRows
                groups={groupBy(thesis, (r) => (r.verdict ? VERDICT_LABEL[r.verdict] ?? r.verdict : "ไม่ระบุ"))}
                firstCol="มุมมอง"
                scale={Math.max(1, T.total)}
              />
              <Legend />
            </div>
          </details>

          <p className="rec-disclaimer">
            เนื้อหาทั้งหมดสร้างโดยทีม AI เพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุนหรือคำสั่งซื้อขาย · ผลตรวจในอดีตไม่ได้รับประกันผลในอนาคต ·{" "}
            <Link href="/methodology">วิธีวิจัยของเรา</Link>
          </p>
        </>
      )}
    </div>
  );
}

/** คำอธิบายสีของแถบ — ทุกภาพมีป้าย */
function Legend() {
  return (
    <ul className="rec-legend" aria-label="ความหมายของสีในแถบ">
      {ALL_STATUS.map((s) => (
        <li key={s}>
          <span className="rec-sw" data-s={STATUS_META[s].key} aria-hidden="true" />
          {STATUS_META[s].th}
        </li>
      ))}
    </ul>
  );
}
