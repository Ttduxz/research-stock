"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import WatchButton from "@/components/WatchButton";
import Icon from "@/components/Icon";
import type { SectorGroup } from "@/lib/sectors";
import { STATUS_META, VERDICT_META, VERDICT_CAVEAT } from "@/components/home/status";

/** ข้อมูลหนึ่งแถวของ /stocks — ฝั่ง server (app/stocks/page.tsx) เตรียมให้แล้ว */
export interface ExploreStock {
  ticker: string;
  name: string;
  /** key ของกลุ่มจาก lib/sectors.ts */
  group: string;
  groupLabel: string;
  verdict: string | null;
  /** ราคาสด (lib/quote.ts) ถ้าดึงทัน ไม่งั้นราคา ณ รอบทบทวน/รายงานล่าสุด */
  price: number | null;
  /** รหัสสกุลเงินอย่างเดียว (currencyCode) */
  currency: string;
  /** % เปลี่ยนแปลงวันนี้ — มีเฉพาะราคาสด */
  move: number | null;
  /** "18 ก.ย." เมื่อไม่มีราคาสด (ราคาจาก DB ณ วันนั้น) */
  priceAsOf: string | null;
  /** 'YYYY-MM-DD' งานล่าสุด (รายงานหรือรอบทบทวน แล้วแต่อันไหนใหม่กว่า) — ใช้เรียง */
  updated: string | null;
  updatedLabel: string | null;
  /** ชนิดของงานล่าสุด — ป้ายแยก "รายงาน" / "ทบทวน" เสมอ */
  updatedKind: "report" | "review" | null;
  watched: boolean;
  /** ผลตรวจล่าสุดของสมมติฐานหลัก — null = ยังไม่มีรอบทบทวน */
  checks: { confirmed: number; weakened: number; broken: number; pending: number } | null;
}

/** ตัวกรองตั้งต้นจาก URL */
export interface ExploreFilters {
  q: string;
  group: string | null;
  view: string | null;
  status: string | null;
  sort: string | null;
}

const VIEW_OPTS: { v: string; label: string }[] = [
  { v: "bullish", label: "Bullish" },
  { v: "neutral", label: "Neutral" },
  { v: "bearish", label: "Bearish" },
  { v: "none", label: "ยังไม่มีรายงาน" },
];

const STATUS_OPTS: { v: string; label: string }[] = [
  { v: "confirmed", label: "มีข้อที่ยืนยันแล้ว" },
  { v: "weakened", label: "มีข้อที่อ่อนลง" },
  { v: "broken", label: "มีข้อที่ถูกหักล้าง" },
  { v: "pending", label: "มีข้อที่รอผล" },
  { v: "unreviewed", label: "ยังไม่มีรอบทบทวน" },
];

const SORT_OPTS: { v: string; label: string }[] = [
  { v: "ticker", label: "ชื่อย่อ A–Z" },
  { v: "name", label: "ชื่อบริษัท A–Z" },
  { v: "updated", label: "อัปเดตล่าสุดก่อน" },
  { v: "move-desc", label: "ราคาวันนี้ ขึ้นมากสุดก่อน" },
  { v: "move-asc", label: "ราคาวันนี้ ลงมากสุดก่อน" },
  { v: "checks", label: "จำนวนสมมติฐานมากสุดก่อน" },
];

const DEFAULT_SORT = "ticker";
const pick = (v: string | null, opts: { v: string }[]) => (v && opts.some((o) => o.v === v) ? v : null);

const viewOf = (s: ExploreStock) => (s.verdict ? (VERDICT_META[s.verdict] ? s.verdict : "neutral") : "none");
const totalOf = (s: ExploreStock) =>
  s.checks ? s.checks.confirmed + s.checks.weakened + s.checks.broken + s.checks.pending : 0;

function matchStatus(s: ExploreStock, st: string) {
  const c = s.checks;
  if (st === "unreviewed") return !c;
  if (!c) return false;
  return (c[st as keyof typeof c] ?? 0) > 0;
}

/**
 * สำรวจหุ้น (docs/design-brief.md PAGE 2): ค้นหา + ตัวกรอง (มุมมอง / ผลตรวจ / กลุ่ม) + เรียง → ตารางหุ้น
 * จอ ≤1000px ตารางเดียวกันแสดงเป็นการ์ด (CSS ใน app/stocks/stocks.css) ไม่ต้องเลื่อนแนวนอน
 * ทั้งแถวกดไปหน้าหุ้นได้ (ลิงก์ที่ชื่อบริษัทขยายเต็มแถว) · ดาวติดตามอยู่นอกลิงก์
 */
