"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Icon, { type IconName } from "@/components/Icon";

/**
 * สวิตช์ธีมสี สว่าง / มืด / ตามระบบ (inbox 2026-12-01-dark-mode)
 * - ค่าที่เลือกเก็บใน localStorage "theme" ("light" | "dark" · ไม่มีค่า = ตามระบบ)
 * - THEME_BOOT (app/layout.tsx) ตั้ง <html data-theme data-theme-pref> ก่อนวาดครั้งแรก → ไม่มีจอกะพริบสีผิด
 *   ปุ่มที่ถูกเลือก "ดูเป็นเลือก" ด้วย CSS จาก html[data-theme-pref] (app/nav.css) จึงถูกตั้งแต่ HTML แรกก่อน hydrate
 * - radiogroup: ลูกศรซ้าย/ขวา/ขึ้น/ลง เลื่อนและเลือก · Tab เข้าออกกลุ่มทีละครั้ง (roving tabindex)
 */
export type ThemePref = "light" | "dark" | "system";
export const THEME_KEY = "theme";

const OPTIONS: { v: ThemePref; label: string; icon: IconName }[] = [
  { v: "light", label: "สว่าง", icon: "sun" },
  { v: "dark", label: "มืด", icon: "moon" },
  { v: "system", label: "ตามระบบ", icon: "monitor" },
];

function readPref(): ThemePref {
  const p = document.documentElement.dataset.themePref;
  return p === "light" || p === "dark" ? p : "system";
}

/** ใช้ค่าธีมทันที (ไม่รีโหลด) + จำไว้ในเครื่อง */
export function applyTheme(pref: ThemePref) {
  const d = document.documentElement;
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {}
  const t = pref === "system" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : pref;
  // สลับทันทีทั้งหน้า: ปิด transition ชั่วคราว (ไม่ให้แต่ละกล่องค่อย ๆ เปลี่ยนสีไม่พร้อมกัน)
  d.classList.add("theme-switching");
  d.dataset.themePref = pref;
  d.dataset.theme = t;
  void getComputedStyle(d).backgroundColor;
  requestAnimationFrame(() => requestAnimationFrame(() => d.classList.remove("theme-switching")));
  window.dispatchEvent(new CustomEvent("themechange"));
}

export default function ThemeSwitch({ className }: { className?: string }) {
  const [pref, setPref] = useState<ThemePref>("system");
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    setPref(readPref());
    const sync = () => setPref(readPref());
    // เลือกธีมในแท็บอื่น → แท็บนี้ตามทันที
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY && e.key !== null) return;
      const v = e.newValue === "light" || e.newValue === "dark" ? e.newValue : "system";
      applyTheme(v);
    };
    window.addEventListener("themechange", sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("themechange", sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const choose = (v: ThemePref, focus = false) => {
    applyTheme(v);
    setPref(v);
    if (focus) refs.current[OPTIONS.findIndex((o) => o.v === v)]?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = OPTIONS.findIndex((o) => o.v === pref);
    let n = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (i + 1) % OPTIONS.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (i - 1 + OPTIONS.length) % OPTIONS.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = OPTIONS.length - 1;
    if (n < 0) return;
    e.preventDefault();
    choose(OPTIONS[n].v, true);
  };

  return (
    <div role="radiogroup" aria-label="ธีมสี" className={`ts${className ? ` ${className}` : ""}`} onKeyDown={onKey}>
      {OPTIONS.map((o, i) => {
        const on = pref === o.v;
        return (
          <button
            key={o.v}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            className="ts-opt"
            data-v={o.v}
            onClick={() => choose(o.v)}
          >
            <Icon name={o.icon} size={16} />
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** ไอคอนของธีมปัจจุบันบนปุ่มหัวเว็บ — แสดงด้วย CSS จาก html[data-theme-pref] (ถูกตั้งแต่ก่อน hydrate) */
export function ThemeIcon() {
  return (
    <span className="ts-cur" aria-hidden="true">
      {OPTIONS.map((o) => (
        <span key={o.v} className="ts-cur-i" data-v={o.v}>
          <Icon name={o.icon} size={18} />
        </span>
      ))}
    </span>
  );
}
