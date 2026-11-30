"use client";

import { Fragment, useId, useState } from "react";
import Icon from "@/components/Icon";
import { findGlossaryTerms } from "@/lib/glossary";

/**
 * ย่อหน้าที่ศัพท์เฉพาะกดดูคำอธิบายได้ (lib/glossary.ts) — inbox 2026-11-30-home-review-r3 ข้อ 1
 * ไม่ใช่ tooltip แบบ hover: ศัพท์เป็น <button> (แตะบนมือถือ / Tab + Enter บนคีย์บอร์ด) เปิดกล่องคำอธิบายใต้ย่อหน้า
 * กล่องอยู่ในเนื้อหาปกติ (ไม่ลอย) จึงไม่ล้นจอแคบ · Esc หรือปุ่ม ✕ ปิดแล้วโฟกัสกลับศัพท์
 * ไม่มี JS = ข้อความอ่านได้ครบตามปกติ (ปุ่มแค่ไม่ทำงาน)
 */
export default function GlossaryText({ text, className }: { text: string; className?: string }) {
  const hits = findGlossaryTerms(text);
  const baseId = useId();
  const [open, setOpen] = useState<number | null>(null);
  const defId = `${baseId}-def`;

  if (hits.length === 0) return <p className={className}>{text}</p>;

  const parts: React.ReactNode[] = [];
  let at = 0;
  hits.forEach((h, i) => {
    if (h.start > at) parts.push(<Fragment key={`t${i}`}>{text.slice(at, h.start)}</Fragment>);
    parts.push(
      <button
        key={`g${i}`}
        id={`${baseId}-t${i}`}
        type="button"
        className="gl-term"
        aria-expanded={open === i}
        aria-controls={defId}
        onClick={() => setOpen((v) => (v === i ? null : i))}
        onKeyDown={(e) => e.key === "Escape" && setOpen(null)}
      >
        {text.slice(h.start, h.end)}
      </button>
    );
    at = h.end;
  });
  if (at < text.length) parts.push(<Fragment key="tail">{text.slice(at)}</Fragment>);

  const cur = open != null ? hits[open] : null;
  const close = () => {
    const i = open;
    setOpen(null);
    if (i != null) document.getElementById(`${baseId}-t${i}`)?.focus();
  };

  return (
    <>
      <p className={className}>{parts}</p>
      <div
        id={defId}
        className="gl-def"
        role="note"
        aria-live="polite"
        hidden={!cur}
        onKeyDown={(e) => e.key === "Escape" && close()}
      >
        {cur && (
          <>
            <p className="gl-def-text">
              <b>{cur.entry.term}</b> — {cur.entry.meaning}
            </p>
            <button type="button" className="gl-def-x" aria-label={`ปิดคำอธิบาย ${cur.entry.term}`} onClick={close}>
              <Icon name="x" size={14} />
            </button>
          </>
        )}
      </div>
    </>
  );
}
