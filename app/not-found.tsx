import type { Metadata } from "next";
import Link from "next/link";

// หน้าไม่พบ (path ไม่มีจริง · หุ้น/insight ที่ไม่มีในระบบ) — ตอบ 404 · h1 หน้าละ 1 ตัว · ภาษาเรียบ ๆ (QA r5 ข้อ 3)
export const metadata: Metadata = { title: "ไม่พบหน้านี้ | Tee Stock Research", robots: { index: false } };

export default function NotFound() {
  return (
    <section className="st-page" aria-labelledby="st-title">
      <p className="st-code">404</p>
      <h1 id="st-title">ไม่พบหน้านี้</h1>
      <p className="st-text">ลิงก์อาจพิมพ์ผิด หรือหุ้น/รายงานนี้ยังไม่มีในระบบ ลองค้นจากรายชื่อหุ้นหรือกลับไปหน้าแรก</p>
      <div className="st-actions">
        <Link className="ui-btn ui-btn-primary" href="/stocks">
          สำรวจหุ้น
        </Link>
        <Link className="ui-btn ui-btn-ghost" href="/">
          กลับหน้าแรก
        </Link>
      </div>
    </section>
  );
}
