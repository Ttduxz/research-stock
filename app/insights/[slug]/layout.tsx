import { notFound } from "next/navigation";
import { getHint } from "@/lib/cached";

/**
 * ตรวจว่ามี insight นี้จริงก่อนส่งอะไรออกไป (QA r5 ข้อ 3) — เหตุผลเดียวกับ app/stock/[ticker]/layout.tsx
 * layout อยู่นอก Suspense ของ loading.tsx → slug ไม่มีจริง = ตอบ 404 ไม่ใช่ 200 + หน้า not-found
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
  if (!hint) notFound();
  return children;
}
