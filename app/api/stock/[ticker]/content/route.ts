import { NextResponse } from "next/server";
import { getRunBundle } from "@/lib/cached";
import { renderMarkdown } from "@/lib/markdown";

export const dynamic = "force-dynamic";

/**
 * เนื้อหาที่พับไว้ในหน้าหุ้น — โหลดเมื่อผู้อ่านกดเปิดเท่านั้น (components/LazyDetails.tsx · inbox 2026-12-01-final-qa-r5 ข้อ 2)
 *   ?run=<id>&part=analysis        บทวิเคราะห์ฉบับเต็ม (analyses.content_md)
 *   ?run=<id>&part=item&id=<id>    เนื้อหาของแหล่งข้อมูล 1 รายการ (research_items.content_md)
 * เดิมส่งมากับหน้าทั้งก้อน (HTML + สำเนาใน RSC payload = ~2 เท่าของเนื้อ) ทั้งที่ปิดอยู่ — NVDA ราว 130KB จาก 596KB
 * อยู่หลัง middleware เดียวกับหน้าเว็บ (ต้อง login หรือ preview) · อ่านอย่างเดียว · run ต้องเป็นของ ticker นี้ · item ต้องอยู่ใน run นี้
 * แปลง markdown ด้วยตัวแปลงกลางตัวเดียวกับหน้า (lib/markdown.ts) — หัวข้อเริ่มที่ h3 (อยู่ใต้ h2 ของ section)
 */
export async function GET(req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker: raw } = await params;
  const ticker = decodeURIComponent(raw).toUpperCase();
  const q = new URL(req.url).searchParams;
  const runId = Number(q.get("run"));
  const part = q.get("part");
  if (!Number.isInteger(runId) || runId <= 0 || (part !== "analysis" && part !== "item"))
    return NextResponse.json({ error: "bad request" }, { status: 400 });

  const bundle = await getRunBundle(runId);
  if (!bundle?.run || bundle.run.ticker.toUpperCase() !== ticker) return NextResponse.json({ error: "not found" }, { status: 404 });

  let md: string | null = null;
  if (part === "analysis") md = bundle.analysis?.content_md ?? null;
  else {
    const itemId = Number(q.get("id"));
    md = bundle.items.find((i) => i.id === itemId)?.content_md ?? null;
  }
  if (md == null) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ html: renderMarkdown(md, { minLevel: 3 }) }, { headers: { "Cache-Control": "private, max-age=300" } });
}
