/**
 * origin สาธารณะของเว็บที่ผู้ใช้เปิดอยู่ (หลัง proxy ของ Vercel) — ใช้สร้าง URL ที่แสดงให้ผู้ใช้คัดลอก (หน้า /connect)
 *
 * ลำดับเดียวกับ getPublicOrigin ของ mcp-handler (ที่ /api/mcp ใช้คำนวณ resource ของ OAuth):
 *   x-forwarded-host (ตัวแรกถ้ามีหลายค่าคั่น ,) → forwarded: host= → host → localhost:3000
 *   proto: x-forwarded-proto ตัวแรก → http ถ้าเป็น localhost/127.0.0.1 → https
 *
 * production (VERCEL_ENV=production): ถ้า host ที่ได้เป็น localhost หรือ URL ราย deployment (*.vercel.app
 * ที่ไม่ใช่โดเมนหลัก — มักติด Vercel Authentication และหายไปเมื่อ deploy ใหม่) → ใช้โดเมนหลักแทน
 *   โดเมนหลัก = AUTH_URL (ถ้าตั้ง) ไม่งั้น VERCEL_PROJECT_PRODUCTION_URL (Vercel ตั้งให้เอง)
 *   โดเมนอื่น (โดเมนหลักเอง / custom domain) คงตามที่ผู้ใช้เปิด
 * preview / local: แสดงตามเว็บที่เปิดอยู่ (ถูกต้องสำหรับเว็บนั้น)
 *
 * logic ล้วน ไม่พึ่ง Next → เทสต์ด้วย node (scripts/test-connect-url.mjs)
 * @param {{ get(name: string): string | null }} h  headers ของ request
 * @param {Record<string, string | undefined>} [env]
 * @returns {string} เช่น https://example.com (ไม่มี / ท้าย)
 */
export function publicOrigin(h, env = process.env) {
  const first = (v) => (v ? v.split(",")[0].trim() : "");
  let host = first(h.get("x-forwarded-host"));
  if (!host) {
    const fwd = first(h.get("forwarded"));
    const m = fwd.match(/(?:^|;)\s*host="?([^";]+)"?/i);
    if (m) host = m[1].trim();
  }
  if (!host) host = (h.get("host") ?? "").trim() || "localhost:3000";
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/i.test(host);
  const proto = first(h.get("x-forwarded-proto")) || (local ? "http" : "https");
  const origin = `${proto}://${host}`.toLowerCase();

  if (env.VERCEL_ENV === "production") {
    const canonical = canonicalOrigin(env);
    if (canonical && origin !== canonical && (local || /\.vercel\.app(:\d+)?$/i.test(host))) return canonical;
  }
  return origin;
}

/** โดเมนหลักของ production — "" ถ้าไม่รู้ */
export function canonicalOrigin(env = process.env) {
  try {
    if (env.AUTH_URL) return new URL(env.AUTH_URL).origin.toLowerCase();
  } catch {}
  const p = (env.VERCEL_PROJECT_PRODUCTION_URL ?? "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  return p ? `https://${p}`.toLowerCase() : "";
}
