/**
 * เพดานเวลาของคำขอไป Turso (HTTP) — DB ช้า/ค้าง ต้องไม่ทำให้หน้าค้างที่ skeleton ตลอดไป (QA r5 ข้อ 3)
 * เกินเวลา = คำขอถูกยกเลิก → query โยน error → หน้าแสดงข้อความ "โหลดข้อมูลไม่สำเร็จ" (app/error.tsx)
 * หรือส่วนประกอบที่ .catch() ไว้แสดงแบบว่าง · ใช้กับ createClient({ fetch: dbFetch }) ทุกตัวที่หน้าเว็บอ่าน
 * ปรับได้ด้วย env DB_TIMEOUT_MS (ค่าเริ่มต้น 6000)
 *
 * ทำไมไม่ใช่แค่ AbortSignal: libsql เรียก fetch(request) ด้วย Request object และ fetch ของ Next (patch-fetch) สร้าง Request ใหม่
 * จากฟิลด์ของ Request เดิม — signal ที่ส่งมาทาง init ไม่ถึงคำขอจริง (ทดสอบ 2026-12-01 กับ DB ที่ไม่ตอบ: หน้าค้าง > 60 วินาที)
 * → ใส่ signal ลงใน Request เอง + ตัดจบด้วยตัวจับเวลาของเราเองอีกชั้น (ไม่ว่า fetch จะยกเลิกได้หรือไม่ promise ต้องจบ)
 * cache: "no-store" — ไม่ให้ Next cache/ล็อกคำขอ POST ระดับ HTTP (cache ของเราอยู่ที่ lib/cached.ts แล้ว)
 */
export const DB_TIMEOUT_MS = Number(process.env.DB_TIMEOUT_MS) > 0 ? Number(process.env.DB_TIMEOUT_MS) : 6000;

export function dbFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const signal = init?.signal ? AbortSignal.any([init.signal, ctrl.signal]) : ctrl.signal;
  const req =
    input instanceof Request
      ? new Request(input, { ...init, signal, cache: "no-store", duplex: "half" } as RequestInit)
      : new Request(input, { ...init, signal, cache: "no-store", duplex: "half" } as RequestInit);
  return new Promise<Response>((resolve, reject) => {
    const timer = setTimeout(() => {
      ctrl.abort();
      reject(new Error(`DB request timed out after ${DB_TIMEOUT_MS}ms`));
    }, DB_TIMEOUT_MS);
    fetch(req).then(
      (r) => {
        clearTimeout(timer);
        resolve(r);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}
