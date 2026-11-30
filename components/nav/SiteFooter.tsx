import Link from "next/link";

/**
 * ส่วนท้ายทุกหน้า (docs/design-brief.md ข้อ 6.7)
 * ลิงก์เฉพาะหน้าที่มีอยู่จริง — Learn / Privacy Policy / Terms of Service ยังไม่มีหน้า จึงไม่ใส่ (ไม่ทำลิงก์ตาย)
 * ข้อความ disclaimer คงไว้ทุกหน้าเหมือนเดิม
 */
export default function SiteFooter() {
  return (
    <footer className="sf">
      <div className="sf-in">
        <div className="sf-brand">
          <span className="gn-logo sf-logo">
            Tee<span className="gn-logo-slash">/</span>Research
          </span>
          <p className="sf-desc">
            ทีมวิจัยหุ้นด้วย AI ตั้งสมมติฐานเรื่องบริษัทจากข้อมูลต้นทาง แล้วกลับมาตัดสินด้วยหลักฐานใหม่ทุกสัปดาห์
          </p>
        </div>
        <nav className="sf-links" aria-label="ลิงก์ส่วนท้าย">
          <Link href="/stocks">สำรวจหุ้น</Link>
          <Link href="/insights">Insights</Link>
          <Link href="/methodology">วิธีวิจัย</Link>
          <Link href="/track-record">ผลงานย้อนหลัง</Link>
          <Link href="/donate">สนับสนุนค่าระบบ</Link>
        </nav>
      </div>
      <p className="sf-disclaimer">
        ข้อมูลในระบบนี้สร้างโดย AI pipeline เพื่อการศึกษาเท่านั้น ไม่ใช่คำแนะนำการลงทุน
        โปรดตรวจสอบข้อมูลจากแหล่งทางการก่อนตัดสินใจใดๆ
      </p>
    </footer>
  );
}
