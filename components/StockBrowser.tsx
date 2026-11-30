"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import WatchButton from "@/components/WatchButton";
import Icon from "@/components/Icon";
import type { SectorGroup } from "@/lib/sectors";
import ScoreStrip, { type Tally4 } from "@/components/ScoreStrip";

/** ข้อมูลที่ตารางหน้าแรกใช้ — ฝั่ง server (app/page.tsx) เตรียมให้แล้ว */
export interface HomeStock {
  ticker: string;
  name: string;
  /** key ของกลุ่มจาก lib/sectors.ts */
  group: string;
  verdict: string | null;
  /** ราคาสด (lib/quote.ts) ถ้าดึงทัน ไม่งั้นราคา ณ รอบทบทวน/รายงานล่าสุด */
  price: number | null;
  /** รหัสสกุลเงินอย่างเดียว (currencyCode) */
  currency: string;
  /** % เปลี่ยนแปลงวันนี้ — มีเฉพาะราคาสด */
  move: number | null;
  /** "ราคา ณ 18 ก.ย." เมื่อไม่มีราคาสด */
  asOf: string | null;
  watched: boolean;
  /** ผลตรวจล่าสุดของข้อสมมุติทุกข้อของหุ้นตัวนี้ — null = ยังไม่มีรอบทบทวน */
  tally: Tally4 | null;
}

const VERDICT: Record<string, { label: string; cls: string }> = {
  bullish: { label: "Bullish", cls: "up" },
  bearish: { label: "Bearish", cls: "dn" },
  neutral: { label: "Neutral", cls: "" },
};

/**
 * หน้าแรก (design v2 "ใบคะแนน"): ค้นหา + แท็บกลุ่ม + ตารางหุ้นตารางเดียว
 * แต่ละแถวมี "แถบผลตรวจ" — ขีดละหนึ่งข้อสมมุติ เรียง ยืนยัน → อ่อนลง → พัง → ยังบอกไม่ได้ (เทา)
 * กรองฝั่ง client ทั้งหมด (รายชื่อไม่กี่สิบตัว)
 */
