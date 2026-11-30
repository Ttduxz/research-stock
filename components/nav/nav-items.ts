import type { IconName } from "@/components/Icon";

/**
 * ลิงก์ของเมนูหลัก (docs/design-brief.md ข้อ 5) — ทุกลิงก์ชี้หน้าที่มีอยู่จริง
 * "Learn" ยังไม่มีหน้า/เนื้อหา → ซ่อนไว้ตาม brief ข้อ 7 ("hide the navigation item until content exists")
 * ช่องที่ brief ให้ Learn ในมือถือ ใช้ Insights แทน · "วิธีวิจัย" (/methodology) = หน้าวิธีวิจัยที่สร้างจากเนื้อหา pipeline จริง (2026-11-30 r2)
 */
export interface NavItem {
  href: string;
  label: string;
  desc?: string;
  icon: IconName;
}

/** กลางแถบ (desktop) */
export const MAIN: NavItem[] = [
  { href: "/", label: "ภาพรวม", icon: "home" },
  { href: "/stocks", label: "สำรวจหุ้น", icon: "compass" },
  { href: "/insights", label: "Insights", icon: "bulb" },
  { href: "/track-record", label: "ผลงานย้อนหลัง", icon: "check-badge" },
  { href: "/methodology", label: "วิธีวิจัย", icon: "book" },
];

/** ทางหลักของเว็บ ("สำรวจหุ้น") — อยู่ในแถบทุกขนาดจอ ไม่ถูกพับเข้าเมนู (inbox 2026-11-30-home-review-r3) */
export const PRIMARY_HREF = "/stocks";

/** เมนู "เพิ่มเติม" — หน้าที่มีอยู่แต่เปิดไม่บ่อย */
export const MORE: NavItem[] = [
  { href: "/best-price", label: "ราคาน่าสนใจ", desc: "จัดอันดับจากราคาตลาดตอนนี้", icon: "trophy" },
  { href: "/request", label: "ขอให้วิเคราะห์หุ้น", desc: "ส่ง ticker ที่ยังไม่มีในระบบ", icon: "plus-circle" },
  { href: "/connect", label: "เชื่อมต่อ AI", desc: "ให้ Claude หรือ ChatGPT อ่านรายงานผ่าน MCP", icon: "plug" },
  { href: "/donate", label: "สนับสนุนค่าระบบ", desc: "PromptPay", icon: "heart" },
];

export const ADMIN: NavItem[] = [
  { href: "/admin/logs", label: "Log การเข้าใช้", icon: "list" },
  { href: "/admin/requests", label: "คำขอวิเคราะห์หุ้น", icon: "inbox" },
];

/** แถบล่างมือถือ — brief: Home / Explore / Watchlist / Learn / Profile (Learn → Insights) */
export const BOTTOM: NavItem[] = [
  { href: "/", label: "ภาพรวม", icon: "home" },
  { href: "/stocks", label: "สำรวจ", icon: "compass" },
  { href: "/watchlist", label: "ติดตาม", icon: "star" },
  { href: "/insights", label: "Insights", icon: "bulb" },
];

/** หน้าย่อยนับเป็นหมวดเดียวกับหน้าแม่ · หน้าหุ้นรายตัว (/stock/X) นับเป็น "สำรวจหุ้น" · หน้าแรกต้องตรงเป๊ะ */
export function isActive(href: string, path: string): boolean {
  if (href === "/") return path === "/";
  if (href === "/stocks") return path === "/stocks" || path.startsWith("/stock/");
  return path === href || path.startsWith(href + "/");
}
