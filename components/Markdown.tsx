import { renderMarkdown, renderInlineMarkdown } from "@/lib/markdown";

/** เรนเดอร์ markdown ที่ pipeline ของเราสร้างเอง — ตัวแปลงกลางอยู่ lib/markdown.ts (h1 ในเนื้อ → h2, ตารางอยู่ในกล่องเลื่อน)
 *  level: ระดับหัวข้อบนสุดที่ยอมให้เนื้อนี้มี — ค่าเริ่มต้น 2 (ใต้ h1 ของหน้า) · เนื้อที่อยู่ใต้ h2 ของหน้า ส่ง 3 · ใต้ h3 ส่ง 4 */
export default function Markdown({ text, level = 2 }: { text: string | null; level?: number }) {
  if (!text) return null;
  return <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(text, { minLevel: level }) }} />;
}

/** markdown แบบบรรทัดเดียว — ใช้กับข้อความสั้นที่ agent เขียนปนมาร์กอัปมา (เหตุผลของไม้, ข้อสมมุติ, หลักฐาน)
 *  ถ้าปล่อยเป็น text ธรรมดา ผู้อ่านจะเห็น ** และ [..](..) ดิบๆ ซึ่งดูเหมือนหน้าพัง */
export function InlineMarkdown({ text }: { text: string | null }) {
  if (!text) return null;
  return <span className="md-inline" dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(text) }} />;
}
