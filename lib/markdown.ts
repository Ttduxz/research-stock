import { marked, type Token } from "marked";

/**
 * ตัวเรนเดอร์ markdown กลาง — ทุกที่ที่แปลงเนื้อหาจาก pipeline (รายงานหุ้น, research พิเศษ, insight) เป็น HTML ผ่านที่นี่
 * (inbox 2026-12-01-final-qa-r5 ข้อ 2) แก้ที่ต้นเหตุครั้งเดียวแทนการไล่ปะทีละหน้า:
 *
 * 1) หัวข้อ: หน้าเว็บมี h1 ของหน้าเองแล้ว (ชื่อหุ้น/ชื่อรายงาน) — h1 ในเนื้อ markdown ทำให้หน้ามี h1 ซ้ำ
 *    → เลื่อนหัวข้อทั้งเอกสารลงให้หัวข้อบนสุดของเอกสารอยู่ที่ minLevel (ค่าเริ่มต้น 2: h1 → h2)
 *    ลำดับชั้นภายในเอกสารคงเดิม (h1/h2/h3 → h2/h3/h4) · เอกสารที่หัวข้อบนสุดลึกกว่า minLevel อยู่แล้วไม่ถูกแตะ
 *    ที่ที่ markdown อยู่ใต้หัวข้อของหน้าลึกกว่านั้น (เช่นในการ์ดสมมติฐาน h3) ส่ง minLevel ลึกขึ้น — หัวข้อไม่กระโดดชั้น
 * 2) ตาราง: ห่อทุก <table> ด้วยกล่องเลื่อนแนวนอนของตัวเอง (.md-table) — ตารางกว้างบนจอมือถือเลื่อนในกล่อง ไม่ดันทั้งหน้า
 * 3) escape ~ กัน GFM ตีความ "~46x" / "~4 ปี" (เครื่องหมายประมาณ) เป็น strikethrough
 */

type Heading = Token & { depth: number };
const escapeTilde = (md: string) => md.replace(/~/g, "\\~");

/** จำนวนขั้นที่ต้องเลื่อนหัวข้อของเอกสารนี้ให้หัวข้อบนสุดอยู่ที่ minLevel
 *  ใช้ตรงกับเอกสารที่ถูกแบ่งเป็นหลายท่อน (insight) ให้ทุกท่อนเลื่อนเท่ากัน */
export function headingShift(md: string | null | undefined, minLevel = 2): number {
  if (!md) return 0;
  let top = 7;
  marked.walkTokens(marked.lexer(escapeTilde(md)), (t) => {
    if (t.type === "heading") top = Math.min(top, (t as Heading).depth);
  });
  return top > 6 ? 0 : Math.max(0, minLevel - top);
}

/** ห่อตารางด้วยกล่องเลื่อนแนวนอน · tabindex ให้คนใช้คีย์บอร์ดเลื่อนกล่องได้ */
const wrapTables = (html: string) =>
  html
    .replace(/<table>/g, '<div class="md-table" role="region" aria-label="ตาราง (เลื่อนแนวนอนได้)" tabindex="0"><table>')
    .replace(/<\/table>/g, "</table></div>");

/** markdown แบบบล็อก → HTML
 *  minLevel: ระดับหัวข้อบนสุดที่ยอมให้มีในเนื้อนี้ (2 = ใต้ h1 ของหน้า) · shift: ส่งเองเมื่อเอกสารถูกแบ่งท่อน */
export function renderMarkdown(md: string, opts: { minLevel?: number; shift?: number } = {}): string {
  const tokens = marked.lexer(escapeTilde(md));
  const shift = opts.shift ?? headingShift(md, opts.minLevel ?? 2);
  if (shift > 0) {
    marked.walkTokens(tokens, (t) => {
      if (t.type === "heading") (t as Heading).depth = Math.min(6, (t as Heading).depth + shift);
    });
  }
  return wrapTables(marked.parser(tokens));
}

/** markdown บรรทัดเดียว (ไม่มีหัวข้อ/ตาราง) */
export function renderInlineMarkdown(md: string): string {
  return marked.parseInline(escapeTilde(md), { async: false }) as string;
}
