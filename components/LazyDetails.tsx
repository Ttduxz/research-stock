"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * <details> ที่โหลดเนื้อหา markdown เมื่อเปิดครั้งแรก (หน้าหุ้น: บทวิเคราะห์ฉบับเต็ม + เนื้อหาแหล่งข้อมูล)
 * แนวเดียวกับ components/ClaimDialog.tsx ของ /track-record — เนื้อหาที่ปิดอยู่ไม่ต้องมากับหน้า (HTML + RSC payload)
 *
 * - หัว (summary) และส่วนก่อนเนื้อหา (before) ยัง server render ตามเดิม — เห็นทันทีไม่ต้องรอ JS
 * - เปิดได้ทุกทาง: คลิก/คีย์บอร์ด, ลิงก์ #id (components/StockSections เปิด <details> → ยิง toggle), เปิดก่อน hydrate (เช็คตอน mount)
 * - ระหว่างโหลดมีข้อความบอกสถานะ (data-lazy-state="loading") · โหลดไม่สำเร็จ = บอกตรง ๆ + ปุ่มลองใหม่ ไม่ใช่กล่องว่าง
 * - ดูผ่านลิงก์ preview (?_preview=) จะส่งค่าเดิมต่อให้ API — ไม่พิมพ์/เก็บค่าเพิ่ม
 */
export default function LazyDetails({
  src,
  id,
  className,
  bodyClassName,
  summary,
  before,
}: {
  src: string;
  id?: string;
  className: string;
  bodyClassName: string;
  summary: React.ReactNode;
  before?: React.ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current || html != null) return;
    busy.current = true;
    setState("loading");
    try {
      const preview = new URLSearchParams(window.location.search).get("_preview");
      const url = preview ? `${src}&_preview=${encodeURIComponent(preview)}` : src;
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) throw new Error(String(res.status));
      setHtml(((await res.json()) as { html: string }).html);
      setState("done");
    } catch {
      setState("error");
    } finally {
      busy.current = false;
    }
  }, [src, html]);

  // เปิดไว้ก่อน hydrate (คลิกเร็ว / เบราว์เซอร์คืนสถานะ) → toggle หลุด จึงเช็คตอน mount อีกครั้ง
  useEffect(() => {
    if (ref.current?.open) void load();
  }, [load]);

  return (
    <details
      ref={ref}
      id={id}
      className={className}
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>{summary}</summary>
      <div className={bodyClassName} data-lazy-state={state}>
        {before}
        {html != null ? (
          <div className="md" dangerouslySetInnerHTML={{ __html: html }} />
        ) : state === "error" ? (
          <p className="lazy-msg" role="alert">
            โหลดเนื้อหาส่วนนี้ไม่สำเร็จ{" "}
            <button type="button" className="lazy-retry" onClick={() => void load()}>
              ลองอีกครั้ง
            </button>
          </p>
        ) : (
          <p className="lazy-msg" role="status">
            กำลังโหลดเนื้อหา…
          </p>
        )}
      </div>
    </details>
  );
}
