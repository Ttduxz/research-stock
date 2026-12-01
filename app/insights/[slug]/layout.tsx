import { notFound, redirect } from "next/navigation";
import { getHint, listHints } from "@/lib/cached";

/**
 * ตรวจว่ามี insight นี้จริงก่อนส่งอะไรออกไป (QA r5 ข้อ 3) — เหตุผลเดียวกับ app/stock/[ticker]/layout.tsx
 * layout อยู่นอก Suspense ของ loading.tsx → slug ไม่มีจริง = ตอบ 404 ไม่ใช่ 200 + หน้า not-found
 *
 * slug แบบย่อ: เนื้อรายงานที่ agent เขียนบางฉบับลิงก์ด้วยต้นของ slug (เช่น /insights/us-midterms-2026 ใน MU/ASML
 * แต่ slug จริงคือ us-midterms-2026-democrats-win-congress) — ข้อมูลวิจัยห้ามแก้ใน DB จึงพาไปเรื่องจริงที่นี่
 * เฉพาะเมื่อมี slug เดียวที่ขึ้นต้นด้วย "<slug>-" (ไม่เดาเมื่อกำกวม) · 307 ไม่ใช่ถาวร เผื่อวันหลังมี slug นั้นจริง
 */
export default async function InsightLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hint = await getHint(slug);
  if (!hint) {
    const all = await listHints().catch(() => []);
    const hits = all.filter((h) => h.slug.startsWith(`${slug}-`));
    if (hits.length === 1) redirect(`/insights/${hits[0].slug}`);
    notFound();
  }
  return children;
}
