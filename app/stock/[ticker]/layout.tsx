import { notFound } from "next/navigation";
import { getStock } from "@/lib/cached";

/**
 * ตรวจว่ามีหุ้นนี้จริงก่อนส่งอะไรออกไป (QA r5 ข้อ 3)
 * layout อยู่นอก Suspense ของ loading.tsx ใน segment เดียวกัน → ไม่มีหุ้น = notFound() ก่อน stream เริ่ม = ตอบ 404 จริง
 * (ถ้าปล่อยให้ page เรียก notFound() เอง skeleton ถูกส่งไปพร้อมสถานะ 200 แล้ว) · getStock เป็น unstable_cache → page เรียกซ้ำไม่ยิง DB ซ้ำ
 */
export default async function StockLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ ticker: string }>;
}) {
  const { ticker } = await params;
  const stock = await getStock(decodeURIComponent(ticker).toUpperCase());
  if (!stock) notFound();
  return children;
}
