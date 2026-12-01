#!/usr/bin/env node
/**
 * ไล่ลิงก์ภายในทั้งเว็บ (inbox 2026-12-01-final-qa-r5 เกณฑ์เสร็จ "ลิงก์ภายใน") — รอบ 2026-11-30 ทำแบบ ad hoc (274 ลิงก์) → เก็บเป็นสคริปต์ให้รันซ้ำได้
 *   1) เปิดหน้าหลักทุกหน้า (เหมือนชุดของ test-responsive) ด้วย session ทดสอบ (cookie บัญชี .invalid — scripts/test-web-lib.mjs)
 *      และหน้า /login แบบไม่มี cookie · ไม่ใช้ ?_preview= ใน URL (กัน token หลุดใน log)
 *   2) เก็บลิงก์ภายในทั้งหมดจาก HTML ที่เซิร์ฟเวอร์ส่ง (href="/..." และ "#...") → ไม่ซ้ำ
 *   3) ทุกลิงก์ต้องตอบ < 400 (3xx นับว่าผ่าน — เช่น /login ตอน login แล้วพากลับหน้าแรก) · ลิงก์ #id ต้องมี id ปลายทางในหน้านั้น
 *   ข้าม /api/auth/* (signin/signout ของ Auth.js) · ไม่ส่งคำขอที่เขียน DB (GET เท่านั้น · /api/log ไม่ถูกเรียก)
 *
 * ใช้: node scripts/test-links.mjs --base http://localhost:3100 [--depth 1]
 *   --depth 2 = ไล่ลิงก์จากหน้าที่เจอในรอบแรกต่ออีกชั้น (ช้ากว่า)
 * exit 0 = ผ่าน · 1 = มีลิงก์เสีย · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import { baseUrl, redact, memberCookie } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const DEPTH = Number(opt("depth", "1"));
const mask = (s) => redact(s).replace(/_preview=[^&\s"']+/g, "_preview=***").replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "***");

const MEMBER = await memberCookie(BASE);
if (!MEMBER) {
  console.error("ไม่มี AUTH_SECRET ใน env/.env — สร้าง session ทดสอบไม่ได้");
  process.exit(2);
}
const COOKIE = `${MEMBER.name}=${MEMBER.value}`;

const SEEDS = [
  "/", "/stocks", "/stock/NVDA", "/track-record", "/insights", "/research/ai-financing-web",
  "/watchlist", "/best-price", "/request", "/connect", "/donate", "/methodology",
];

const cache = new Map();
/** HTML ของหน้า (ไม่รวม <script>) + status · guest = ไม่ส่ง cookie */
async function get(p, guest = false) {
  const key = `${guest ? "g" : "m"}:${p}`;
  if (cache.has(key)) return cache.get(key);
  const pr = (async () => {
    try {
      const r = await fetch(BASE + p, { headers: guest ? {} : { cookie: COOKIE }, redirect: "manual" });
      const html = (await r.text()).replace(/<script[\s\S]*?<\/script>/g, "");
      return { status: r.status, html };
    } catch (e) {
      return { status: 0, html: "", err: mask(e.message).slice(0, 120) };
    }
  })();
  cache.set(key, pr);
  return pr;
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');
function linksOf(html, from) {
  const out = [];
  for (const m of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
    const h = decode(m[1]);
    if (h.startsWith("#")) out.push(from.split("#")[0] + h);
    else if (h.startsWith("/") && !h.startsWith("//")) out.push(h);
  }
  return out;
}
const idsOf = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => decode(m[1])));

// รอบเก็บลิงก์
const found = new Map(); // link -> หน้าที่พบ
let frontier = SEEDS.map((p) => ({ p, guest: false }));
frontier.push({ p: "/login", guest: true });
const visited = new Set();
for (let d = 0; d < DEPTH && frontier.length; d++) {
  const next = [];
  for (let i = 0; i < frontier.length; i += 6) {
    await Promise.all(
      frontier.slice(i, i + 6).map(async ({ p, guest }) => {
        const k = `${guest}:${p}`;
        if (visited.has(k)) return;
        visited.add(k);
        const r = await get(p, guest);
        if (r.status >= 400 || r.status === 0) {
          console.log(`FAIL หน้าเริ่ม ${p} status ${r.status}${r.err ? ` ${r.err}` : ""}`);
          found.set(p, (found.get(p) ?? new Set()).add("(seed)"));
          return;
        }
        for (const l of linksOf(r.html, p)) {
          if (l.startsWith("/api/auth/")) continue;
          if (!found.has(l)) {
            found.set(l, new Set());
            next.push({ p: l.split("#")[0], guest: false });
          }
          found.get(l).add(p);
        }
      })
    );
  }
  frontier = next;
}

// ตรวจปลายทาง
const bad = [];
const list = [...found.keys()].sort();
for (let i = 0; i < list.length; i += 8) {
  await Promise.all(
    list.slice(i, i + 8).map(async (l) => {
      const [path, hash] = l.split("#");
      const r = await get(path || "/");
      if (r.status === 0 || r.status >= 400) bad.push(`${l} → ${r.status}${r.err ? ` ${r.err}` : ""} (จาก ${[...found.get(l)].slice(0, 3).join(" ")})`);
      else if (hash && r.status < 300 && !idsOf(r.html).has(decodeURIComponent(hash)))
        bad.push(`${l} → ไม่มี id="${hash}" (จาก ${[...found.get(l)].slice(0, 3).join(" ")})`);
    })
  );
}
const anchors = list.filter((l) => l.includes("#")).length;
console.log(`ลิงก์ภายในไม่ซ้ำ ${list.length} ลิงก์ (มี #anchor ${anchors}) จาก ${visited.size} หน้า · เสีย ${bad.length}`);
for (const b of bad.slice(0, 40)) console.log(`  ${mask(b)}`);
process.exit(bad.length ? 1 : 0);
