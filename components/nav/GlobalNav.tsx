"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { MAIN, MORE, ADMIN, BOTTOM, PRIMARY_HREF, isActive, type NavItem } from "@/components/nav/nav-items";
import ThemeSwitch, { ThemeIcon } from "@/components/nav/ThemeSwitch";

/**
 * เมนูหลักทั้งเว็บ (docs/design-brief.md ข้อ 5, 2026-11-30 · ความกว้างแคบ: inbox 2026-11-30-home-review-r3)
 * 3 ระดับตามความกว้าง (ตัดที่ app/nav.css — จุดเบียดวัดด้วย scripts/test-responsive.mjs):
 * - desktop (≥1240px): โลโก้ · ลิงก์หลักครบ + "เพิ่มเติม" · ช่องค้นหา / ติดตาม / บัญชี
 * - แท็บเล็ต (761–1239px): โลโก้ · "สำรวจหุ้น" + ปุ่ม "เมนู" (ลิงก์ที่เหลือทั้งหมดพับเข้าไป) · ช่องค้นหา / ติดตาม / บัญชี
 * - มือถือ (≤760px): หัวเว็บ = โลโก้ + ช่องค้นหา · แถบล่าง 5 ช่อง ("สำรวจ" อยู่ในแถบเสมอ) — ช่องเมนู/บัญชี เปิดแผงที่มีทุกหน้า
 * ค้นหา = ฟอร์ม GET ไป /stocks?q= (ใช้ได้แม้ JS ยังไม่โหลด) · ไม่มีปุ่มที่ไม่ทำงาน
 * เมนูที่พับทุกอัน: aria-expanded + aria-controls · Esc ปิดแล้วโฟกัสกลับปุ่ม · แผงมือถือย้ายโฟกัสเข้า/วน Tab ในแผง
 */

type Props = {
  email: string | null;
  admin: boolean;
  signOutAction: () => Promise<void>;
};

/** dropdown: ปิดเมื่อกดนอกกล่อง / Esc (โฟกัสกลับปุ่ม) / เปลี่ยนหน้า */
function useDisclosure(pathname: string) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      btnRef.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref, btnRef };
}

function Logo() {
  return (
    <Link href="/" className="gn-logo" aria-label="Tee/Research หน้าแรก">
      Tee<span className="gn-logo-slash">/</span>Research
    </Link>
  );
}

function SearchForm({ id }: { id: string }) {
  return (
    <form className="gn-search" action="/stocks" method="get" role="search">
      <label htmlFor={id} className="u-sr">
        ค้นหาหุ้น
      </label>
      <Icon name="search" size={16} className="gn-search-ico" />
      <input id={id} name="q" type="search" placeholder="ค้นหา ticker หรือชื่อบริษัท" autoComplete="off" enterKeyHint="search" />
    </form>
  );
}

function MenuRow({ item, path, onNav }: { item: NavItem; path: string; onNav?: () => void }) {
  const on = isActive(item.href, path);
  return (
    <Link href={item.href} className={`gn-row${on ? " on" : ""}`} aria-current={on ? "page" : undefined} onClick={onNav}>
      <span className="gn-row-ico">
        <Icon name={item.icon} size={18} />
      </span>
      <span className="gn-row-text">
        <span className="gn-row-label">{item.label}</span>
        {item.desc && <span className="gn-row-desc">{item.desc}</span>}
      </span>
    </Link>
  );
}

function Dropdown({
  id,
  label,
  buttonClass,
  className,
  path,
  align = "start",
  caret = true,
  children,
}: {
  id: string;
  label: ReactNode;
  buttonClass: string;
  className?: string;
  path: string;
  align?: "start" | "end";
  caret?: boolean;
  children: ReactNode;
}) {
  const { open, setOpen, ref, btnRef } = useDisclosure(path);
  return (
    <div className={`gn-dd${className ? ` ${className}` : ""}`} ref={ref}>
      <button
        type="button"
        ref={btnRef}
        className={buttonClass}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        {caret && <Icon name="chevron-down" size={14} className="gn-caret" />}
      </button>
      <div id={id} className={`gn-dd-panel gn-dd-${align}`} hidden={!open}>
        {children}
      </div>
    </div>
  );
}