export default function StockBrowser({
  stocks,
  groups,
  canWatch,
  initial,
  hasChecks,
}: {
  stocks: ExploreStock[];
  groups: SectorGroup[];
  /** มีอีเมลใน session + ระบบติดตามใช้ได้ — ไม่งั้นไม่แสดงดาว (กดแล้วบันทึกไม่ได้) */
  canWatch: boolean;
  initial: ExploreFilters;
  /** มีข้อมูลผลตรวจในระบบ — ไม่มีก็ไม่แสดงตัวกรองผลตรวจ */
  hasChecks: boolean;
}) {
  const [query, setQuery] = useState(initial.q);
  const [group, setGroup] = useState<string | null>(
    initial.group && groups.some((g) => g.key === initial.group) ? initial.group : null
  );
  const [view, setView] = useState<string | null>(pick(initial.view, VIEW_OPTS));
  const [status, setStatus] = useState<string | null>(hasChecks ? pick(initial.status, STATUS_OPTS) : null);
  const [sort, setSort] = useState<string>(pick(initial.sort, SORT_OPTS) ?? DEFAULT_SORT);

  // ตัวกรองอยู่ใน URL — กดย้อนกลับจากหน้าหุ้นแล้วได้มุมเดิม · แชร์ลิงก์ได้
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const set = (k: string, v: string | null) => (v ? p.set(k, v) : p.delete(k));
    set("q", query.trim() || null);
    set("group", group);
    set("view", view);
    set("status", status);
    set("sort", sort === DEFAULT_SORT ? null : sort);
    const qs = p.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", next);
  }, [query, group, view, status, sort]);

  const q = query.trim().toLowerCase();
  // ทุกตัวกรองยกเว้นกลุ่ม — ตัวเลขบนชิปกลุ่มนับจากชุดนี้ (เห็นทันทีว่าเหลือกลุ่มไหนบ้าง)
  const matched = useMemo(
    () =>
      stocks.filter(
        (s) =>
          (!q || s.ticker.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)) &&
          (!view || viewOf(s) === view) &&
          (!status || matchStatus(s, status))
      ),
    [stocks, q, view, status]
  );
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of matched) m.set(s.group, (m.get(s.group) ?? 0) + 1);
    return m;
  }, [matched]);

  const shown = useMemo(() => {
    const list = group ? matched.filter((s) => s.group === group) : [...matched];
    const byTk = (a: ExploreStock, b: ExploreStock) => a.ticker.localeCompare(b.ticker);
    const moveKey = (s: ExploreStock, dir: 1 | -1) => (s.move == null ? Infinity : -dir * s.move);
    switch (sort) {
      case "name":
        return list.sort((a, b) => a.name.localeCompare(b.name, "en") || byTk(a, b));
      case "updated":
        return list.sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? "") || byTk(a, b));
      case "move-desc":
        return list.sort((a, b) => moveKey(a, 1) - moveKey(b, 1) || byTk(a, b));
      case "move-asc":
        return list.sort((a, b) => moveKey(a, -1) - moveKey(b, -1) || byTk(a, b));
      case "checks":
        return list.sort((a, b) => totalOf(b) - totalOf(a) || byTk(a, b));
      default:
        return list.sort(byTk);
    }
  }, [matched, group, sort]);

  const filtered = !!(q || group || view || status);
  const reset = () => {
    setQuery("");
    setGroup(null);
    setView(null);
    setStatus(null);
  };

  return (
    <section className="xs-browse" aria-label="รายชื่อหุ้น">
      <div className="xs-tools">
        <div className="xs-search">
          <label htmlFor="stock-search" className="u-sr">
            ค้นหาหุ้น
          </label>
          <span className="xs-search-ico" aria-hidden="true">
            <Icon name="search" size={18} />
          </span>
          <input
            type="search"
            id="stock-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาชื่อบริษัทหรือชื่อย่อ เช่น NVDA"
            autoComplete="off"
          />
          {query && (
            <button type="button" className="xs-search-x" onClick={() => setQuery("")} aria-label="ล้างคำค้น">
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
        <label className="xs-field">
          <span>มุมมอง</span>
          <select value={view ?? ""} onChange={(e) => setView(e.target.value || null)}>
            <option value="">ทั้งหมด</option>
            {VIEW_OPTS.map((o) => (
              <option key={o.v} value={o.v}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {hasChecks && (
          <label className="xs-field">
            <span>ผลตรวจสมมติฐาน</span>
            <select value={status ?? ""} onChange={(e) => setStatus(e.target.value || null)}>
              <option value="">ทั้งหมด</option>
              {STATUS_OPTS.map((o) => (
                <option key={o.v} value={o.v}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="xs-field">
          <span>เรียงตาม</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORT_OPTS.map((o) => (
              <option key={o.v} value={o.v}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="xs-chips" role="group" aria-label="กรองตามกลุ่มอุตสาหกรรม">
        <button type="button" className="xs-chip" aria-pressed={group == null} onClick={() => setGroup(null)}>
          ทุกกลุ่ม<span className="xs-chip-n">{matched.length}</span>
        </button>
        {groups
          .filter((g) => counts.get(g.key) || g.key === group)
          .map((g) => (
            <button
              key={g.key}
              type="button"
              className="xs-chip"
              aria-pressed={group === g.key}
              onClick={() => setGroup(group === g.key ? null : g.key)}
            >
              {g.label}
              <span className="xs-chip-n">{counts.get(g.key) ?? 0}</span>
            </button>
          ))}
      </div>

      <div className="xs-bar">
        <p className="xs-count" aria-live="polite">
          <span>
            แสดง <b>{shown.length.toLocaleString("en-US")}</b> จาก {stocks.length.toLocaleString("en-US")} บริษัท
          </span>
          {filtered && (
            <button type="button" className="xs-reset" onClick={reset}>
              ล้างตัวกรอง
            </button>
          )}
        </p>
        <Legend hasChecks={hasChecks} />
      </div>

      {shown.length === 0 ? (
        <div className="xs-none">
          <p>ไม่พบบริษัทที่ตรงกับตัวกรองนี้</p>
          <div className="xs-none-act">
            <button type="button" className="ui-btn ui-btn-ghost" onClick={reset}>
              ล้างตัวกรอง
            </button>
            {q && (
              <Link className="ui-btn ui-btn-primary" href={`/request?ticker=${encodeURIComponent(query.trim().toUpperCase())}`}>
                ขอให้วิเคราะห์ {query.trim().toUpperCase().slice(0, 12)}
              </Link>
            )}
          </div>
        </div>
      ) : (
        <table className="xs-table" data-watch={canWatch ? "" : undefined}>
          <caption className="u-sr">
            รายชื่อหุ้นที่ติดตาม: ราคา การเปลี่ยนแปลงวันนี้ มุมมองของรายงาน ผลตรวจสมมติฐานหลัก และวันที่อัปเดต
          </caption>
          <thead>
            <tr>
              <th scope="col">บริษัท</th>
              <th scope="col" className="num">
                ราคาล่าสุด
              </th>
              <th scope="col" className="num">
                วันนี้
              </th>
              <th scope="col">มุมมอง</th>
              <th scope="col" className="num xs-th-s" data-s="confirmed">
                ยืนยัน
              </th>
              <th scope="col" className="num xs-th-s" data-s="weakened">
                อ่อนลง
              </th>
              <th scope="col" className="num xs-th-s" data-s="invalidated">
                หักล้าง
              </th>
              <th scope="col" className="num" title="ข้อที่มีผลตรวจแล้ว / สมมติฐานหลักทั้งหมด">
                ตัดสินแล้ว
              </th>
              <th scope="col">อัปเดต</th>
              {canWatch && (
                <th scope="col">
                  <span className="u-sr">ติดตาม</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <Row key={s.ticker} s={s} canWatch={canWatch} />
            ))}
          </tbody>
        </table>
      )}
      <p className="xs-fine">
        {VERDICT_CAVEAT} · ผลตรวจนับเฉพาะสมมติฐานหลัก จากผลตัดสินล่าสุดของแต่ละข้อ
      </p>
    </section>
  );
}

/** วิธีอ่านตาราง — เปิด/ปิดด้วยคลิกหรือคีย์บอร์ด (details/summary) ไม่พึ่ง hover */
function Legend({ hasChecks }: { hasChecks: boolean }) {
  return (
    <details className="xs-legend">
      <summary>
        <Icon name="book" size={16} />
        วิธีอ่านตาราง
      </summary>
      <div className="xs-legend-body">
        <div>
          <p className="xs-legend-h">มุมมองของรายงาน</p>
          <ul>
            {Object.values(VERDICT_META).map((v) => (
              <li key={v.label}>
                <span className="xs-view" data-tone={v.tone}>
                  {v.label}
                </span>
                <span>{v.desc}</span>
              </li>
            ))}
          </ul>
        </div>
        {hasChecks && (
          <div>
            <p className="xs-legend-h">ผลตรวจสมมติฐานหลัก</p>
            <ul>
              {Object.values(STATUS_META).map((m) => (
                <li key={m.key}>
                  <span className="ui-status" data-s={m.key}>
                    {m.th}
                  </span>
                  <span>{m.desc}</span>
                </li>
              ))}
              <li>
                <b className="xs-legend-k">ตัดสินแล้ว</b>
                <span>จำนวนข้อที่มีผลตรวจแล้ว / สมมติฐานหลักทั้งหมดของบริษัท ข้อที่เหลือคือรอผล</span>
              </li>
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}

function Move({ v }: { v: number }) {
  // ราคาสดบางตัวมาทศนิยม 3 ตำแหน่ง — ตัดเหลือ 1 · ทิศดูจากค่าที่ปัดแล้ว ไม่ให้เกิด "−0.0%"
  const m = Math.round(v * 10) / 10;
  const dir = m > 0 ? "up" : m < 0 ? "down" : "flat";
  return (
    <span className="xs-move" data-dir={dir}>
      <span aria-hidden="true">{dir === "up" ? "▲" : dir === "down" ? "▼" : "•"}</span>
      {m > 0 ? "+" : m < 0 ? "−" : ""}
      {Math.abs(m).toFixed(1)}%
    </span>
  );
}

function Row({ s, canWatch }: { s: ExploreStock; canWatch: boolean }) {
  const v = s.verdict ? (VERDICT_META[s.verdict] ?? VERDICT_META.neutral) : null;
  const c = s.checks;
  const decided = c ? c.confirmed + c.weakened + c.broken : 0;
  const total = totalOf(s);
  const Count = ({ n, k, label }: { n: number; k: string; label: string }) => (
    <td className="num xs-c" data-s={k} data-zero={n === 0 ? "" : undefined}>
      <span className="xs-ml">{label}</span>
      <b>{n}</b>
    </td>
  );
  return (
    <tr className="xs-row">
      <td className="xs-td-co">
        <Link href={`/stock/${s.ticker}`} className="xs-co">
          <span className="xs-tk">{s.ticker}</span>
          <span className="xs-name">
            {s.name}
          </span>
          <span className="xs-grp">{s.groupLabel}</span>
        </Link>
      </td>
      <td className="num xs-px">
        {s.price != null ? (
          <>
            <span className="xs-price">
              {s.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              {s.currency && <span className="xs-ccy">{s.currency}</span>}
            </span>
            {s.priceAsOf && <span className="xs-sub">ณ {s.priceAsOf}</span>}
          </>
        ) : (
          <span className="xs-faint">ยังไม่มีราคา</span>
        )}
      </td>
      <td className="num xs-mv">
        {s.move != null ? (
          <>
            <span className="xs-ml">วันนี้</span>
            <Move v={s.move} />
          </>
        ) : (
          <span className="xs-faint" title="ไม่มีราคาสด จึงไม่มี % วันนี้">
            –
          </span>
        )}
      </td>
      <td className="xs-vw">
        {v ? (
          <span className="xs-view" data-tone={v.tone} title={`${v.label}: ${v.desc}`}>
            {v.label}
          </span>
        ) : (
          <span className="xs-faint">ยังไม่มีรายงาน</span>
        )}
      </td>
      {c ? (
        <>
          <Count n={c.confirmed} k="confirmed" label="ยืนยัน" />
          <Count n={c.weakened} k="weakened" label="อ่อนลง" />
          <Count n={c.broken} k="invalidated" label="หักล้าง" />
          <td className="num xs-c xs-dec" title={`ตัดสินแล้ว ${decided} จาก ${total} ข้อ · รอผล ${c.pending}`}>
            <span className="xs-ml">ตัดสินแล้ว</span>
            <b>{decided}</b>
            <span className="xs-of">/{total}</span>
          </td>
        </>
      ) : (
        <td colSpan={4} className="xs-nochk">
          <span className="xs-faint">ยังไม่มีรอบทบทวน</span>
        </td>
      )}
      <td className="xs-upd">
        {s.updatedLabel ? (
          <>
            <span className="xs-upd-k">{s.updatedKind === "review" ? "ทบทวน" : "รายงาน"}</span>
            <span className="xs-upd-d">{s.updatedLabel}</span>
          </>
        ) : (
          <span className="xs-faint">–</span>
        )}
      </td>
      {canWatch && (
        <td className="xs-star">
          <WatchButton ticker={s.ticker} watching={s.watched} compact />
        </td>
      )}
    </tr>
  );
}
