import type { RunDetails, FinRow } from "@/lib/db";
import Markdown from "./Markdown";
import FinChart from "./FinChart";

/** สีตามทิศทางตัวเลข: +x → เขียว, −x/-x หรือ (x) → แดง */
function toneOf(v: string | number): string {
  const s = String(v).trim();
  if (s.startsWith("+")) return "up";
  if (s.startsWith("-") || s.startsWith("−") || s.startsWith("(")) return "dn";
  return "";
}

function FinTableView({
  caption,
  head,
  rows,
}: {
  caption?: string;
  head: (string | number)[];
  rows: FinRow[];
}) {
  return (
    <div className="tbl-scroll">
      <table className="fin-tbl">
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            <th>รายการ</th>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={`${r.strong ? "strong" : ""} ${r.band ? "band" : ""}`}>
              <th>{r.label}</th>
              {r.values.map((v, j) => (
                <td
                  key={j}
                  className={`${j === r.values.length - 1 ? "col-now" : ""} ${toneOf(v)}`}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KvPanel({ title, kv }: { title: string; kv: { k: string; v: string }[] }) {
  return (
    <div className="panel">
      <h3>{title}</h3>
      <div className="kv">
        {kv.map((item, i) => (
          <div key={i}>
            <span className="k">{item.k}</span>
            <span className="v">{item.v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** แถบตัวเลขสำคัญของรายงาน (ราคาตอนทำรายงาน, มูลค่าตลาด ฯลฯ) — ตัวเลข ณ วันที่ทำรายงาน ไม่ใช่ราคาสด */
export function NoteRail({ details }: { details: RunDetails }) {
  const d = details;
  if (!d.stats || d.stats.length === 0) return null;
  return (
    <div className="rail">
      {d.stats.map((s, i) => (
        <div key={i} className="stat">
          <span className="stat-k">
            {/* กัน "ราคาล่าสุด" ชนกับราคาล่าสุดจริงบนหัวหน้า — ตัวเลขนี้คือราคา ณ วันที่ทำรายงาน */}
            {s.label.includes("ราคาล่าสุด") ? s.label.replace("ราคาล่าสุด", "ราคาตอนทำรายงาน") : s.label}
          </span>
          <span className="stat-v">{s.value}</span>
          {s.note && (
            <span className={`stat-n ${s.tone === "up" ? "up" : s.tone === "down" ? "dn" : ""}`}>
              {s.note}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export const hasBusiness = (d: RunDetails) => !!(d.business_md || (d.segments && d.segments.length > 0) || d.end_markets_md);
export const hasFinancials = (d: RunDetails) =>
  !!(d.pl_history || d.balance_history || d.cashflow_kv || d.latest_quarter_md || d.guidance || d.valuation_md);

/**
 * ส่วน "บริษัทนี้ทำอะไร" ของ research note (หน้าหุ้น brief 3.2) — คำอธิบายธุรกิจ + กลุ่มธุรกิจ + ตลาดปลายทาง
 * company_line อยู่บนหน้า (ใช้ GlossaryText) จึงไม่ซ้ำที่นี่
 */
export function BusinessNote({ details }: { details: RunDetails }) {
  const d = details;
  return (
    <>
      {d.business_md && (
        <div className="prose-block" id="business">
          <Markdown text={d.business_md} />
        </div>
      )}
      {d.segments && d.segments.length > 0 && (
        <>
          <h3 className="sd-h3">รายได้มาจากธุรกิจไหน</h3>
          <div className="segs">
            {d.segments.map((s, i) => (
              <article key={i} className="seg">
                <h4 className="seg-name">{s.name}</h4>
                <span className="seg-rev">{s.revenue}</span>
                <span className="seg-meta">
                  {s.share && <span>{s.share} ของรายได้</span>}
                  {s.yoy && (
                    <span className={s.yoy.startsWith("+") ? "up" : s.yoy.startsWith("−") || s.yoy.startsWith("-") ? "dn" : ""}>
                      {s.yoy} YoY
                    </span>
                  )}
                </span>
                {s.desc && <p className="seg-desc">{s.desc}</p>}
                {s.margin_pct != null && (
                  <div className="meter">
                    <div className="meter-top">
                      <span>{s.margin_label ?? "Margin"}</span>
                      <b>{s.margin_pct}%</b>
                    </div>
                    {/* เต็มแถบ = 100% — ความยาวต้องตรงกับตัวเลข (เดิมคูณ 2.5 ทำให้ ≥40% เต็มเท่ากันหมด) */}
                    <div className="track">
                      <div className="fill" style={{ width: `${Math.min(100, Math.max(0, s.margin_pct))}%` }} />
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {d.end_markets_md && (
        <details className="sd-more">
          <summary>ลูกค้าและตลาดปลายทาง</summary>
          <div className="sd-more-body">
            <Markdown text={d.end_markets_md} />
          </div>
        </details>
      )}
    </>
  );
}

/** งบการเงิน (brief 3.6) — กราฟ/ตาราง 5 ปี + งบดุล/กระแสเงินสด + สถานะไตรมาสล่าสุด/คาดการณ์/มูลค่า · id เดิม #pl #balance #current คงไว้ */
export function FinancialNote({ details }: { details: RunDetails }) {
  const d = details;
  return (
    <>
      {d.pl_history && (
        <section className="sd-sub" aria-labelledby="pl">
          <h3 id="pl" className="sd-h3">
            งบกำไรขาดทุนย้อนหลัง {d.pl_history.years.length} ปี
          </h3>
          {d.pl_note_md && (
            <div className="prose-block">
              <Markdown text={d.pl_note_md} />
            </div>
          )}
          {d.pl_history.chart && <FinChart years={d.pl_history.years} chart={d.pl_history.chart} />}
          <FinTableView caption="งบกำไรขาดทุน · ตัวเลขตามที่บริษัทรายงาน" head={d.pl_history.years} rows={d.pl_history.rows} />
        </section>
      )}

      {(d.balance_history || d.cashflow_kv) && (
        <section className="sd-sub" aria-labelledby="balance">
          <h3 id="balance" className="sd-h3">
            งบดุลและกระแสเงินสด
          </h3>
          {d.balance_note_md && (
            <div className="prose-block">
              <Markdown text={d.balance_note_md} />
            </div>
          )}
          {d.balance_history && (
            <FinTableView caption="งบดุล ณ สิ้นปี" head={d.balance_history.years} rows={d.balance_history.rows} />
          )}
          {d.cashflow_kv && (
            <div className="two">
              <KvPanel title="กระแสเงินสดปีล่าสุด" kv={d.cashflow_kv} />
            </div>
          )}
        </section>
      )}

      {(d.latest_quarter_md || d.guidance || d.valuation_md) && (
        <section className="sd-sub" aria-labelledby="current">
          <h3 id="current" className="sd-h3">
            ไตรมาสล่าสุด คาดการณ์ และมูลค่า
          </h3>
          {d.latest_quarter_md && (
            <div className="prose-block">
              <Markdown text={d.latest_quarter_md} />
            </div>
          )}
          {d.guidance && <FinTableView caption="คาดการณ์ (guidance)" head={d.guidance.columns} rows={d.guidance.rows} />}
          {d.valuation_md && (
            <div className="note">
              <Markdown text={d.valuation_md} />
            </div>
          )}
        </section>
      )}
    </>
  );
}