/** ปุ่มธีมสีบนหัวเว็บ (desktop/แท็บเล็ต · หน้า login ทุกขนาด) — มือถืออยู่ในแผง "เมนูทั้งหมด" */
function ThemeMenu({ path }: { path: string }) {
  return (
    <Dropdown
      id="gn-theme-panel"
      label={
        <>
          <ThemeIcon />
          <span className="u-sr">ธีมสี</span>
        </>
      }
      className="gn-theme"
      buttonClass="gn-theme-btn"
      path={path}
      align="end"
      caret={false}
    >
      <p className="gn-dd-h">ธีมสี</p>
      <ThemeSwitch className="ts-col" />
    </Dropdown>
  );
}

export default function GlobalNav({ email, admin, signOutAction }: Props) {
  const pathname = usePathname() ?? "/";
  const [sheet, setSheet] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setSheet(false), [pathname]);
  useEffect(() => {
    document.documentElement.classList.toggle("gn-sheet-open", sheet);
    if (!sheet) return;
    const panel = sheetRef.current;
    const focusables = () =>
      panel ? [...panel.querySelectorAll<HTMLElement>("a[href], button:not([disabled]):not([tabindex='-1']), input")].filter((el) => el.offsetParent !== null) : [];
    // เปิดแผง → โฟกัสรายการแรก (คีย์บอร์ด/screen reader อยู่ในแผงทันที)
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSheet(false);
        sheetBtnRef.current?.focus();
        return;
      }
      // dialog แบบ modal: Tab วนอยู่ในแผง
      if (e.key !== "Tab") return;
      const list = focusables();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet]);
  const closeSheet = () => {
    setSheet(false);
    sheetBtnRef.current?.focus();
  };

  // หน้า /login — มีแค่โลโก้ (ทุกหน้าอื่นต้อง login ก่อนอยู่แล้ว)
  if (!email && pathname === "/login") {
    return (
      <header className="gn">
        <div className="gn-in">
          <Logo />
          <div className="gn-right gn-right-login">
            <ThemeMenu path={pathname} />
          </div>
        </div>
      </header>
    );
  }
  // ผู้เข้าชมแบบ preview (ไม่มี session): เมนูอ่านรายงานครบ แต่ไม่มีของที่ผูกกับอีเมล (ติดตาม/บัญชี)
  const guest = !email;
  const moreActive = MORE.some((m) => isActive(m.href, pathname));
  const menuActive = moreActive || MAIN.some((m) => m.href !== PRIMARY_HREF && isActive(m.href, pathname));
  const signOut = (
    <form action={signOutAction}>
      <button type="submit" className="gn-signout">
        <Icon name="logout" size={16} />
        ออกจากระบบ
      </button>
    </form>
  );

  return (
    <>
      <header className="gn">
        <div className="gn-in">
          <Logo />

          <nav className="gn-main" aria-label="เมนูหลัก">
            {MAIN.map(({ href, label }) => {
              const on = isActive(href, pathname);
              // "สำรวจหุ้น" = ทางหลัก อยู่ในแถบทุกขนาด desktop/แท็บเล็ต · ลิงก์อื่นพับเข้า "เมนู" เมื่อจอแคบ
              const primary = href === PRIMARY_HREF;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`gn-link${primary ? " gn-primary" : " gn-full"}${on ? " on" : ""}`}
                  aria-current={on ? "page" : undefined}
                >
                  {label}
                </Link>
              );
            })}
            <Dropdown
              id="gn-more-panel"
              label="เพิ่มเติม"
              className="gn-full"
              buttonClass={`gn-link gn-more${moreActive ? " on" : ""}`}
              path={pathname}
            >
              {MORE.map((m) => (
                <MenuRow key={m.href} item={m} path={pathname} />
              ))}
            </Dropdown>
            {/* แท็บเล็ต: ทุกหน้า (ยกเว้น "สำรวจหุ้น" ที่อยู่ในแถบแล้ว) อยู่ในปุ่มเดียว */}
            <Dropdown
              id="gn-menu-panel"
              label={
                <>
                  <Icon name="menu" size={18} />
                  เมนู
                </>
              }
              className="gn-compact"
              buttonClass={`gn-link gn-menu-btn${menuActive ? " on" : ""}`}
              path={pathname}
            >
              <div className="gn-dd-sec">
                <p className="gn-dd-h">อ่านรายงาน</p>
                {MAIN.filter((m) => m.href !== PRIMARY_HREF).map((m) => (
                  <MenuRow key={m.href} item={m} path={pathname} />
                ))}
              </div>
              <div className="gn-dd-sec">
                <p className="gn-dd-h">เพิ่มเติม</p>
                {MORE.map((m) => (
                  <MenuRow key={m.href} item={m} path={pathname} />
                ))}
              </div>
            </Dropdown>
          </nav>

          <div className="gn-right">
            <SearchForm id="gn-q" />
            <ThemeMenu path={pathname} />
            {guest ? (
              <Link href="/login" className="ui-btn ui-btn-ghost gn-login">
                เข้าสู่ระบบ
              </Link>
            ) : (
              <>
              <Link
                href="/watchlist"
                aria-label="ที่ติดตาม"
                className={`gn-watch${isActive("/watchlist", pathname) ? " on" : ""}`}
                aria-current={isActive("/watchlist", pathname) ? "page" : undefined}
              >
                <Icon name="star" size={16} />
                <span>ที่ติดตาม</span>
              </Link>
              <Dropdown
                id="gn-account-panel"
                label={
                  <>
                    <span className="gn-avatar" aria-hidden="true">
                      {(email ?? "?").slice(0, 1).toUpperCase()}
                    </span>
                    <span className="u-sr">บัญชีของฉัน</span>
                  </>
                }
                buttonClass="gn-account"
                path={pathname}
                align="end"
              >
                <p className="gn-email" title={email}>
                  {email}
                </p>
                {admin && (
                  <div className="gn-dd-sec">
                    <p className="gn-dd-h">ผู้ดูแล</p>
                    {ADMIN.map((m) => (
                      <MenuRow key={m.href} item={m} path={pathname} />
                    ))}
                  </div>
                )}
                {signOut}
              </Dropdown>
              </>
            )}
          </div>
        </div>
      </header>

      {/* มือถือ: แถบล่าง */}
      <nav className="gn-bottom" aria-label="เมนูหลัก (มือถือ)">
        {BOTTOM.filter((b) => !guest || b.href !== "/watchlist").map(({ href, label, icon }) => {
          const on = isActive(href, pathname);
          return (
            <Link key={href} href={href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
              <Icon name={icon} size={22} />
              <span>{label}</span>
            </Link>
          );
        })}
        {guest && (
          <Link href="/track-record" className={isActive("/track-record", pathname) ? "on" : undefined}>
            <Icon name="check-badge" size={22} />
            <span>ผลงาน</span>
          </Link>
        )}
        <button
          type="button"
          ref={sheetBtnRef}
          className={sheet ? "on" : undefined}
          aria-expanded={sheet}
          aria-controls="gn-sheet"
          onClick={() => setSheet((v) => !v)}
        >
          <Icon name={sheet ? "x" : "menu"} size={22} />
          <span>เมนู</span>
        </button>
      </nav>

      <div
        id="gn-sheet"
        ref={sheetRef}
        className="gn-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gn-sheet-title"
        hidden={!sheet}
      >
        <div className="gn-sheet-head">
          <p id="gn-sheet-title" className="gn-sheet-title">
            เมนูทั้งหมด
          </p>
          <button type="button" className="gn-icon-btn" aria-label="ปิดเมนู" onClick={closeSheet}>
            <Icon name="x" size={20} />
          </button>
        </div>
        {email && (
          <p className="gn-email" title={email}>
            {email}
          </p>
        )}
        <div className="gn-dd-sec">
          <p className="gn-dd-h">อ่านรายงาน</p>
          {MAIN.map((m) => (
            <MenuRow key={m.href} item={m} path={pathname} />
          ))}
        </div>
        <div className="gn-dd-sec">
          <p className="gn-dd-h">เพิ่มเติม</p>
          {MORE.map((m) => (
            <MenuRow key={m.href} item={m} path={pathname} />
          ))}
        </div>
        {admin && (
          <div className="gn-dd-sec">
            <p className="gn-dd-h">ผู้ดูแล</p>
            {ADMIN.map((m) => (
              <MenuRow key={m.href} item={m} path={pathname} />
            ))}
          </div>
        )}
        <div className="gn-dd-sec gn-sheet-theme">
          <p className="gn-dd-h">ธีมสี</p>
          <ThemeSwitch className="ts-row" />
        </div>
        {guest ? (
          <Link href="/login" className="gn-signout">
            <Icon name="user" size={16} />
            เข้าสู่ระบบ
          </Link>
        ) : (
          signOut
        )}
      </div>
      {sheet && <div className="gn-backdrop" onClick={closeSheet} aria-hidden="true" />}
    </>
  );
}
