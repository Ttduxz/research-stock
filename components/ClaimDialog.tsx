"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { Tone } from "@/lib/track-record";
import { IMPACT_LABEL, type ClaimDetailData } from "@/lib/track-claim";

/**
 * การ์ดผลตรวจในหน้า /track-record ที่กดแล้วเปิดรายละเอียดเป็น <dialog> (แทน components/TrackClaimCard.tsx เดิม)
 *
 * รายละเอียดเต็ม (ข้อความ + เหตุผล + ลิงก์หลักฐาน) ไม่ได้มากับหน้า — โหลดจาก /api/track-record/[id] ตอนกดเปิดครั้งแรก
 * แล้วเก็บไว้ใช้ซ้ำ · ปิดด้วย ✕ / Esc / กดพื้นหลัง · เปิดด้วยคลิก, Enter, Space
 * ถ้าดูเว็บผ่านลิงก์ preview (?_preview=) จะส่งค่าเดิมต่อให้ API — ไม่พิมพ์/เก็บค่าเพิ่ม
 */
export default function ClaimDialog({
  id,
  ticker,
  outcome,
  typeLabel,
  className,
  face,
}: {
  id: number;
  ticker: string;
  outcome: { text: string; tone: Tone };
  typeLabel: string;
  className: string;
  face: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<ClaimDetailData | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  const load = async () => {
    if (data || state === "loading") return;
    setState("loading");
    try {
      const preview = new URLSearchParams(window.location.search).get("_preview");
      const q = preview ? `?_preview=${encodeURIComponent(preview)}` : "";
      const res = await fetch(`/api/track-record/${id}${q}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error(String(res.status));
      setData((await res.json()) as ClaimDetailData);
      setState("idle");
    } catch {
      setState("error");
    }
  };
  const open = () => {
    ref.current?.showModal();
    void load();
  };
  const close = () => ref.current?.close();
  const waiting = outcome.tone === "unknown";

  return (
    <div className={className}>
      <div
        className="rec-open"
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-label={`ดูหลักฐานและเหตุผลของผลตรวจ ${ticker}: ${outcome.text}`}
        onClick={open}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
            e.preventDefault();
            open();
          }
        }}
      >
        {face}
      </div>
      <dialog
        ref={ref}
        className="wc-dialog rec-dialog"
        aria-label={`ผลตรวจ ${ticker}`}
        onClick={(e) => {
          if (e.target === ref.current) close();
        }}
      >
        <div className="wc-dlg">
          <div className="wc-dlg-head">
            <div className="wc-dlg-id">
              <span className="wc-ticker">{ticker}</span>
              <span className="rec-dlg-sub">
                <span className="rec-out" data-tone={outcome.tone}>
                  {outcome.text}
                </span>{" "}
                · {typeLabel}
              </span>
            </div>
            <button type="button" className="wc-close" onClick={close} aria-label="ปิด" title="ปิด" autoFocus>
              ✕
            </button>
          </div>

          {state === "error" ? (
            <p className="rec-dlg-msg" role="alert">
              โหลดรายละเอียดไม่สำเร็จ{" "}
              <button type="button" className="rec-retry" onClick={() => void load()}>
                ลองอีกครั้ง
              </button>
            </p>
          ) : !data ? (
            <p className="rec-dlg-msg" aria-live="polite">
              กำลังโหลดรายละเอียด…
            </p>
          ) : (
            <div className="rec-detail" data-tone={outcome.tone}>
              <dl className="rec-facts">
                <div>
                  <dt>รายงานต้นทาง</dt>
                  <dd>{data.originRunDate ?? "–"}</dd>
                </div>
                <div>
                  <dt>ตรวจล่าสุด</dt>
                  <dd>{data.reviewDate ?? "–"}</dd>
                </div>
                {data.confidence != null && (
                  <div>
                    <dt>ความมั่นใจที่ประกาศ</dt>
                    <dd>{data.confidence}/100</dd>
                  </div>
                )}
                {data.impact && (
                  <div>
                    <dt>ผลต่อหุ้น</dt>
                    <dd>{IMPACT_LABEL[data.impact] ?? data.impact}</dd>
                  </div>
                )}
              </dl>

              <section className="rec-step">
                <h3>สิ่งที่เคยเชื่อ</h3>
                <p dangerouslySetInnerHTML={{ __html: data.believedHtml }} />
                {data.thenHtml && (
                  <>
                    <h3>คาดว่าจะส่งผล</h3>
                    <p dangerouslySetInnerHTML={{ __html: data.thenHtml }} />
                  </>
                )}
              </section>

              <section className="rec-step rec-now">
                <h3>
                  ผลตรวจล่าสุด: <b>{outcome.text}</b>
                  {waiting ? "" : " — เพราะ"}
                </h3>
                {data.reasonHtml ? (
                  <p dangerouslySetInnerHTML={{ __html: data.reasonHtml }} />
                ) : (
                  <p className="rec-faint">ผู้ตรวจไม่ได้เขียนเหตุผลไว้</p>
                )}
                {data.soHtml && (
                  <>
                    <h3>ส่งผลให้</h3>
                    <p dangerouslySetInnerHTML={{ __html: data.soHtml }} />
                  </>
                )}
              </section>

              {data.sources.length > 0 && (
                <section className="rec-src">
                  <h3>หลักฐานที่ใช้ตัดสิน ({data.sources.length})</h3>
                  <ul>
                    {data.sources.map((s, i) => (
                      <li key={i}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer">
                          {s.title} ↗
                        </a>
                        {s.publishedAt && <span className="rec-faint"> · {s.publishedAt}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {data.claimHtml && (
                <details className="rec-orig">
                  <summary>ข้อความเดิมในรายงาน (ตรงตัว)</summary>
                  <p dangerouslySetInnerHTML={{ __html: data.claimHtml }} />
                  {data.evidenceHtml && (
                    <>
                      <h3>เหตุผลฉบับเต็มของผู้ตรวจ</h3>
                      <p dangerouslySetInnerHTML={{ __html: data.evidenceHtml }} />
                    </>
                  )}
                </details>
              )}

              <p className="rec-dlg-foot">
                {data.theoryTitle && <>จากสมมติฐาน &ldquo;{data.theoryTitle}&rdquo; · </>}
                <Link href={`/stock/${ticker}`}>อ่านรายงาน {ticker} ฉบับเต็ม →</Link>
              </p>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
