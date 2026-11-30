"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import GlossaryText from "@/components/GlossaryText";
import { insightSummary } from "@/components/home/insight-summary";
import { SEGMENTS, segmentLabel } from "@/lib/segments";
import type { HintSummary } from "@/lib/db";
import { isActiveHint } from "@/lib/hint-status";
import {
  INSIGHT_DIRECTION,
  INSIGHT_MAGNITUDE,
  INSIGHT_STATUS,
  STATUS_ORDER,
  updatedOf,
  monthOf,
  fmtMonth,
} from "@/lib/insight-meta";
import { fmtDate } from "@/lib/stock-price";

/**
 * คลัง Industry Insights (docs/design-brief.md PAGE 6 · inbox 2026-11-30-redesign-all-pages ขั้น C)
 * ค้นหา + ตัวกรอง (มุมมอง / สถานะ / เดือนที่รายงาน / กลุ่มอุตสาหกรรม) + เรียง (ค่าเริ่มต้น "อัปเดตล่าสุด")
 * ตัวกรองอยู่ใน URL (?q= &dir= &status= &month= &seg= &sort=) — กดย้อนกลับจากรายงานแล้วได้มุมเดิม แชร์ลิงก์ได้
 * เรื่องที่ปิดแล้ว (เกิดขึ้นครบ / ถูกหักล้าง) แยกไว้ท้ายหน้าเสมอ ยังเปิดอ่านย้อนหลังได้
 *
 * การ์ด (ภาษาเดียวกับการ์ด insight หน้าแรก): ป้ายมุมมอง + กลุ่ม → หัวข้อ → ประเด็นหลัก 1 ประโยค
 * (ตัดจาก dek ตรงตัว · ศัพท์กดดูคำอธิบายได้) → หุ้นที่เกี่ยวข้อง / ผลกระทบ x/100 / วันที่รายงาน / ทบทวนล่าสุด / สถานะ
 * ฝั่ง client ได้แค่คอลัมน์ย่อ (HintSummary) — เนื้อหาเต็มอยู่หน้า /insights/[slug]
 */

export type HintWithSegments = HintSummary & { segments: string[]; tickers: string[] };

export interface InsightFilters {
  q: string;
  dir: string | null;
  status: string | null;
  month: string | null;
  seg: string | null;
  sort: string | null;
}

const SORTS: { v: string; label: string }[] = [
  { v: "updated", label: "อัปเดตล่าสุดก่อน" },
  { v: "impact", label: "ผลกระทบมากสุดก่อน" },
  { v: "newest", label: "รายงานใหม่สุดก่อน" },
  { v: "oldest", label: "รายงานเก่าสุดก่อน" },
  { v: "title", label: "ชื่อเรื่อง ก–ฮ" },
];
const DEFAULT_SORT = "updated";

// แบ่ง 3 ระดับตาม impact_score (1–100) — เฉพาะตอนเรียงตามผลกระทบ (ช่วงตาม .claude/agents/hint-analyst.md)
const IMPACT_TIERS: [string, (score: number) => boolean][] = [
  ["กระทบวงกว้างที่สุด (85–100)", (s) => s >= 85],
  ["กระทบสูง (60–84)", (s) => s >= 60 && s < 85],
  ["กระทบปานกลางหรือจำกัด (ต่ำกว่า 60)", (s) => s < 60],
];

const scoreOf = (h: HintSummary) => h.impact_score ?? 0;

function groupByImpact(list: HintWithSegments[]): [string, HintWithSegments[]][] {
  const groups: [string, HintWithSegments[]][] = IMPACT_TIERS.map(([label]) => [label, []]);
  for (const h of list) {
    const idx = IMPACT_TIERS.findIndex(([, test]) => test(scoreOf(h)));
    groups[idx === -1 ? groups.length - 1 : idx][1].push(h);
  }
  return groups.filter(([, l]) => l.length > 0);
}

