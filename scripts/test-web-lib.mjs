/**
 * ของใช้ร่วมของสคริปต์ทดสอบหน้าเว็บด้วย browser จริง (test-responsive / test-glossary / test-home-metrics)
 * อ่านเฉพาะไฟล์ในโฟลเดอร์โปรเจค (.env) · ไม่พิมพ์ค่า secret/token ออกมา
 *
 * สถานะ login ตอนทดสอบ (inbox 2026-11-30-redesign-all-pages ขั้น B):
 *   เดิมใช้ NAV_FIXTURE ใน app/layout.tsx (โค้ดใน production ทำให้เมนูหน้าตาเหมือน login ได้) — ถอดออกแล้ว
 *   ตอนนี้สคริปต์สร้าง session cookie ของ Auth.js จริง (JWT เข้ารหัสด้วย AUTH_SECRET ใน .env) เฉพาะตอนเทส
 *   → เว็บไม่มีโค้ดพิเศษสำหรับเทสเลย ใช้ middleware/auth ตัวจริงทั้งเส้น · อีเมลเป็นโดเมน .invalid (ไม่มีเจ้าของจริง)
 *   cookie อายุ 15 นาที อยู่ใน browser context ของเทสเท่านั้น ไม่เขียนลงไฟล์
 *   คำขอ POST /api/log (บันทึกการเปิดหน้าลง DB จริง) ถูกตอบแทนใน browser ของเทส — เทสไม่สร้าง log ปลอมใน access_logs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encode } from "next-auth/jwt";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** อ่านค่าจาก env ก่อน แล้วค่อย .env ของโปรเจค — คืน "" ถ้าไม่มี */
export function envValue(name) {
  if (process.env[name]) return process.env[name];
  try {
    for (const l of fs.readFileSync(path.join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
      const m = l.match(new RegExp(`^${name}=(.*)$`));
      if (m) return m[1].trim().replace(/^"|"$/g, "");
    }
  } catch {}
  return "";
}

/** ห้ามทดสอบกับ port 3000 (vercel dev ของเจ้าของ) */
export function baseUrl(argBase) {
  const b = (argBase || process.env.BASE_URL || "http://localhost:3300").replace(/\/$/, "");
  if (/:3000$/.test(b)) {
    console.error("ห้ามทดสอบกับ port 3000 (vercel dev ของเจ้าของ) — ใช้ port อื่น");
    process.exit(2);
  }
  return b;
}

export const PREVIEW_TOKEN = envValue("PREVIEW_ACCESS_TOKEN");
/** ปิด token ในข้อความ log */
export const redact = (s) => (PREVIEW_TOKEN ? String(s).split(PREVIEW_TOKEN).join("***") : String(s));
/** เติม ?_preview= ให้ path (guest เข้าได้โดยไม่ login) */
export const withTok = (p) =>
  PREVIEW_TOKEN ? `${p}${p.includes("?") ? "&" : "?"}_preview=${encodeURIComponent(PREVIEW_TOKEN)}` : p;

export function browserPath() {
  const c = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  return c.find((p) => fs.existsSync(p));
}

export const TEST_MEMBER_EMAIL = "nav-test@example.invalid";

/**
 * cookie session ของ Auth.js สำหรับ browser context ของเทส — null ถ้าไม่มี AUTH_SECRET (เทสจะข้ามสถานะ login)
 * email: ค่าเริ่มต้นบัญชีทดสอบ .invalid · test-utility-pages ส่งอีเมลจาก ADMIN_EMAILS (อ่านจาก env ไม่พิมพ์) เพื่อตรวจ /admin
 * http://localhost ใช้ชื่อ cookie "authjs.session-token" (ไม่มี __Secure-) และ salt = ชื่อ cookie
 */
export async function memberCookie(base, email = TEST_MEMBER_EMAIL) {
  const secret = envValue("AUTH_SECRET");
  if (!secret) return null;
  const u = new URL(base);
  const secure = u.protocol === "https:";
  const name = `${secure ? "__Secure-" : ""}authjs.session-token`;
  const value = await encode({
    token: { email, name: "Nav Test", sub: email === TEST_MEMBER_EMAIL ? "nav-test" : "admin-test" },
    secret,
    salt: name,
    maxAge: 15 * 60,
  });
  return { name, value, domain: u.hostname, path: "/", httpOnly: true, secure, sameSite: "Lax" };
}

/** ตอบคำขอบันทึกการเปิดหน้าแทนเซิร์ฟเวอร์ — เทสต้องไม่เขียน access_logs */
export async function blockAccessLog(ctx) {
  // sendBeacon อาจไม่ผ่านตัวดักของ playwright → ปิดไว้ให้ PageViewLogger ตกไปใช้ fetch ซึ่งถูกดักแน่นอน
  await ctx.addInitScript(() => {
    try {
      Object.defineProperty(navigator, "sendBeacon", { value: () => false, configurable: true });
    } catch {}
  });
  await ctx.route("**/api/log", (route) => route.fulfill({ status: 204, body: "" }));
}
