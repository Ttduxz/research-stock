"use client";

import { useEffect, useRef } from "react";

/**
 * ตัวช่วยฝั่ง browser ของหน้าหุ้น (/stock/[ticker] · docs/design-brief.md PAGE 3)
 * 1) ลิงก์ที่มี #id (เช่น #theories, #pl, #entry-plan) ยังใช้ได้: เปิด <details> ที่ห่อ id นั้นทุกชั้นแล้วเลื่อนไปหา
 * 2) เมนูในหน้า (.sd-toc a[href^="#"]) บอกหัวข้อที่กำลังอ่าน (aria-current) — ไม่มี JS ก็ยังกดลิงก์ได้ตามปกติ
 * เนื้อหาทั้งหมด server render · <details> เปิด/ปิดได้เองโดยไม่ต้องพึ่ง JS
 */
export default function StockSections({
  children,
  className,
  toc = ".sd-toc",
}: {
  children: React.ReactNode;
  className?: string;
  /** selector ของเมนูในหน้า — หน้ารายงาน insight ใช้ ".ins-toc" (app/insights/[slug]) */
  toc?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const openFor = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      if (!el || !ref.current?.contains(el)) return;
      let d: HTMLDetailsElement | null = el instanceof HTMLDetailsElement ? el : el.closest("details");
      while (d) {
        d.open = true;
        d = d.parentElement?.closest("details") ?? null;
      }
      requestAnimationFrame(() => el.scrollIntoView({ block: "start" }));
    };
    openFor();
    window.addEventListener("hashchange", openFor);
    return () => window.removeEventListener("hashchange", openFor);
  }, []);

  useEffect(() => {
    const root = ref.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>(`${toc} a[href^='#']`));
    const secs = links
      .map((a) => document.getElementById(a.getAttribute("href")!.slice(1)))
      .filter((x): x is HTMLElement => !!x);
    if (secs.length === 0) return;
    const visible = new Map<string, boolean>();
    const mark = () => {
      const cur = secs.find((s) => visible.get(s.id))?.id ?? null;
      for (const a of links) {
        if (a.getAttribute("href") === `#${cur}`) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      }
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target.id, e.isIntersecting);
        mark();
      },
      // ถือว่า "กำลังอ่าน" เมื่อหัวข้อผ่านแถบบนสุดของจอ (ใต้หัวเว็บ + เมนูในหน้า)
      { rootMargin: "-140px 0px -55% 0px" }
    );
    secs.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [toc]);

  return (
    <div className={className} ref={ref}>
      {children}
    </div>
  );
}