function InsightCard({ h }: { h: HintWithSegments }) {
  const dir = h.direction ? INSIGHT_DIRECTION[h.direction] : undefined;
  const status = h.status ?? "active";
  const summary = insightSummary(h.dek);
  return (
    <li>
      <article className="ins-card" data-closed={isActiveHint(status) ? undefined : ""}>
        <p className="ins-cat">
          {dir && (
            <span className="ins-dir" data-tone={dir.tone}>
              {dir.label}
            </span>
          )}
          <span>{h.segments.map(segmentLabel).join(" · ")}</span>
        </p>
        <h3 className="ins-card-title">
          <Link href={`/insights/${h.slug}`}>{h.title}</Link>
        </h3>
        {summary && <GlossaryText text={summary} className="ins-card-dek" />}
        <dl className="ins-card-meta">
          {h.tickers.length > 0 && (
            <div className={h.tickers.length > 3 ? "ins-wide" : undefined}>
              <dt>หุ้นที่เกี่ยวข้อง</dt>
              <dd>{h.tickers.join(", ")}</dd>
            </div>
          )}
          {h.impact_score != null && (
            <div>
              <dt>ผลกระทบ</dt>
              <dd>
                {h.magnitude && INSIGHT_MAGNITUDE[h.magnitude] ? `${INSIGHT_MAGNITUDE[h.magnitude]} · ` : null}
                {h.impact_score}
                <span className="ins-of">/100</span>
              </dd>
            </div>
          )}
          <div>
            <dt>วันที่รายงาน</dt>
            <dd>{fmtDate(h.run_date)}</dd>
          </div>
          <div>
            <dt>ทบทวนล่าสุด</dt>
            <dd>{h.last_checked_on ? fmtDate(h.last_checked_on) : "ยังไม่ได้ทบทวน"}</dd>
          </div>
        </dl>
        <p className="ins-card-foot">
          <span className="ins-status" data-st={status}>
            {INSIGHT_STATUS[status]?.label ?? status}
          </span>
          <span className="ins-more" aria-hidden="true">
            อ่านรายงาน
            <Icon name="arrow-right" size={14} />
          </span>
        </p>
      </article>
    </li>
  );
}

function Grid({ list }: { list: HintWithSegments[] }) {
  return (
    <ul className="ins-grid">
      {list.map((h) => (
        <InsightCard key={h.slug} h={h} />
      ))}
    </ul>
  );
}

const pick = (v: string | null, keys: string[]) => (v && keys.includes(v) ? v : null);

