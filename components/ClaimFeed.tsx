import Link from "next/link";
import AutoSubmitSelect from "@/components/AutoSubmitSelect";

export interface FeedTab {
  key: string;
  label: string;
  /** สีจุดหน้าชิป — good/warn/bad/unknown (ไม่ใช้ emoji ในชื่อแท็บแล้ว ผู้ใช้อยากให้ดูเป็นงานวิจัย) */
  tone?: string;
}

/** แท็บพิเศษที่ไม่กรองตามผล */
export const ALL_TAB = "all";
/** ค่าตัวกรองหุ้นที่ไม่กรอง */
export const ALL_STOCKS = "all";

/** URL ของรายการตามตัวกรอง — ค่าเริ่มต้นไม่ใส่ใน URL (ลิงก์สั้น + หน้าแรกของรายการ = /track-record เฉยๆ) */
export function feedHref(tab: string, stock: string, page = 1): string {
  const q = new URLSearchParams();
  if (tab !== ALL_TAB) q.set("tab", tab);
  if (stock !== ALL_STOCKS) q.set("stock", stock);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return `/track-record${s ? `?${s}` : ""}#claims`;
}

/**
 * ตัวกรอง + แบ่งหน้าของรายการ "เคยบอกว่าถ้า → จะส่งผล / ตอนนี้ เพราะ → ส่งผลให้" ในหน้า /track-record
 *
 * 2026-11-30 (inbox redesign-all-pages ขั้น B): เดิม render การ์ดทุกข้อ (~1,700 ใบ พร้อม dialog) แล้วซ่อนด้วย JS
 * → HTML ~21MB · ตอนนี้กรอง/แบ่งหน้าฝั่ง server ผ่าน URL (?tab= &stock= &page=) ส่งมาเฉพาะการ์ดของหน้านั้น
 * ใช้ได้แม้ปิด JS (ชิป/หน้าเป็นลิงก์ · เลือกหุ้นเป็นฟอร์ม GET — มี JS จะส่งเองทันทีที่เลือก)
 */
export default function ClaimFeed({
  tabs,
  counts,
  tickers,
  tab,
  stock,
  page,
  pageSize,
  children,
}: {
  tabs: FeedTab[];
  /** จำนวนข้อของแต่ละแท็บ (ตามหุ้นที่เลือก) — key ALL_TAB = ทั้งหมด */
  counts: Map<string, number>;
  /** หุ้นทุกตัว + จำนวนข้อในแท็บที่เลือก */
  tickers: [string, number][];
  tab: string;
  stock: string;
  page: number;
  pageSize: number;
  /** การ์ดของหน้านี้เท่านั้น */
  children: React.ReactNode;
}) {
  const total = counts.get(tab) ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <div className="tr2-feed">
      <div className="tr2-filters">
        <nav className="tr2-chips" aria-label="กรองตามผลตรวจ">
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={feedHref(t.key, stock)}
              scroll={false}
              className={`tr2-chip${t.key === tab ? " on" : ""}`}
              aria-current={t.key === tab ? "true" : undefined}
              data-tone={t.tone}
            >
              {t.tone && <span className="tr2-dot" aria-hidden="true" />}
              {t.label}
              <b>{counts.get(t.key) ?? 0}</b>
            </Link>
          ))}
        </nav>
        <form className="tr2-stock-pick" action="/track-record#claims" method="get">
          {tab !== ALL_TAB && <input type="hidden" name="tab" value={tab} />}
          <label htmlFor="tr2-stock">หุ้น</label>
          <AutoSubmitSelect id="tr2-stock" name="stock" defaultValue={stock}>
            <option value={ALL_STOCKS}>ทุกตัว ({tickers.length} บริษัท)</option>
            {tickers.map(([t, n]) => (
              <option key={t} value={t}>
                {t} · {n} ข้อ
              </option>
            ))}
          </AutoSubmitSelect>
          <noscript>
            <button type="submit" className="tr2-more-btn">
              ดู
            </button>
          </noscript>
        </form>
      </div>

      {total === 0 ? (
        <p className="tr2-empty">ไม่มีข้อในหมวดนี้</p>
      ) : (
        <>
          <div className="tr2-grid">{children}</div>
          <nav className="tr2-more" aria-label="หน้าของรายการ">
            <span>
              แสดง {from.toLocaleString()}–{to.toLocaleString()} จาก {total.toLocaleString()} ข้อ
              {pages > 1 && ` · หน้า ${page} / ${pages}`}
            </span>
            {page > 1 && (
              <Link className="tr2-more-btn" href={feedHref(tab, stock, page - 1)} rel="prev">
                ← ก่อนหน้า
              </Link>
            )}
            {page < pages && (
              <Link className="tr2-more-btn" href={feedHref(tab, stock, page + 1)} rel="next">
                ถัดไป {Math.min(pageSize, total - to)} ข้อ →
              </Link>
            )}
          </nav>
        </>
      )}
    </div>
  );
}
