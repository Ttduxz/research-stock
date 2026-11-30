import { NextResponse } from "next/server";
import { marked } from "marked";
import { getTrackRecordDetails } from "@/lib/cached";
import { fmtDate } from "@/lib/stock-price";
import type { ClaimDetailData } from "@/lib/track-claim";

export const dynamic = "force-dynamic";

/**
 * รายละเอียดเต็มของผลตรวจหนึ่งข้อ — หน้าต่างในหน้า /track-record โหลดเมื่อผู้อ่านกดเปิดเท่านั้น
 * (เดิมส่งข้อความเต็ม + หลักฐานของทุกการ์ดมากับหน้า · inbox 2026-11-30-redesign-all-pages ขั้น C)
 * อยู่หลัง middleware เดียวกับหน้าเว็บ (ต้อง login หรือ preview) · อ่านอย่างเดียว · id ต้องเป็นผลตรวจที่มีจริง
 */
const inline = (md: string | null | undefined): string | null => {
  if (!md) return null;
  // escape ~ กัน GFM ตีความ "~46x" เป็น strikethrough — เหมือน components/Markdown.tsx
  return marked.parseInline(md.replace(/~/g, "\\~"), { async: false }) as string;
};

function sourcesOf(json: string | null): ClaimDetailData["sources"] {
  try {
    const list = json ? (JSON.parse(json) as { title?: string; url?: string; published_at?: string }[]) : [];
    return (list ?? [])
      .filter((s) => typeof s?.url === "string" && /^https?:\/\//.test(s.url))
      .map((s) => {
        let host = s.url!;
        try {
          host = new URL(s.url!).hostname.replace(/^www\./, "");
        } catch {
          // ใช้ url ตรงๆ
        }
        return { title: s.title || host, url: s.url!, publishedAt: s.published_at ?? null };
      });
  } catch {
    return [];
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const [r] = await getTrackRecordDetails([id]);
  if (!r) return NextResponse.json({ error: "not found" }, { status: 404 });

  const explained = !!(r.if_md && r.then_md && r.because_md);
  const data: ClaimDetailData = {
    id,
    ticker: r.ticker,
    theoryTitle: r.theory_title,
    originRunDate: r.origin_run_date ? fmtDate(r.origin_run_date) : null,
    reviewDate: r.review_date ? fmtDate(r.review_date) : null,
    confidence: r.confidence,
    impact: r.impact,
    explained,
    believedHtml: inline(explained ? r.if_md : r.claim) ?? "",
    thenHtml: explained ? inline(r.then_md) : null,
    reasonHtml: inline(explained ? r.because_md : r.evidence_md),
    soHtml: explained ? inline(r.so_md) : null,
    claimHtml: explained ? inline(r.claim) : null,
    evidenceHtml: explained ? inline(r.evidence_md) : null,
    sources: sourcesOf(r.sources_json),
  };
  return NextResponse.json(data, { headers: { "Cache-Control": "private, max-age=300" } });
}
