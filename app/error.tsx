"use client";

import Link from "next/link";

/**
 * ข้อมูลโหลดไม่สำเร็จ (DB ช้า/ล่ม/ตอบผิดพลาด) — แทนที่ skeleton ค้างหรือหน้าเปล่า (QA r5 ข้อ 3)
 * ครอบทุกหน้าใต้ root layout (หัวเว็บ/เมนูยังอยู่) · ไม่แสดงรายละเอียด error ให้ผู้ใช้ (มีแค่รหัสอ้างอิง digest ถ้ามี)
 */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="st-page" aria-labelledby="st-title" role="alert">
      <p className="st-code">โหลดข้อมูลไม่สำเร็จ</p>
      <h1 id="st-title">ยังเปิดหน้านี้ไม่ได้ในตอนนี้</h1>
      <p className="st-text">ระบบดึงข้อมูลจากฐานข้อมูลไม่ทัน หรือฐานข้อมูลไม่ตอบชั่วคราว ข้อมูลไม่ได้หายไป ลองใหม่อีกครั้งในอีกสักครู่</p>
      <div className="st-actions">
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => reset()}>
          ลองอีกครั้ง
        </button>
        <Link className="ui-btn ui-btn-ghost" href="/">
          กลับหน้าแรก
        </Link>
      </div>
      {error.digest && <p className="st-ref">รหัสอ้างอิง {error.digest}</p>}
    </section>
  );
}
