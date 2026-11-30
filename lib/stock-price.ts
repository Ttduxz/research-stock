import type { StockOverview } from "@/lib/db";
import { getLatestQuotes, type Quote } from "@/lib/quote";

/**
 * ราคาที่หน้ารวมหุ้นใช้ (หน้าแรก + /stocks) — ย้ายมาจาก app/page.tsx เดิม พฤติกรรมเหมือนเดิมทุกอย่าง
 * - ราคาสดจาก lib/quote.ts มีเพดานเวลา: ดึงไม่ทัน/ดึงไม่ได้ = ใช้ราคาจาก DB หน้าไม่พัง
 * - ราคาจาก DB: รอบทบทวนถ้าใหม่กว่ารายงานเต็มครั้งล่าสุด (ทบทวนไม่สร้าง run ใหม่)
 */

/** ราคาสดต้องไม่ทำให้หน้าช้า — รอไม่เกินนี้ ที่ยังไม่มาใช้ราคาจากรอบทบทวน/รายงานแทน */
export const QUOTE_WAIT_MS = 2500;

export async function quotesWithin(tickers: string[], ms = QUOTE_WAIT_MS): Promise<Map<string, Quote>> {
  const empty = new Map<string, Quote>();
  if (tickers.length === 0) return empty;
  return Promise.race([
    getLatestQuotes(tickers).catch(() => empty),
    new Promise<Map<string, Quote>>((r) => setTimeout(() => r(empty), ms)),
  ]);
}

/** ราคา + วันที่ของราคาจาก DB (ไม่ใช่ราคาสด) */
export function dbPriceOf(s: StockOverview): { price: number | null; date: string | null } {
  const reviewIsNewer = !!s.latest_review_date && (!s.latest_run_date || s.latest_review_date > s.latest_run_date);
  return reviewIsNewer
    ? { price: s.latest_review_price ?? s.latest_price, date: s.latest_review_date }
    : { price: s.latest_price, date: s.latest_run_date };
}

/** วันที่ล่าสุดที่หุ้นตัวนี้มีงานวิจัย (รายงานเต็มหรือรอบทบทวน) — 'YYYY-MM-DD' หรือ null */
export function lastResearchDate(s: StockOverview): string | null {
  const a = s.latest_run_date ?? "";
  const b = s.latest_review_date ?? "";
  return (a > b ? a : b) || null;
}

/** วันที่ 'YYYY-MM-DD' → "18 ก.ย." (วันตามปฏิทิน อ่านเป็น UTC กันเลื่อนวัน) */
export const fmtDay = (d: string) =>
  new Date(d.slice(0, 10) + "T00:00:00Z").toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short" });

/** วันที่ 'YYYY-MM-DD' → "18 ก.ย. 2569" */
export const fmtDate = (d: string) =>
  new Date(d.slice(0, 10) + "T00:00:00Z").toLocaleDateString("th-TH", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
