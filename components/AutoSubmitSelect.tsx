"use client";

/**
 * <select> ในฟอร์ม GET ที่ส่งฟอร์มทันทีเมื่อเลือก (มี JS) — ไม่มี JS ใช้ปุ่มส่งใน <noscript> ของฟอร์มแทน
 * ใช้กับตัวเลือกหุ้นของรายการผลตรวจ (components/ClaimFeed.tsx)
 */
export default function AutoSubmitSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
