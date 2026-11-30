/**
 * ความหมายของผลตรวจรายข้อในหน้า /track-record — ใช้ทั้งหน้า (server) และหน้าต่างรายละเอียด (client)
 *
 * ต้องแยกฝั่ง risk เพราะความหมายกลับกัน: สมมติฐานที่ "ยืนยัน" = ข้อสรุปถูก
 * แต่ความเสี่ยงที่ "ยืนยัน" = เรื่องร้ายเกิดจริง (lib/track-record.ts)
 * ชื่อสถานะของสมมติฐานหลักใช้ชุดเดียวกับหน้าแรก (components/home/status.ts): ยืนยันแล้ว / อ่อนลง / ถูกหักล้าง / รอผล
 */
import type { Tone } from "@/lib/track-record";

export type FeedGroup = "wrong" | "risk-hit" | "weak" | "right" | "risk-miss" | "wait";

export interface ClaimLike {
  status: string;
  claim_type: string;
  impact: string | null;
}

export function feedGroup(r: ClaimLike): FeedGroup {
  if (r.status === "too-early") return "wait";
  if (r.claim_type === "risk") {
    // ใช้ impact ที่ reviewer ระบุก่อน — risk บางข้อคือ "ความเสี่ยงที่ทฤษฎีจะผิด" ซึ่งเกิดจริงแล้วกลับดีต่อหุ้น
    if (r.impact) return r.impact === "good" ? "risk-miss" : "risk-hit";
    return r.status === "confirmed" ? "risk-hit" : "risk-miss";
  }
  if (r.status === "broken") return "wrong";
  if (r.status === "weakened") return "weak";
  return "right";
}

const IMPACT_TONE: Record<string, Tone> = { good: "good", bad: "bad", mixed: "warn" };
export const IMPACT_LABEL: Record<string, string> = { good: "ดีต่อหุ้น", bad: "ร้ายต่อหุ้น", mixed: "ปนกัน" };

/** ผล + โทนสีของแต่ละข้อ — สมมติฐาน: สีบอกว่าข้อสรุปถูกไหม · ความเสี่ยง: สีบอกว่าดี/ร้ายต่อหุ้น (ตาม impact) */
export function outcomeOf(r: ClaimLike): { text: string; tone: Tone } {
  const risk = r.claim_type === "risk";
  let o: { text: string; tone: Tone };
  switch (r.status) {
    case "confirmed":
      o = risk ? { text: "เกิดจริง", tone: "bad" } : { text: "ยืนยันแล้ว", tone: "good" };
      break;
    case "weakened":
      o = risk ? { text: "โอกาสเกิดลดลง", tone: "good" } : { text: "อ่อนลง", tone: "warn" };
      break;
    case "broken":
      o = risk ? { text: "ไม่เกิด", tone: "good" } : { text: "ถูกหักล้าง", tone: "bad" };
      break;
    default:
      return { text: "รอผล", tone: "unknown" };
  }
  if (risk && r.impact) o = { ...o, tone: IMPACT_TONE[r.impact] ?? o.tone };
  return o;
}

export const CLAIM_TYPE_SHORT: Record<string, string> = {
  assumption: "ข้อสมมุติ",
  catalyst: "ปัจจัยกระตุ้น",
  risk: "ความเสี่ยงที่เตือนไว้",
};

/** ข้อมูลรายละเอียดที่ /api/track-record/[id] ส่งให้หน้าต่าง (markdown แปลงเป็น HTML ฝั่ง server แล้ว) */
export interface ClaimDetailData {
  id: number;
  ticker: string;
  theoryTitle: string | null;
  originRunDate: string | null;
  reviewDate: string | null;
  confidence: number | null;
  impact: string | null;
  /** มีคำอธิบาย 4 ช่อง (ถ้า → จะส่งผล / เพราะ → ส่งผลให้) — แถวเก่าไม่มี ใช้ข้อความเดิม + เหตุผลของผู้ตรวจ */
  explained: boolean;
  believedHtml: string;
  thenHtml: string | null;
  reasonHtml: string | null;
  soHtml: string | null;
  /** ข้อความเดิมในรายงาน (ตรงตัว) + เหตุผลฉบับเต็มของผู้ตรวจ — มีเฉพาะแถวที่มีคำอธิบาย 4 ช่อง */
  claimHtml: string | null;
  evidenceHtml: string | null;
  sources: { title: string; url: string; publishedAt: string | null }[];
}

/** ตัดมาร์กอัปออกจากข้อความย่อบนการ์ด (ข้อความถูกตัดความยาวแล้ว ถ้าปล่อยมาร์กอัปจะเห็น ** หรือ [..]( ค้าง) */
export function plainPreview(md: string | null | undefined, max: number, sourceCut = false): string {
  if (!md) return "";
  const t = md
    .replace(/\[([^\]]*)\]\([^)]*\)?/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= max) return sourceCut ? `${t}…` : t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).trim()}…`;
}
