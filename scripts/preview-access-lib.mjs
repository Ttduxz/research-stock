/**
 * Preview access: ให้ผู้ตรวจเว็บ (เช่น ChatGPT) เข้าดูเว็บได้โดยไม่ต้อง login Google
 * โดยใช้ token ลับแทน login — ไม่ได้เปิดเว็บโล่งให้ทุกคน
 *
 * เจ้าของตั้ง token เองใน env `PREVIEW_ACCESS_TOKEN` (ทั้ง local และ Vercel) — ไม่ hardcode ในโค้ด
 * ไม่ได้ตั้ง env = ปิดสนิท (เว็บบังคับ login เหมือนเดิมทุกหน้า)
 *
 * ข้อจำกัดโดยตั้งใจ เพื่อกันข้อมูลผู้ใช้คนอื่นหลุด:
 *   - /admin ไม่เคยเข้าได้ด้วย preview token (มีอีเมลผู้ใช้) — ต้อง login เป็น ADMIN จริงเท่านั้น
 *   - preview = guest ไม่มี session → หน้า watchlist/ข้อมูลผูกอีเมล จะว่าง (ไม่เห็นของใคร)
 *
 * logic ล้วน ไม่พึ่ง Next/เน็ต/DB → เทสต์ด้วย node (scripts/test-preview-access.mjs)
 */

export const PREVIEW_COOKIE = "preview_access";
export const PREVIEW_QUERY = "_preview";
const MIN_TOKEN_LEN = 16;

/** เทียบ string แบบเวลาเท่ากันทุกครั้ง (constant-time) กันเดา token ทีละตัว */
export function tokensEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** token ที่ตั้งไว้ใช้งานได้จริงไหม (ตั้งแล้ว + ยาวพอ) */
export function previewConfigured(expectedToken) {
  return typeof expectedToken === "string" && expectedToken.length >= MIN_TOKEN_LEN;
}

/**
 * เอา _preview ออกจาก query string — กันไม่ให้ token ถูกสะท้อนลง callbackUrl ของ /login
 * (ไม่งั้น token จะไปโผล่ใน URL /login, server log, ประวัติ browser)
 * คืนค่าเป็น "" หรือ "?..." พร้อมต่อท้าย pathname ได้เลย
 */
export function stripPreviewFromSearch(search) {
  if (typeof search !== "string" || search === "") return "";
  const sp = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  sp.delete(PREVIEW_QUERY);
  const s = sp.toString();
  return s ? "?" + s : "";
}

/**
 * ตัดสินว่า request นี้ควรให้ผ่านแบบ preview ไหม
 * @param {{ pathname: string, isApi?: boolean, cookieToken?: string|null, queryToken?: string|null, expectedToken?: string|null }} input
 * @returns {{ allow: boolean, setCookie: boolean, stripQuery: boolean, reason: string }}
 */
export function resolvePreviewAccess(input) {
  const { pathname, cookieToken = null, queryToken = null, expectedToken = null } = input || {};
  const deny = (reason) => ({ allow: false, setCookie: false, stripQuery: false, reason });

  if (!previewConfigured(expectedToken)) return deny("not-configured");
  // /admin กันเด็ดขาด ไม่ว่ามี token หรือไม่ (ป้องกันอีเมลผู้ใช้หลุด)
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return deny("admin-blocked");

  const viaQuery = typeof queryToken === "string" && tokensEqual(queryToken, expectedToken);
  const viaCookie = typeof cookieToken === "string" && tokensEqual(cookieToken, expectedToken);

  if (viaQuery) {
    // มากับ query → ผ่านหน้านั้นเลย (ไม่ redirect) + ตั้ง cookie ไว้ให้เปิดหน้าอื่นต่อได้โดยไม่ต้องใส่ token ซ้ำ
    // ไม่ redirect เพื่อให้ client ที่ไม่เก็บ cookie หรือไม่ตาม redirect (bot ตรวจเว็บบางตัว) เข้าได้ด้วยการใส่ ?_preview ทุก URL
    return { allow: true, setCookie: true, stripQuery: false, reason: "query" };
  }
  if (viaCookie) return { allow: true, setCookie: false, stripQuery: false, reason: "cookie" };
  return deny("no-match");
}