export default function InsightsBrowser({ hints, initial }: { hints: HintWithSegments[]; initial: InsightFilters }) {
  const months = useMemo(() => [...new Set(hints.map((h) => monthOf(h.run_date)))].sort().reverse(), [hints]);
  const statuses = useMemo(
    () => STATUS_ORDER.filter((s) => hints.some((h) => (h.status ?? "active") === s)),
    [hints]
  );

  const [query, setQuery] = useState(initial.q);
  const [dir, setDir] = useState<string | null>(pick(initial.dir, Object.keys(INSIGHT_DIRECTION)));
  const [status, setStatus] = useState<string | null>(pick(initial.status, STATUS_ORDER));
  const [month, setMonth] = useState<string | null>(pick(initial.month, months));
  const [seg, setSeg] = useState<string | null>(pick(initial.seg, SEGMENTS.map((s) => s.key)));
  const [sort, setSort] = useState<string>(pick(initial.sort, SORTS.map((s) => s.v)) ?? DEFAULT_SORT);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const set = (k: string, v: string | null) => (v ? p.set(k, v) : p.delete(k));
    set("q", query.trim() || null);
    set("dir", dir);
    set("status", status);
    set("month", month);
    set("seg", seg);
    set("sort", sort === DEFAULT_SORT ? null : sort);
    const qs = p.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", next);
  }, [query, dir, status, month, seg, sort]);

  const q = query.trim().toLowerCase();
  // ทุกตัวกรองยกเว้นกลุ่ม — ตัวเลขบนชิปกลุ่มนับจากชุดนี้ (เห็นทันทีว่ากดแล้วเหลือกี่เรื่อง)
  const matched = useMemo(
    () =>
      hints.filter(
        (h) =>
          (!dir || h.direction === dir) &&
          (!status || (h.status ?? "active") === status) &&
          (!month || monthOf(h.run_date) === month) &&
          (!q ||
            h.title.toLowerCase().includes(q) ||
            (h.dek ?? "").toLowerCase().includes(q) ||
            h.tickers.some((t) => t.toLowerCase().includes(q)) ||
            h.segments.some((s) => segmentLabel(s).toLowerCase().includes(q)))
      ),
    [hints, dir, status, month, q]
  );

  // ลำดับชิปกลุ่มยึดจำนวนทั้งหมด (ไม่สลับที่ใต้นิ้วเมื่อเปลี่ยนตัวกรอง) · โชว์เฉพาะกลุ่มที่มีเรื่องจริง
  const segOrder = useMemo(() => {
    const total: Record<string, number> = {};
    for (const h of hints) for (const s of h.segments) total[s] = (total[s] ?? 0) + 1;
    return SEGMENTS.map((s) => s.key)
      .filter((k) => total[k])
      .sort((a, b) => total[b] - total[a]);
  }, [hints]);
  const segCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const h of matched) for (const s of h.segments) c[s] = (c[s] ?? 0) + 1;
    return c;
  }, [matched]);

  const { active, closed } = useMemo(() => {
    const list = seg ? matched.filter((h) => h.segments.includes(seg)) : matched;
    const sorted = [...list];
    const byUpdated = (a: HintWithSegments, b: HintWithSegments) =>
      updatedOf(b).date.localeCompare(updatedOf(a).date) || b.run_date.localeCompare(a.run_date) || b.id - a.id;
    if (sort === "newest") sorted.sort((a, b) => b.run_date.localeCompare(a.run_date) || b.id - a.id);
    else if (sort === "oldest") sorted.sort((a, b) => a.run_date.localeCompare(b.run_date) || a.id - b.id);
    else if (sort === "title") sorted.sort((a, b) => a.title.localeCompare(b.title, "th"));
    else if (sort === "impact") sorted.sort((a, b) => scoreOf(b) - scoreOf(a) || b.run_date.localeCompare(a.run_date));
    else sorted.sort(byUpdated);
    return {
      active: sorted.filter((h) => isActiveHint(h.status)),
      closed: sorted.filter((h) => !isActiveHint(h.status)),
    };
  }, [matched, seg, sort]);

  const shown = active.length + closed.length;
  const filtered = !!(q || dir || status || month || seg);
  const reset = () => {
    setQuery("");
    setDir(null);
    setStatus(null);
    setMonth(null);
    setSeg(null);
  };

  return (
    <section className="ins-browse" aria-label="รายการ Insights">
      <div className="ins-tools">
        <div className="ins-search">
          <label htmlFor="insight-search" className="u-sr">
            ค้นหา insight
          </label>
          <span className="ins-search-ico" aria-hidden="true">
            <Icon name="search" size={18} />
          </span>
          <input
            type="search"
            id="insight-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาหัวข้อหรือชื่อย่อหุ้น"
            autoComplete="off"
          />
          {query && (
            <button type="button" className="ins-search-x" onClick={() => setQuery("")} aria-label="ล้างคำค้น">
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
        <label className="ins-field">
          <span>มุมมอง</span>
          <select value={dir ?? ""} onChange={(e) => setDir(e.target.value || null)}>
            <option value="">ทั้งหมด</option>
            {Object.entries(INSIGHT_DIRECTION).map(([k, d]) => (
              <option key={k} value={k}>
                {d.label} ({hints.filter((h) => h.direction === k).length})
              </option>
            ))}
          </select>
        </label>
        <label className="ins-field">
          <span>สถานะ</span>
          <select value={status ?? ""} onChange={(e) => setStatus(e.target.value || null)}>
            <option value="">ทั้งหมด</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {INSIGHT_STATUS[s].label} ({hints.filter((h) => (h.status ?? "active") === s).length})
              </option>
            ))}
          </select>
        </label>
        <label className="ins-field">
          <span>เดือนที่รายงาน</span>
          <select value={month ?? ""} onChange={(e) => setMonth(e.target.value || null)}>
            <option value="">ทุกเดือน</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {fmtMonth(m)} ({hints.filter((h) => monthOf(h.run_date) === m).length})
              </option>
            ))}
          </select>
        </label>
        <label className="ins-field">
          <span>เรียงตาม</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORTS.map((o) => (
              <option key={o.v} value={o.v}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="ins-chips" role="group" aria-label="กรองตามกลุ่มอุตสาหกรรม">
        <button type="button" className="ins-chip" aria-pressed={seg == null} onClick={() => setSeg(null)}>
          ทุกกลุ่ม<span className="ins-chip-n">{matched.length}</span>
        </button>
        {segOrder
          .filter((k) => segCounts[k] || k === seg)
          .map((k) => (
            <button
              key={k}
              type="button"
              className="ins-chip"
              aria-pressed={seg === k}
              onClick={() => setSeg(seg === k ? null : k)}
            >
              {segmentLabel(k)}
              <span className="ins-chip-n">{segCounts[k] ?? 0}</span>
            </button>
          ))}
      </div>

      <div className="ins-bar">
        <p className="ins-count" aria-live="polite">
          <span>
            แสดง <b>{shown}</b> จาก {hints.length} เรื่อง
          </span>
          {filtered && (
            <button type="button" className="ins-reset" onClick={reset}>
              ล้างตัวกรอง
            </button>
          )}
        </p>
        <details className="ins-legend">
          <summary>
            <Icon name="book" size={16} />
            วิธีอ่านการ์ด
          </summary>
          <div className="ins-legend-body">
            <ul>
              {Object.values(INSIGHT_DIRECTION).map((d) => (
                <li key={d.label}>
                  <span className="ins-dir" data-tone={d.tone}>
                    {d.label}
                  </span>
                  <span>{d.desc}</span>
                </li>
              ))}
              <li>
                <span className="ins-legend-k">
                  ผลกระทบ <b>x</b>/100
                </span>
                <span>
                  ทีมประเมินว่าประเด็นกระทบกว้างและชัดเจนแค่ไหน (ขอบเขต ขนาดเป็นตัวเงิน เกิดขึ้นจริงแล้วหรือยัง) ใช้จัดลำดับเรื่อง
                  ไม่ใช่โอกาสทำกำไร
                </span>
              </li>
              {statuses.map((s) => (
                <li key={s}>
                  <span className="ins-status" data-st={s}>
                    {INSIGHT_STATUS[s].label}
                  </span>
                  <span>{INSIGHT_STATUS[s].desc}</span>
                </li>
              ))}
              <li>
                <span className="ins-legend-k">รายงาน / ทบทวน</span>
                <span>วันที่รายงาน = วันที่เขียนรายงานฉบับนี้ · ทบทวนล่าสุด = วันที่ทีมตรวจสถานะด้วยหลักฐานใหม่ครั้งล่าสุด</span>
              </li>
            </ul>
          </div>
        </details>
      </div>

      {shown === 0 ? (
        <div className="ins-none">
          <p>ไม่พบ insight ที่ตรงกับตัวกรองนี้</p>
          <button type="button" className="ui-btn ui-btn-ghost" onClick={reset}>
            ล้างตัวกรอง
          </button>
        </div>
      ) : (
        <>
          {active.length > 0 &&
            (sort === "impact" ? (
              groupByImpact(active).map(([label, group]) => (
                <section key={label} className="ins-group">
                  <h2 className="ins-group-title">
                    {label} <span className="ins-group-n">{group.length} เรื่อง</span>
                  </h2>
                  <Grid list={group} />
                </section>
              ))
            ) : (
              <section className="ins-group">
                <h2 className="ins-group-title">
                  ยังมีผลอยู่ <span className="ins-group-n">{active.length} เรื่อง</span>
                </h2>
                <Grid list={active} />
              </section>
            ))}

          {closed.length > 0 && (
            <section className="ins-group ins-group-closed">
              <h2 className="ins-group-title">
                ปิดแล้ว <span className="ins-group-n">{closed.length} เรื่อง</span>
              </h2>
              <p className="ins-group-note">ทบทวนแล้วว่าเกิดขึ้นครบ หรือถูกหักล้างแล้ว — เก็บไว้อ่านย้อนหลัง</p>
              <Grid list={closed} />
            </section>
          )}
        </>
      )}
    </section>
  );
}