export default function StockBrowser({
  stocks,
  groups,
  canWatch,
  initialQuery = "",
}: {
  stocks: HomeStock[];
  /** คำค้นตั้งต้น — มาจาก ?q= ของ /stocks (ช่องค้นหาในเมนูหลักส่งมา) */
  initialQuery?: string;
  groups: SectorGroup[];
  /** มีอีเมลใน session + ระบบติดตามใช้ได้ — ไม่งั้นไม่แสดงดาว (กดแล้วบันทึกไม่ได้) */
  canWatch: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [group, setGroup] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const matched = useMemo(
    () => (q ? stocks.filter((s) => s.ticker.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)) : stocks),
    [stocks, q]
  );
  // ตัวเลขบนแท็บนับจากผลค้นหา — พิมพ์ค้นแล้วเห็นทันทีว่าเหลือกลุ่มไหนบ้าง
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of matched) m.set(s.group, (m.get(s.group) ?? 0) + 1);
    return m;
  }, [matched]);
  const shown = group ? matched.filter((s) => s.group === group) : matched;

  return (
    <>
      <div className="st-tools">
        <div className="stock-search st-search">
          <span className="ss-ico">
            <Icon name="search" size={18} />
          </span>
          <input
            type="text"
            id="stock-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหา ticker หรือชื่อบริษัท"
            aria-label="ค้นหาหุ้น"
          />
          {query && (
            <button type="button" className="stock-search-clear" onClick={() => setQuery("")}>
              ล้าง
            </button>
          )}
        </div>
      </div>

      <div className="hm-chips st-tabs" role="group" aria-label="กรองตามกลุ่มอุตสาหกรรม">
        <button type="button" className={`hm-chip${group == null ? " on" : ""}`} aria-pressed={group == null} onClick={() => setGroup(null)}>
          ทั้งหมด<span className="hm-chip-n">{matched.length}</span>
        </button>
        {groups
          .filter((g) => counts.get(g.key))
          .map((g) => (
            <button
              key={g.key}
              type="button"
              className={`hm-chip${group === g.key ? " on" : ""}`}
              aria-pressed={group === g.key}
              onClick={() => setGroup(group === g.key ? null : g.key)}
            >
              {g.label}
              <span className="hm-chip-n">{counts.get(g.key)}</span>
            </button>
          ))}
      </div>

      {shown.length === 0 ? (
        <div className="empty-state">
          ไม่พบหุ้นที่ตรงกับคำค้น &quot;{query}&quot;
          {q && (
            <div className="empty-request">
              <Link href={`/request?ticker=${encodeURIComponent(query.trim().toUpperCase())}`}>
                ขอให้วิเคราะห์ {query.trim().toUpperCase()}
              </Link>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="st-head" aria-hidden="true">
            <span>หุ้น</span>
            <span className="r">ราคา</span>
            <span className="r">วันนี้</span>
            <span>มุมมอง</span>
            <span>ผลตรวจข้อสมมุติ</span>
            <span className="r">ยืนยัน / อ่อนลง / พัง</span>
          </div>
          <ul className="st-list">
            {shown.map((s) => (
              <Row key={s.ticker} s={s} canWatch={canWatch} />
            ))}
          </ul>
          <p className="st-note">
            แถบผลตรวจ: หนึ่งขีดคือหนึ่งข้อสมมุติของหุ้นตัวนั้น เรียงยืนยัน อ่อนลง พัง แล้วตามด้วยข้อที่ยังบอกไม่ได้ (สีเทา)
          </p>
        </>
      )}
    </>
  );
}


function Row({ s, canWatch }: { s: HomeStock; canWatch: boolean }) {
  // ราคาสดบางตัวมาทศนิยม 3 ตำแหน่ง — ตัดเหลือ 1 · ทิศดูจากค่าที่ปัดแล้ว ไม่ให้เกิด "−0.0%"
  const m = s.move != null ? Math.round(s.move * 10) / 10 : null;
  const v = s.verdict ? (VERDICT[s.verdict] ?? VERDICT.neutral) : null;
  const t = s.tally;
  const summary = t
    ? `ผลตรวจ: ยืนยัน ${t.confirmed} อ่อนลง ${t.weakened} พัง ${t.broken} ยังบอกไม่ได้ ${t.early}`
    : "ยังไม่มีรอบทบทวน";
  return (
    <li className="st-item">
      <Link href={`/stock/${s.ticker}`} className="st-row" aria-label={`${s.ticker} ${s.name} ${summary}`}>
        <span className="st-name">
          <span className="st-tk">{s.ticker}</span>
          <span className="st-co" title={s.name}>
            {s.name}
          </span>
        </span>
        <span className="st-px">
          {s.price != null ? (
            <>
              {s.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              {s.currency && <span className="st-ccy">{s.currency}</span>}
            </>
          ) : (
            <span className="st-faint">ยังไม่มีราคา</span>
          )}
        </span>
        <span className="st-mv">
          {m != null ? (
            <span className={m > 0 ? "up" : m < 0 ? "dn" : ""} title="เปลี่ยนแปลงวันนี้">
              {m > 0 ? "+" : m < 0 ? "−" : ""}
              {Math.abs(m).toFixed(1)}%
            </span>
          ) : (
            s.asOf && <span className="st-faint">{s.asOf}</span>
          )}
        </span>
        <span className={`st-v ${v?.cls ?? ""}`}>{v ? v.label : <span className="st-faint">ยังไม่มีรายงาน</span>}</span>
        <span className="st-chk">{t ? <ScoreStrip t={t} /> : <span className="st-faint">ยังไม่มีรอบทบทวน</span>}</span>
        <span className="st-rec">
          {t ? (
            <>
              <b>{t.confirmed}</b> / {t.weakened} / {t.broken}
            </>
          ) : (
            "–"
          )}
        </span>
      </Link>
      {canWatch && (
        <div className="st-star">
          <WatchButton ticker={s.ticker} watching={s.watched} compact />
        </div>
      )}
    </li>
  );
}
