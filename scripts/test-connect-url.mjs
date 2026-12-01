#!/usr/bin/env node
/**
 * ที่อยู่ MCP บนหน้า /connect (inbox 2026-12-01-final-qa-r5 ข้อ 4) — ต้องไม่หลุดเป็น localhost / URL ราย deployment บนเว็บจริง
 *
 * ส่วน A (ไม่ต้องเปิดเว็บ): lib/public-origin.mjs ทุกกรณี header ที่ Vercel/proxy ส่งมา + สุ่ม header 500 ชุด
 *   production: ผลต้องเป็น https และไม่ใช่ localhost/127.0.0.1/URL ราย deployment *.vercel.app เสมอ
 * ส่วน B (--base): ยิง GET /connect จริงด้วย header จำลองของ Vercel (host / x-forwarded-host / x-forwarded-proto)
 *   แล้วดึงทุก URL ที่ลงท้าย /api/mcp ในหน้ามาเทียบ (ช่องคัดลอก + คำสั่ง Claude Code + JSON) + ข้อความ "เว็บที่คุณเปิดอยู่"
 *   --prod: เว็บที่เทสเปิดด้วย env VERCEL_ENV=production VERCEL_PROJECT_PRODUCTION_URL=<โดเมนหลัก> (จำลอง Vercel production)
 *   ไม่ใส่ --prod: ตรวจโหมด local/preview (แสดงตามเว็บที่เปิดอยู่)
 *
 * ใช้: node scripts/test-connect-url.mjs                     (ส่วน A อย่างเดียว)
 *      node scripts/test-connect-url.mjs --base http://localhost:3100 --prod
 * โดเมนหลัก: tee-stock-research.vercel.app (VERCEL_PROJECT_PRODUCTION_URL ของโปรเจค ttduxzs-projects/tee-stock-research · ไม่ใช่ความลับ)
 * login: session cookie ทดสอบของบัญชี .invalid (scripts/test-web-lib.mjs) — อ่านอย่างเดียว ไม่พิมพ์ค่า cookie/secret
 * exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import http from "node:http";
import { publicOrigin } from "../lib/public-origin.mjs";
import { baseUrl, memberCookie } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const PROD_HOST = "tee-stock-research.vercel.app";
const PROD = `https://${PROD_HOST}`;
const DEPLOY_HOST = "tee-stock-research-a1b2c3d4e-ttduxzs-projects.vercel.app";
const BRANCH_HOST = "tee-stock-research-git-redesign-ttduxzs-projects.vercel.app";

const failures = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
  console.log(`${cond ? "ok  " : "FAIL"} ${msg}`);
};
const H = (o) => ({ get: (k) => o[k.toLowerCase()] ?? null });
const PROD_ENV = { VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: PROD_HOST };

// ---------------- ส่วน A: logic ----------------
const cases = [
  // [ชื่อ, headers, env, ที่คาด]
  ["prod: โดเมนหลักผ่าน proxy", { host: PROD_HOST, "x-forwarded-host": PROD_HOST, "x-forwarded-proto": "https" }, PROD_ENV, PROD],
  ["prod: เปิดผ่าน URL ราย deployment → โดเมนหลัก", { host: DEPLOY_HOST, "x-forwarded-host": DEPLOY_HOST, "x-forwarded-proto": "https" }, PROD_ENV, PROD],
  ["prod: alias ของ branch → โดเมนหลัก", { "x-forwarded-host": BRANCH_HOST, "x-forwarded-proto": "https" }, PROD_ENV, PROD],
  ["prod: ไม่มี x-forwarded-host host=localhost → โดเมนหลัก", { host: "localhost:3000" }, PROD_ENV, PROD],
  ["prod: ไม่มี header เลย → โดเมนหลัก", {}, PROD_ENV, PROD],
  ["prod: host=127.0.0.1 → โดเมนหลัก", { host: "127.0.0.1:8080" }, PROD_ENV, PROD],
  ["prod: x-forwarded-host หลายค่า ใช้ตัวแรก", { "x-forwarded-host": `${PROD_HOST}, internal.local`, "x-forwarded-proto": "https,http" }, PROD_ENV, PROD],
  ["prod: header forwarded (RFC 7239)", { forwarded: `for=1.2.3.4;host=${PROD_HOST};proto=https` }, PROD_ENV, PROD],
  ["prod: custom domain คงไว้", { "x-forwarded-host": "stock.example.com", "x-forwarded-proto": "https" }, PROD_ENV, "https://stock.example.com"],
  ["prod: AUTH_URL ตั้งไว้ = โดเมนหลัก", { "x-forwarded-host": DEPLOY_HOST }, { ...PROD_ENV, AUTH_URL: "https://stock.example.com/api/auth" }, "https://stock.example.com"],
  ["prod: โดเมนหลักตัวพิมพ์ใหญ่", { "x-forwarded-host": PROD_HOST.toUpperCase() }, PROD_ENV, PROD],
  ["preview: แสดง URL preview ที่เปิดอยู่", { "x-forwarded-host": BRANCH_HOST, "x-forwarded-proto": "https" }, { VERCEL_ENV: "preview", VERCEL_PROJECT_PRODUCTION_URL: PROD_HOST }, `https://${BRANCH_HOST}`],
  ["local: next start / vercel dev", { host: "localhost:3100" }, {}, "http://localhost:3100"],
  ["local: ไม่มี header", {}, {}, "http://localhost:3000"],
  ["prod แต่ไม่รู้โดเมนหลัก: คงตาม header", { "x-forwarded-host": PROD_HOST }, { VERCEL_ENV: "production" }, PROD],
];
for (const [name, h, env, want] of cases) {
  const got = publicOrigin(H(h), env);
  check(got === want, `A ${name}: ${got}${got === want ? "" : ` (คาด ${want})`}`);
}

// สุ่ม header (seed คงที่) — production ต้องไม่ได้ localhost / *.vercel.app ราย deployment / http
let seed = 20261201;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const HOSTS = [PROD_HOST, DEPLOY_HOST, BRANCH_HOST, "localhost:3000", "localhost", "127.0.0.1:3100", "[::1]:3000", PROD_HOST.toUpperCase(), `${DEPLOY_HOST}, ${PROD_HOST}`, undefined, ""];
let bad = 0;
for (let i = 0; i < 500; i++) {
  const h = {};
  const xfh = pick(HOSTS), host = pick(HOSTS), proto = pick(["https", "http", undefined, "https,http"]);
  if (xfh !== undefined) h["x-forwarded-host"] = xfh;
  if (host !== undefined) h.host = host;
  if (proto) h["x-forwarded-proto"] = proto;
  const got = publicOrigin(H(h), PROD_ENV);
  const ok = got === PROD;
  if (!ok && bad++ < 5) console.log(`  สุ่มไม่ผ่าน: ${JSON.stringify(h)} → ${got}`);
}
check(bad === 0, `A สุ่ม header 500 ชุด (production): ได้โดเมนหลักทุกชุด${bad ? ` — ไม่ผ่าน ${bad}` : ""}`);

// ---------------- ส่วน B: หน้า /connect จริง ----------------
const baseArg = opt("base", null);
if (baseArg) {
  const BASE = baseUrl(baseArg);
  const u = new URL(BASE);
  const PRODMODE = args.includes("--prod");
  const c1 = await memberCookie(BASE);
  const c2 = await memberCookie(PROD);
  if (!c1 || !c2) {
    console.error("ไม่มี AUTH_SECRET — login ทดสอบไม่ได้");
    process.exit(2);
  }
  // ส่งทั้งชื่อ cookie แบบ http และ __Secure- (Auth.js เลือกตาม proto ที่ proxy บอก)
  const cookie = `${c1.name}=${c1.value}; ${c2.name}=${c2.value}`;
  const get = (headers) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        { host: u.hostname, port: u.port, path: "/connect", method: "GET", headers: { cookie, ...headers }, timeout: 120000 },
        (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (d) => (body += d));
          res.on("end", () => resolve({ status: res.statusCode, location: res.headers.location, body }));
        },
      );
      req.on("error", reject);
      req.on("timeout", () => req.destroy(new Error("timeout")));
      req.end();
    });

  const local = `${u.protocol}//${u.host}`;
  const scen = [
    ["Vercel production โดเมนหลัก", { host: PROD_HOST, "x-forwarded-host": PROD_HOST, "x-forwarded-proto": "https" }, PROD],
    ["Vercel URL ราย deployment", { host: DEPLOY_HOST, "x-forwarded-host": DEPLOY_HOST, "x-forwarded-proto": "https" }, PRODMODE ? PROD : `https://${DEPLOY_HOST}`],
    ["ไม่มี proxy header (host = เครื่องที่รัน)", { host: u.host }, PRODMODE ? PROD : local],
  ];
  for (const [name, headers, want] of scen) {
    let r;
    try {
      r = await get(headers);
    } catch (e) {
      console.error(`เชื่อมต่อ ${BASE} ไม่ได้: ${e.message}`);
      process.exit(2);
    }
    check(r.status === 200, `B ${name}: /connect ตอบ 200 (${r.status}${r.location ? ` → ${new URL(r.location, BASE).pathname}` : ""})`);
    if (r.status !== 200) continue;
    const html = r.body.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    const urls = [...new Set(html.match(/https?:\/\/[^\s"'<>\\]+?\/api\/mcp(?![\w/])/g) ?? [])];
    check(urls.length > 0 && urls.every((x) => x === `${want}/api/mcp`), `B ${name}: ทุก URL MCP ในหน้า = ${want}/api/mcp (พบ ${urls.join(" | ") || "ไม่มี"})`);
    if (PRODMODE) check(!/localhost|127\.0\.0\.1|-ttduxzs-projects\.vercel\.app/.test(urls.join(" ")), `B ${name}: ไม่มี localhost / URL ราย deployment`);
    const note = html.match(/class="cn2-step-d cn2-url-note"[^>]*>([^<]*(?:<!-- -->[^<]*)*)</);
    const noteText = note ? note[1].replace(/<!-- -->/g, "") : "";
    check(noteText.includes("เว็บที่คุณเปิดอยู่") && noteText.includes(new URL(want).host), `B ${name}: มีข้อความบอกว่าเป็นที่อยู่ของเว็บที่เปิดอยู่ (${noteText || "ไม่พบ"})`);
  }
}

console.log(failures.length ? `\nไม่ผ่าน ${failures.length} ข้อ` : "\nผ่านทั้งหมด");
process.exit(failures.length ? 1 : 0);
