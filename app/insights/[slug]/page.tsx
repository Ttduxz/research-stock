import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { HintStat, HintSource, HintVisual, HintGlossaryTerm, StockOverview } from "@/lib/db";
import { getHint, listHints, listStockSectors, listStocksWithLatest, listLatestRunInsightSlugs } from "@/lib/cached";
import Markdown from "@/components/Markdown";
import { headingShift, renderMarkdown } from "@/lib/markdown";
import GlossaryText from "@/components/GlossaryText";
import HintVisualFigure from "@/components/HintVisuals";
import HintGlossary from "@/components/HintGlossary";
import StockSections from "@/components/StockSections";
import Icon from "@/components/Icon";
import { VERDICT_META } from "@/components/home/status";
import { isActiveHint } from "@/lib/hint-status";
import { segmentsOfHint, segmentLabel, segmentOf } from "@/lib/segments";
import { INSIGHT_DIRECTION, INSIGHT_MAGNITUDE, INSIGHT_STATUS, tickersOf } from "@/lib/insight-meta";
import { fmtDate } from "@/lib/stock-price";
import "../insights.css";

export const dynamic = "force-dynamic";

/**
 * /insights/[slug] — รายงาน insight 1 เรื่อง (docs/design-brief.md PAGE 6 · inbox 2026-11-30-redesign-all-pages ขั้น C)
 *
 * ลำดับแบบสิ่งพิมพ์วิจัย: หัวเรื่อง (หมวด · หัวข้อ · ประเด็นย่อ · สถานะ/ผลกระทบ/วันที่รายงาน/ทบทวนล่าสุด แยกป้าย)
 * → ผลทบทวนล่าสุด (เรื่องที่ปิดแล้วเด่นตั้งแต่บนสุด) → ประเด็นหลัก (tldr_md) → ตัวเลขประกอบ (stats_json)
 * → รายงานฉบับเต็ม (ศัพท์ + เนื้อหา + ภาพประกอบ interactive ตามตำแหน่ง [[visual:id]]) → ความเห็นผู้วิเคราะห์
 * → บริษัทที่เกี่ยวข้อง → แหล่งข้อมูล → insight อื่นในกลุ่มเดียวกัน
 *
 * ทุกอย่างมาจากแถวใน DB · ไม่มีช่อง "ความเสี่ยง/ข้อโต้แย้ง" แยกใน DB → อยู่ในเนื้อรายงาน (สารบัญหัวข้อพาไปได้) ไม่สร้างขึ้นเอง
 */

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** ลิงก์ภายนอกรับเฉพาะ http(s) — ข้อมูลมาจาก agent จึงไม่เชื่อ scheme อื่น */
const safeUrl = (u: string | undefined) => (u && /^https?:\/\//i.test(u) ? u : null);
const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** แยก content_md ตรงบรรทัด [[visual:id]] เป็นท่อนข้อความสลับกับภาพ — ภาพที่ไม่มี marker ไปต่อท้าย
 *  (สเปก marker อยู่ scripts/hint-visuals.mjs) */
const MARKER_RE = /^\s*\[\[visual:([a-z0-9-]+)\]\]\s*$/gm;
function splitContent(md: string, visuals: HintVisual[] | null) {
  const byId = new Map((visuals ?? []).map((v) => [v.id, v]));
  const parts: ({ kind: "md"; text: string } | { kind: "visual"; visual: HintVisual })[] = [];
  const placed = new Set<string>();
  let last = 0;
  for (const m of md.matchAll(MARKER_RE)) {
    const v = byId.get(m[1]);
    if (!v) continue;
    const before = md.slice(last, m.index).trim();
    if (before) parts.push({ kind: "md", text: before });
    parts.push({ kind: "visual", visual: v });
    placed.add(v.id);
    last = (m.index ?? 0) + m[0].length;
  }
  const tail = md.slice(last).trim();
  if (tail) parts.push({ kind: "md", text: tail });
  for (const v of visuals ?? []) if (!placed.has(v.id)) parts.push({ kind: "visual", visual: v });
  return parts;
}

/** เรนเดอร์ท่อน markdown ของรายงานเป็น HTML พร้อมใส่ id ให้หัวข้อ h2 (สารบัญหัวข้อ) — ผ่านตัวแปลงกลาง lib/markdown.ts
 *  shift คิดจากทั้งเอกสาร (ไม่ใช่รายท่อน) ให้ทุกท่อนเลื่อนระดับหัวข้อเท่ากัน */
function renderReport(parts: ReturnType<typeof splitContent>, shift: number) {
  const headings: { id: string; text: string }[] = [];
  const out = parts.map((p) => {
    if (p.kind === "visual") return p;
    const html = renderMarkdown(p.text, { shift }).replace(
      /<h2>([\s\S]*?)<\/h2>/g,
      (_m, inner: string) => {
        const id = `r-${headings.length + 1}`;
        const text = inner
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .trim();
        headings.push({ id, text });
        return `<h2 id="${id}">${inner}</h2>`;
      }
    );
    return { kind: "html" as const, html };
  });
  return { blocks: out, headings };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const hint = await getHint(slug).catch(() => null);
  if (!hint) return { title: "ไม่พบ insight | Tee Stock Research" };
  return { title: `${hint.title} | Industry Insights`, description: hint.dek ?? undefined };
}

/** หัว section: eyebrow อังกฤษ + หัวข้อไทย + คำอธิบายสั้น (ภาษาเดียวกับหน้าหุ้น) */
function Head({ id, eyebrow, title, desc }: { id: string; eyebrow: string; title: string; desc?: React.ReactNode }) {
  return (
    <div className="ins-head">
      <p className="ins-eyebrow">{eyebrow}</p>
      <h2 id={id} className="ins-h2">
        {title}
      </h2>
      {desc && <p className="ins-head-desc">{desc}</p>}
    </div>
  );
}

interface Related {
  ticker: string;
  stock: StockOverview | null;
  found: boolean;
  cited: boolean;
}

export default async function InsightPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const hint = await getHint(slug);
  if (!hint) notFound();

  // ส่วนประกอบรอบข้าง — query พังต้องไม่ทำให้ตัวรายงานหาย
  const [stocks, exposure, allHints, sectors] = await Promise.all([
    listStocksWithLatest().catch(() => [] as StockOverview[]),
    listLatestRunInsightSlugs().catch(() => ({}) as Record<string, string[]>),
    listHints().catch(() => []),
    listStockSectors().catch(() => ({}) as Record<string, string | null>),
  ]);

  const stats = parseJson<HintStat[]>(hint.stats_json) ?? [];
  const sources = (parseJson<HintSource[]>(hint.sources_json) ?? []).filter((s) => safeUrl(s.url));
  const visuals = parseJson<HintVisual[]>(hint.visuals_json);
  const glossary = parseJson<HintGlossaryTerm[]>(hint.glossary_json) ?? [];
  const statusSources = (
    parseJson<{ title?: string; url: string; published_at?: string }[]>(hint.status_sources_json) ?? []
  ).filter((s) => safeUrl(s.url));
  const { blocks, headings } = renderReport(splitContent(hint.content_md, visuals), headingShift(hint.content_md));

  const sourceGroups = new Map<string, HintSource[]>();
  for (const s of sources) {
    const key = s.group || "แหล่งข้อมูล";
    sourceGroups.set(key, [...(sourceGroups.get(key) ?? []), s]);
  }

  const status = hint.status ?? "active";
  const active = isActiveHint(status);
  const dir = hint.direction ? INSIGHT_DIRECTION[hint.direction] : undefined;
  const segments = segmentsOfHint(hint.discovered_from, (t) => sectors[t]);

  // บริษัทที่เกี่ยวข้อง = หุ้นที่เจอประเด็นนี้ระหว่างวิเคราะห์ (discovered_from) + หุ้นที่รายงานฉบับล่าสุดอ้างถึงเรื่องนี้
  const stockBy = new Map(stocks.map((s) => [s.ticker.toUpperCase(), s]));
  const found = tickersOf(hint.discovered_from);
  const cited = Object.entries(exposure)
    .filter(([, slugs]) => slugs.includes(hint.slug))
    .map(([t]) => t.toUpperCase());
  const related: Related[] = [...new Set([...found, ...cited])].map((t) => ({
    ticker: t,
    stock: stockBy.get(t) ?? null,
    found: found.includes(t),
    cited: cited.includes(t),
  }));
  const relatedStocks = related.filter((r) => r.stock);
  const relatedOther = related.filter((r) => !r.stock).map((r) => r.ticker);

  // insight อื่นในกลุ่มเดียวกัน — ที่ยังมีผลก่อน แล้วใหม่สุดก่อน
  const more = allHints
    .filter((h) => h.slug !== hint.slug)
    .map((h) => ({ h, segs: segmentsOfHint(h.discovered_from, (t) => sectors[t]) }))
    .filter(({ segs }) => segs.some((s) => segments.includes(s)))
    .sort(
      (a, b) =>
        Number(isActiveHint(b.h.status)) - Number(isActiveHint(a.h.status)) ||
        b.h.run_date.localeCompare(a.h.run_date) ||
        b.h.id - a.h.id
    )
    .slice(0, 3);

  const toc = [
    hint.tldr_md && { id: "summary", label: "ประเด็นหลัก" },
    stats.length > 0 && { id: "evidence", label: "ตัวเลขประกอบ" },
    { id: "report", label: "รายงานฉบับเต็ม" },
    hint.opinion_md && { id: "opinion", label: "ความเห็นผู้วิเคราะห์" },
    related.length > 0 && { id: "companies", label: "บริษัทที่เกี่ยวข้อง" },
    sources.length > 0 && { id: "sources", label: "แหล่งข้อมูล" },
  ].filter(Boolean) as { id: string; label: string }[];

  return (
    <div className="ins ins-doc">
      <header className="ins-dhero">
        <nav className="ins-crumbs" aria-label="ตำแหน่งในเว็บ">
          <Link href="/insights">Industry Insights</Link>
          <span aria-hidden="true">/</span>
          <span>รายงาน</span>
        </nav>
        <p className="ins-cat">
          {dir && (
            <span className="ins-dir" data-tone={dir.tone} title={dir.desc}>
              {dir.label}
            </span>
          )}
          <span>{segments.map(segmentLabel).join(" · ")}</span>
        </p>
        <h1 className="ins-dtitle">{hint.title}</h1>
        {hint.dek && <GlossaryText text={hint.dek} className="ins-dek" />}
        <dl className="ins-facts">
          <div>
            <dt>สถานะ</dt>
            <dd>
              <span className="ins-status" data-st={status} title={INSIGHT_STATUS[status]?.desc}>
                {INSIGHT_STATUS[status]?.label ?? status}
              </span>
            </dd>
          </div>
          {hint.impact_score != null && (
            <div>
              <dt>ผลกระทบ (ทีมประเมิน)</dt>
              <dd>
                {hint.magnitude && INSIGHT_MAGNITUDE[hint.magnitude] ? `${INSIGHT_MAGNITUDE[hint.magnitude]} · ` : null}
                {hint.impact_score}
                <span className="ins-of">/100</span>
              </dd>
            </div>
          )}
          <div>
            <dt>วันที่รายงาน</dt>
            <dd>{fmtDate(hint.run_date)}</dd>
          </div>
          <div>
            <dt>ทบทวนล่าสุด</dt>
            <dd>{hint.last_checked_on ? fmtDate(hint.last_checked_on) : "ยังไม่ได้ทบทวน"}</dd>
          </div>
          {found.length > 0 && (
            <div>
              <dt>เจอระหว่างวิเคราะห์</dt>
              <dd>
                {found.map((t, i) => (
                  <span key={t}>
                    {i > 0 && ", "}
                    {stockBy.has(t) ? <Link href={`/stock/${t}`}>{t}</Link> : t}
                  </span>
                ))}
              </dd>
            </div>
          )}
        </dl>

        {/* ผลรอบทบทวนล่าสุด — เรื่องที่ปิดแล้วต้องบอกชัดตั้งแต่บนสุด เนื้อรายงานด้านล่างเป็นของเดิม ณ วันที่ทำ */}
        {hint.last_checked_on && (hint.status_md || !active) && (
          <div className="ins-review" data-st={status}>
            <p className="ins-review-k">
              ผลทบทวน {fmtDate(hint.last_checked_on)} · <b>{INSIGHT_STATUS[status]?.label ?? status}</b>
            </p>
            {hint.status_md && <p className="ins-review-t">{hint.status_md}</p>}
            {statusSources.length > 0 && (
              <details className="ins-review-src">
                <summary>หลักฐานรอบทบทวน ({statusSources.length})</summary>
                <ul>
                  {statusSources.map((s, i) => (
                    <li key={i}>
                      <a href={safeUrl(s.url)!} target="_blank" rel="noopener noreferrer">
                        {s.title || hostOf(s.url)}
                      </a>
                      <span className="ins-src-meta">
                        {hostOf(s.url)}
                        {s.published_at ? ` · ${s.published_at}` : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {!active && (
              <p className="ins-review-foot">
                รายงานด้านล่างเก็บไว้ตามที่เขียน ณ {fmtDate(hint.run_date)} เพื่อย้อนดูได้ — ระบบไม่ใช้ประเด็นนี้ประกอบการวิเคราะห์หุ้นแล้ว
              </p>
            )}
          </div>
        )}
      </header>

      <StockSections className="ins-body" toc=".ins-toc">
        <nav className="ins-toc" aria-label="หัวข้อในหน้านี้">
          <ul>
            {toc.map((t) => (
              <li key={t.id}>
                <a href={`#${t.id}`}>{t.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        {hint.tldr_md && (
          <section className="ins-sec" id="summary" aria-labelledby="summary-title">
            <Head id="summary-title" eyebrow="Main argument" title="ประเด็นหลัก" desc="สรุปภาษาง่ายจากรายงานฉบับนี้ — อ่านส่วนนี้ก็เข้าใจภาพรวม" />
            <div className="ins-read ins-tldr">
              <Markdown text={hint.tldr_md} />
            </div>
          </section>
        )}

        {stats.length > 0 && (
          <section className="ins-sec" id="evidence" aria-labelledby="evidence-title">
            <Head
              id="evidence-title"
              eyebrow="Supporting evidence"
              title="ตัวเลขที่ใช้ประกอบ"
              desc={<>ตัวเลข ณ วันที่รายงาน {fmtDate(hint.run_date)} · ที่มาอยู่ในส่วนแหล่งข้อมูล</>}
            />
            <ul className="ins-stats">
              {stats.map((s, i) => (
                <li key={i}>
                  <p className="ins-stat-k">{s.label}</p>
                  <p className="ins-stat-v">{s.value}</p>
                  {s.note && <p className="ins-stat-n">{s.note}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="ins-sec" id="report" aria-labelledby="report-title">
          <Head
            id="report-title"
            eyebrow="Full report"
            title="รายงานฉบับเต็ม"
            desc="กลไก หลักฐาน ใครได้ใครเสีย และสัญญาณที่ต้องจับตา · ภาพประกอบกดดูทีละจุดได้ · คำที่ขีดเส้นใต้กดดูความหมายได้"
          />
          <div className="ins-read">
            {headings.length > 1 && (
              <details className="ins-outline">
                <summary>
                  <Icon name="list" size={16} />
                  หัวข้อในรายงาน ({headings.length})
                </summary>
                <ol>
                  {headings.map((h) => (
                    <li key={h.id}>
                      <a href={`#${h.id}`}>{h.text}</a>
                    </li>
                  ))}
                </ol>
              </details>
            )}
            {glossary.length > 0 && <HintGlossary terms={glossary} scope="#hint-content" />}
            <div className="ins-report" id="hint-content">
              {blocks.map((b, i) =>
                b.kind === "html" ? (
                  <div key={i} className="md" dangerouslySetInnerHTML={{ __html: b.html }} />
                ) : (
                  <HintVisualFigure key={i} visual={b.visual} />
                )
              )}
            </div>
          </div>
        </section>

        {hint.opinion_md && (
          <section className="ins-sec" id="opinion" aria-labelledby="opinion-title">
            <Head id="opinion-title" eyebrow="Analyst view" title="ความเห็นของผู้วิเคราะห์" />
            <div className="ins-read ins-opinion">
              <p className="ins-opinion-k">ความเห็นส่วนตัว — ไม่ใช่ข้อเท็จจริง และไม่ใช่คำแนะนำการลงทุน</p>
              <Markdown text={hint.opinion_md} />
            </div>
          </section>
        )}

        {related.length > 0 && (
          <section className="ins-sec" id="companies" aria-labelledby="companies-title">
            <Head
              id="companies-title"
              eyebrow="Related companies"
              title="บริษัทที่เกี่ยวข้อง"
              desc="หุ้นที่ทีมเจอประเด็นนี้ระหว่างวิเคราะห์ และหุ้นที่รายงานฉบับล่าสุดนำเรื่องนี้ไปประกอบการวิเคราะห์"
            />
            {relatedStocks.length > 0 && (
              <ul className="ins-cos">
                {relatedStocks.map(({ ticker, stock, found: f, cited: c }) => {
                  const v = stock!.latest_verdict ? VERDICT_META[stock!.latest_verdict] : undefined;
                  return (
                    <li key={ticker}>
                      <Link href={`/stock/${ticker}`} className="ins-co">
                        <span className="ins-co-tk">{ticker}</span>
                        <span className="ins-co-name">{stock!.name}</span>
                        <span className="ins-co-grp">{segmentLabel(segmentOf(stock!.sector))}</span>
                        <span className="ins-co-why">
                          {f && <span>เจอประเด็นนี้ระหว่างวิเคราะห์</span>}
                          {c && (
                            <span>
                              รายงานล่าสุด{stock!.latest_run_date ? ` ${fmtDate(stock!.latest_run_date)}` : null} อ้างถึง
                            </span>
                          )}
                        </span>
                        {v && (
                          <span className="ins-co-view" data-tone={v.tone}>
                            มุมมองรายงานล่าสุด: {v.label}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {relatedOther.length > 0 && (
              <p className="ins-co-other">
                ต้นทางอื่นที่ไม่มีหน้าหุ้นในระบบ: {relatedOther.join(", ")}
              </p>
            )}
          </section>
        )}

        {sources.length > 0 && (
          <section className="ins-sec" id="sources" aria-labelledby="sources-title">
            <Head id="sources-title" eyebrow="Source references" title="แหล่งข้อมูลอ้างอิง" desc={`${sources.length} แหล่ง · เปิดในแท็บใหม่`} />
            <div className="ins-srcs">
              {[...sourceGroups.entries()].map(([group, items]) => (
                <div key={group} className="ins-src-group">
                  <h3 className="ins-h3">
                    {group} <span className="ins-src-n">{items.length}</span>
                  </h3>
                  <ul>
                    {items.map((s, i) => (
                      <li key={i}>
                        <a href={safeUrl(s.url)!} target="_blank" rel="noopener noreferrer">
                          {s.title}
                        </a>
                        <span className="ins-src-meta">{hostOf(s.url)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}
      </StockSections>

      {more.length > 0 && (
        <section className="ins-sec ins-more-sec" aria-labelledby="more-title">
          <Head id="more-title" eyebrow="More insights" title="Insight อื่นในกลุ่มเดียวกัน" />
          <ul className="ins-more-list">
            {more.map(({ h, segs }) => {
              const d = h.direction ? INSIGHT_DIRECTION[h.direction] : undefined;
              return (
                <li key={h.slug}>
                  <p className="ins-cat">
                    {d && (
                      <span className="ins-dir" data-tone={d.tone}>
                        {d.label}
                      </span>
                    )}
                    <span>{segs.map(segmentLabel).join(" · ")}</span>
                  </p>
                  <Link href={`/insights/${h.slug}`} className="ins-more-title">
                    {h.title}
                  </Link>
                  <p className="ins-more-meta">
                    รายงาน {fmtDate(h.run_date)} · {INSIGHT_STATUS[h.status ?? "active"]?.label ?? h.status}
                  </p>
                </li>
              );
            })}
          </ul>
          <Link href="/insights" className="ins-back">
            ดู Insights ทั้งหมด {allHints.length} เรื่อง
            <Icon name="arrow-right" size={16} />
          </Link>
        </section>
      )}

      <p className="ins-disclaimer">
        เนื้อหานี้ทีมเจอระหว่างวิเคราะห์หุ้น{found.length > 0 ? ` ${found.join(", ")}` : null} แล้ววิเคราะห์เชิงลึกแยกต่างหากเพราะกระทบกว้างกว่าหุ้นตัวนั้น
        เป็นการวิเคราะห์เพื่อการศึกษาเท่านั้น ไม่ใช่คำแนะนำการลงทุน
      </p>
    </div>
  );
}
