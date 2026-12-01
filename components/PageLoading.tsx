/**
 * โครงหน้าระหว่างรอข้อมูล — แสดงทันทีที่กดลิงก์ (หัวเว็บ + แถบเมนูยังอยู่)
 * เดิมอยู่ที่ app/loading.tsx (root) แต่ loading ที่ root ห่อทุก route ด้วย Suspense → HTML เริ่มส่งก่อนหน้ารู้ว่าหาข้อมูลเจอไหม
 * → notFound() มาทีหลังสถานะ 200 ส่งไปแล้ว (/stock/ZZZZ, /insights/ไม่มีจริง ตอบ 200) · QA r5 ข้อ 3
 * ตอนนี้แต่ละ segment ที่อ่าน DB มี loading.tsx ของตัวเองที่ re-export ตัวนี้ · route ที่มี notFound() ตรวจว่ามีจริงใน layout.tsx
 * (layout อยู่นอก Suspense ของ loading ใน segment เดียวกัน → ตอบ 404 ได้ก่อนส่ง skeleton)
 * มีข้อความ "กำลังโหลด" ให้เห็นจริง — โครงเปล่าอย่างเดียวดูเหมือนหน้าพัง
 */
export default function PageLoading() {
  return (
    <div className="page-loading" aria-busy="true" aria-live="polite">
      <p className="page-loading-msg">กำลังโหลดข้อมูล…</p>
      <div className="sk sk-title" />
      <div className="sk sk-line" />
      <div className="sk sk-line sk-short" />
      <div className="sk-grid">
        <div className="sk sk-card" />
        <div className="sk sk-card" />
        <div className="sk sk-card" />
      </div>
      <div className="sk sk-block" />
    </div>
  );
}
