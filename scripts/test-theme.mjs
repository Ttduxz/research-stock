#!/usr/bin/env node
/**
 * ธีมสี สว่าง / มืด / ตามระบบ (inbox 2026-12-01-dark-mode) — browser จริง (playwright-core)
 *   0) token: บล็อกมืด 2 ที่ใน app/tokens.css ([data-theme="dark"] กับ @media prefers-color-scheme) ต้องมีค่าเหมือนกันทุกบรรทัด
 *   1) ไม่มีพื้นสว่างในโหมดมืด: สแกน computed background-color + สีใน background-image (gradient) + ::before/::after
 *      + พื้นทึบของ SVG (rect/circle/ellipse/polygon ≥ 8×8) ทุก element ที่มองเห็น — ยกเว้น img/picture/video/canvas
 *      และกล่องที่ตั้งใจพื้นสว่าง [data-keep-light] (โลโก้ Google บนปุ่ม login · การ์ด QR พร้อมเพย์ที่แอปธนาคารต้องสแกน)
 *      เกณฑ์ "สว่างจัด" = relative luminance > 0.55 (ขาว 1.0 · พื้นอ่อนโหมดสว่าง 0.85–0.95 · ทอง #d8a84e 0.44 · เขียวสถานะ 0.39)
 *      ระหว่างสแกน: เลื่อนทั้งหน้า · เปิด <details> ทุกอัน (เนื้อหาโหลดเมื่อเปิด) · เปิดคำศัพท์อันแรก · มือถือเปิดแผงเมนู · desktop เปิดเมนูธีม
 *      + skeleton ระหว่างเปลี่ยนหน้า (หน่วงคำขอ RSC ให้โครงหน้าค้างไว้สแกน)
 *      โหมดมืดในข้อนี้ = ผู้ใช้เลือก "มืด" ขณะที่ระบบสว่าง (ตรวจว่าค่าที่เลือกชนะระบบด้วย)
 *   2) จำค่า: เลือก "มืด" ผ่านปุ่มจริง (desktop: ปุ่มธีมบนหัวเว็บ · ≤760px: แผง "เมนูทั้งหมด" · /login: หัวเว็บทุกขนาด)
 *      → รีโหลดแล้วยังมืด + radio ถูกเลือก · คีย์บอร์ด ลูกศรซ้ายจาก "มืด" = "สว่าง" · เลือก "ตามระบบ" → รีโหลดแล้วตามระบบ
 *   3) ไม่กะพริบ: ตอนที่ <body> ถูกสร้าง (ก่อน first paint) และเฟรมแรก ต้องมี data-theme ถูก และพื้น body เป็นสีของธีมนั้นแล้ว
 *      ทั้งค่าที่จำไว้ (มืดบนระบบสว่าง / สว่างบนระบบมืด) · หน่วง JS ของ Next 2 วิ (React ยังไม่โหลดก็ต้องถูกแล้ว)
 *      · ปิด JS ทั้งหมด + ระบบมืด → ยังมืดจาก @media (สำรอง)
 *   4) ตามระบบเมื่อไม่เคยเลือก: emulate colorScheme dark/light → ธีมตาม · เปลี่ยนระบบระหว่างเปิดหน้า → เปลี่ยนตามทันที
 * สถานะ: guest (?_preview=) + member (cookie ทดสอบบัญชี .invalid) · /login เฉพาะ guest · /admin/logs เฉพาะ cookie admin
 * ความกว้าง: 360 390 768 1024 + สุ่ม --random ค่า (320–1600, seed พิมพ์เสมอ)
 *
 * ใช้: node scripts/test-theme.mjs --base http://localhost:3300 [--seed 20261201] [--random 3] [--widths 360,390] [--paths /,/stocks] [--skip-scan]
 * exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ROOT, envValue, baseUrl, redact, withTok, browserPath, memberCookie, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const SEED = Number(opt("seed", "20261201"));
const N_RANDOM = Number(opt("random", "3"));
const PATHS_ARG = opt("paths", null);
const SKIP_SCAN = args.includes("--skip-scan");
const LIGHT = 0.55;

const mask = (s) => redact(s).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "***");
process.on("unhandledRejection", (e) => {
  console.error(mask(String(e?.message || e)).slice(0, 300));
  process.exit(2);
});

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(SEED);
const RANDOM_W = Array.from({ length: N_RANDOM }, () => 320 + Math.floor(rand() * (1600 - 320 + 1)));
const WIDTHS = opt("widths", null)?.split(",").map(Number) ?? [360, 390, 768, 1024, ...RANDOM_W];

const fails = [];
const fail = (msg) => {
  fails.push(msg);
  console.log(`FAIL ${mask(msg)}`);
};
const ok = (msg) => console.log(`ok   ${mask(msg)}`);

// ---------------- 0) token parity ----------------
{
  const css = fs.readFileSync(path.join(ROOT, "app/tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const block = (re) => {
    const m = css.match(re);
    if (!m) return null;
    return m[1]
      .split(";")
      .map((s) => s.trim().replace(/\s+/g, " "))
      .filter(Boolean)
      .sort();
  };
  const a = block(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/);
  const b = block(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/);
  if (!a || !b) fail("tokens.css: ไม่พบบล็อกมืด [data-theme=dark] หรือ @media prefers-color-scheme");
  else if (a.join("|") !== b.join("|")) {
    const diff = [...a.filter((x) => !b.includes(x)), ...b.filter((x) => !a.includes(x))];
    fail(`tokens.css: บล็อกมืด 2 ที่ไม่ตรงกัน: ${diff.slice(0, 5).join(" · ")}`);
  } else ok(`tokens.css: บล็อกมืด 2 ที่ตรงกัน (${a.length} ค่า)`);
}

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
const browser = await chromium.launch({ executablePath: exe, headless: true });
const MEMBER = await memberCookie(BASE);
const adminEmail = envValue("ADMIN_EMAILS").split(",").map((s) => s.trim()).filter(Boolean)[0];
const ADMIN = adminEmail ? await memberCookie(BASE, adminEmail) : null;
console.log(`base=${BASE} seed=${SEED} widths=${WIDTHS.join(",")} (สุ่ม: ${RANDOM_W.join(",") || "-"}) member=${MEMBER ? "yes" : "no (ไม่มี AUTH_SECRET)"}`);

/** context ตามสถานะ · stored = ค่าใน localStorage ก่อนโหลดหน้า (null = ไม่เคยเลือก · "skip" = ไม่แตะ) */
async function newCtx({ w, state, scheme = "light", stored = null, js = true }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", javaScriptEnabled: js });
  await blockAccessLog(ctx);
  if (state === "member") await ctx.addCookies([await memberCookie(BASE)]); // ใหม่ทุก context — cookie อายุ 15 นาที แต่เทสทั้งชุดนานกว่านั้น
  if (state === "admin") await ctx.addCookies([await memberCookie(BASE, adminEmail)]);
  if (stored !== "skip") {
    await ctx.addInitScript((v) => {
      try {
        if (sessionStorage.getItem("__theme_seeded")) return;
        sessionStorage.setItem("__theme_seeded", "1");
        if (v) localStorage.setItem("theme", v);
        else localStorage.removeItem("theme");
      } catch {}
    }, stored);
  }
  return ctx;
}
const urlOf = (p, state) => BASE + (state === "guest" ? withTok(p) : p);
async function open(page, p, state) {
  const r = await page.goto(urlOf(p, state), { waitUntil: "networkidle", timeout: 180000 }).catch((e) => {
    console.error(`เปิด ${p} ไม่ได้: ${mask(e.message).slice(0, 160)}`);
    return null;
  });
  await page.waitForFunction(() => !document.querySelector(".page-loading"), null, { timeout: 15000 }).catch(() => {});
  if (state !== "guest" && p !== "/login" && new URL(page.url()).pathname === "/login") fail(`${p} [${state}] ถูกพาไป /login (cookie ทดสอบใช้ไม่ได้)`);
  return r;
}
/** สถานะธีมปัจจุบันของหน้า */
const themeState = (page) =>
  page.evaluate(() => {
    const parse = (s) => (s.match(/[\d.]+/g) || []).map(Number);
    const c = parse(getComputedStyle(document.body).backgroundColor);
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const L = 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    return { theme: document.documentElement.getAttribute("data-theme"), pref: document.documentElement.getAttribute("data-theme-pref"), bgL: L };
  });
const isDark = (s) => s.theme === "dark" && s.bgL < 0.05;
const isLight = (s) => s.theme === "light" && s.bgL > 0.8;

// ---------------- ตัวสแกนพื้นสว่าง (รันในหน้า) ----------------
/* eslint-disable no-undef */
function scanLight(LIGHT) {
  const rgbs = (s) => [...String(s).matchAll(/rgba?\(([^)]+)\)/g)].map((m) => m[1].split(/[\s,/]+/).filter(Boolean).map(Number));
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (c) => 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  const hex = (c) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  const label = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
    const sec = el.closest("section[id], header, footer, nav, main, [role=dialog]");
    const where = sec ? (sec.id ? `#${sec.id}` : sec.tagName.toLowerCase()) : "";
    return `${where} ${el.tagName.toLowerCase()}${cls ? "." + cls : ""}`;
  };
  const opacityOf = (el) => {
    let o = 1;
    for (let a = el; a; a = a.parentElement) o *= Number(getComputedStyle(a).opacity || 1);
    return o;
  };
  const bad = [];
  let n = 0;
  const check = (el, cs, where) => {
    for (const c of [rgbs(cs.backgroundColor)[0], ...rgbs(cs.backgroundImage)].filter(Boolean)) {
      const a = c[3] ?? 1;
      if (a < 0.15) continue;
      // โปร่งแสง: ผสมกับพื้นมืด (ประมาณ) — ขาว 20% บนพื้นมืดไม่ใช่ "พื้นสว่าง"
      const mix = c.slice(0, 3).map((v) => v * a + 15 * (1 - a));
      if (lum(mix) > LIGHT) {
        bad.push({ where: label(el) + where, color: hex(mix), L: Math.round(lum(mix) * 100) / 100 });
        return;
      }
    }
  };
  for (const el of [document.documentElement, document.body, ...document.querySelectorAll("body *")]) {
    if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "IMG", "PICTURE", "VIDEO", "CANVAS", "SOURCE", "IFRAME"].includes(el.tagName)) continue;
    if (el.closest("[data-keep-light]")) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    if (opacityOf(el) === 0) continue;
    n++;
    // เส้น/จุด/แถบบาง (ขีดใต้เมนู, แถบความคืบหน้า, จุดสถานะ) ไม่ใช่ "พื้น" — นับเฉพาะกล่องที่ด้านสั้น ≥ 6px
    const thin = Math.min(b.width, b.height) < 6;
    if (el instanceof SVGElement) {
      if (!["rect", "circle", "ellipse", "polygon"].includes(el.tagName.toLowerCase()) || b.width < 8 || b.height < 8) continue;
      const fc = rgbs(cs.fill)[0];
      if (fc && (Number(cs.fillOpacity) || 0) * (fc[3] ?? 1) >= 0.15 && lum(fc) > LIGHT)
        bad.push({ where: label(el) + "[fill]", color: hex(fc), L: Math.round(lum(fc) * 100) / 100 });
      continue;
    }
    if (!thin) check(el, cs, "");
    for (const pe of ["::before", "::after"]) {
      const ps = getComputedStyle(el, pe);
      if (ps.content === "none" || ps.content === "normal" || ps.display === "none") continue;
      const pw = parseFloat(ps.width), ph = parseFloat(ps.height);
      if ((pw || pw === 0) && (ph || ph === 0) && Math.min(pw, ph) < 6) continue;
      check(el, ps, pe);
    }
  }
  return { n, bad };
}
/* eslint-enable no-undef */

async function scrollAll(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 700) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 40));
    }
    window.scrollTo(0, 0);
  });
}

/** สแกนหน้าในโหมดมืด + ส่วนที่เปิด/ปิดได้ */
async function scanPage(page, p, state, w) {
  const tag = `${p} [${state} @${w}]`;
  const seen = new Map();
  const add = (res, phase) => {
    for (const b of res.bad) {
      const k = `${b.where}|${b.color}`;
      if (!seen.has(k)) seen.set(k, { ...b, phase });
    }
    return res.n;
  };
  await scrollAll(page);
  await page.waitForTimeout(800);
  let n = add(await page.evaluate(scanLight, LIGHT), "หน้า");
  // <details> ทุกอัน (บางอันโหลดเนื้อหาเมื่อเปิด) + คำศัพท์อันแรก
  const opened = await page.evaluate(() => {
    const ds = [...document.querySelectorAll("main details:not([open])")];
    for (const d of ds) {
      d.open = true;
      d.dispatchEvent(new Event("toggle"));
    }
    return ds.length;
  });
  const term = page.locator("main .gl-term:visible").first();
  if (await term.count()) await term.click().catch(() => {});
  if (opened) await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(opened ? 1500 : 300);
  if (opened) await scrollAll(page);
  n += add(await page.evaluate(scanLight, LIGHT), "เปิดส่วนพับ/คำศัพท์");
  // เมนู: มือถือ = แผงเมนูทั้งหมด · desktop/แท็บเล็ต = เมนูธีม (+ "เพิ่มเติม"/"เมนู")
  if (w <= 760 && p !== "/login") {
    const btn = page.locator('.gn-bottom button[aria-controls="gn-sheet"]');
    if (await btn.count()) {
      await btn.click();
      await page.waitForTimeout(400);
      n += add(await page.evaluate(scanLight, LIGHT), "แผงเมนูมือถือ");
      await page.keyboard.press("Escape");
    }
  } else {
    for (const sel of [".gn-theme-btn", ".gn-more", ".gn-menu-btn", ".gn-account"]) {
      const b = page.locator(`${sel}:visible`).first();
      if (!(await b.count())) continue;
      await b.click();
      await page.waitForTimeout(250);
      n += add(await page.evaluate(scanLight, LIGHT), `dropdown ${sel}`);
      await page.keyboard.press("Escape");
    }
  }
  const bad = [...seen.values()];
  if (bad.length) fail(`พื้นสว่างในโหมดมืด ${tag}: ${bad.slice(0, 6).map((b) => `${b.where} ${b.color} L=${b.L} (${b.phase})`).join(" · ")}${bad.length > 6 ? ` …+${bad.length - 6}` : ""}`);
  else ok(`ไม่มีพื้นสว่าง ${tag} (${n} element)`);
}

/** เลือกธีมผ่าน UI จริง · คืน locator ของกลุ่ม radio ที่ใช้ */
async function openSwitch(page, p, w) {
  // กดก่อน React hydrate เสร็จ (เครื่องช้า/รันหลายเทสพร้อมกัน) ปุ่มยังไม่ทำงาน → กดซ้ำจนเปิด (สูงสุด ~10 วิ)
  const mobile = w <= 760 && p !== "/login";
  const btn = mobile ? page.locator('.gn-bottom button[aria-controls="gn-sheet"]') : page.locator(".gn-theme-btn:visible").first();
  for (let i = 0; i < 5; i++) {
    if ((await btn.getAttribute("aria-expanded")) === "true") break;
    await btn.click();
    await page.waitForFunction((el) => el.getAttribute("aria-expanded") === "true", await btn.elementHandle(), { timeout: 2000 }).catch(() => {});
  }
  if ((await btn.getAttribute("aria-expanded")) !== "true") throw new Error("ปุ่มเปิดสวิตช์ธีมไม่เปิด (aria-expanded)");
  if (mobile) return page.locator('#gn-sheet [role="radiogroup"]');
  return page.locator('#gn-theme-panel [role="radiogroup"]').first();
}

async function persistence(p, state, w) {
  const tag = `${p} [${state} @${w}]`;
  const ctx = await newCtx({ w, state, scheme: "light", stored: null });
  const page = await ctx.newPage();
  let step = "เปิดหน้า";
  try {
    await open(page, p, state);
    step = "เปิดสวิตช์";
    let group = await openSwitch(page, p, w);
    if ((await group.getAttribute("aria-label")) !== "ธีมสี") fail(`aria-label ของ radiogroup ${tag}`);
    const radios = group.locator('[role="radio"]');
    if ((await radios.count()) !== 3) fail(`ต้องมี radio 3 ตัว ${tag}`);
    step = "กด มืด";
    await group.locator('[role="radio"][data-v="dark"]').click();
    let s = await themeState(page);
    if (!isDark(s) || s.pref !== "dark") fail(`กด "มืด" แล้วไม่มืดทันที ${tag}: ${JSON.stringify(s)}`);
    step = "รีโหลด+เปิดสวิตช์";
    await page.reload({ waitUntil: "networkidle" });
    s = await themeState(page);
    group = await openSwitch(page, p, w);
    const checked = await group.locator('[role="radio"][aria-checked="true"]').getAttribute("data-v");
    if (!isDark(s) || checked !== "dark") fail(`รีโหลดแล้วไม่จำ "มืด" ${tag}: ${JSON.stringify(s)} checked=${checked}`);
    // คีย์บอร์ด: โฟกัส radio ที่เลือกอยู่ แล้วลูกศรซ้าย → "สว่าง" (ถูกเลือก + โฟกัสย้ายตาม)
    await group.locator('[role="radio"][data-v="dark"]').focus();
    await page.keyboard.press("ArrowLeft");
    s = await themeState(page);
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-v"));
    if (!isLight(s) || focused !== "light") fail(`คีย์บอร์ด ลูกศรซ้าย → สว่าง ${tag}: ${JSON.stringify(s)} focus=${focused}`);
    const tabStops = await group.locator('[role="radio"][tabindex="0"]').count();
    if (tabStops !== 1) fail(`roving tabindex ต้องมีจุดเดียว ${tag}: ${tabStops}`);
    step = "กด ตามระบบ";
    // ตามระบบ → รีโหลด ระบบมืด → มืด
    await group.locator('[role="radio"][data-v="system"]').click();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload({ waitUntil: "networkidle" });
    s = await themeState(page);
    if (!isDark(s) || s.pref !== "system") fail(`"ตามระบบ" หลังรีโหลด (ระบบมืด) ไม่มืด ${tag}: ${JSON.stringify(s)}`);
    else ok(`จำค่า + คีย์บอร์ด + aria ${tag}`);
  } catch (e) {
    fail(`สลับธีม ${tag} ขั้น "${step}": ${mask(e.message).slice(0, 300)}`);
  } finally {
    await ctx.close();
  }
}

/** ตอน <body> ถูกสร้าง + เฟรมแรก: data-theme และพื้น body ต้องถูกแล้ว */
const PROBE = () => {
  const rec = (k) => {
    const b = document.body;
    if (!b) return;
    window.__probe = window.__probe || {};
    window.__probe[k] = { theme: document.documentElement.getAttribute("data-theme"), bg: getComputedStyle(b).backgroundColor };
  };
  new MutationObserver((_, mo) => {
    if (!document.body) return;
    mo.disconnect();
    rec("body");
    requestAnimationFrame(() => rec("frame"));
  }).observe(document, { childList: true, subtree: true });
};
const lumOf = (s) => {
  const c = (s.match(/[\d.]+/g) || []).map(Number);
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};

async function noFlash(p, state, w) {
  for (const [stored, scheme, want] of [
    ["dark", "light", "dark"],
    ["light", "dark", "light"],
    [null, "dark", "dark"],
  ]) {
    const tag = `${p} [${state} @${w}] จำ=${stored ?? "ไม่เคยเลือก"} ระบบ=${scheme}`;
    const ctx = await newCtx({ w, state, scheme, stored });
    await ctx.addInitScript(PROBE);
    // หน่วง JS ของ Next 2 วิ — ธีมต้องถูกก่อน React โหลด
    await ctx.route("**/_next/static/chunks/**", async (route) => {
      await new Promise((r) => setTimeout(r, 2000));
      await route.continue().catch(() => {});
    });
    const page = await ctx.newPage();
    try {
      await page.goto(urlOf(p, state), { waitUntil: "domcontentloaded", timeout: 180000 });
      await page.waitForFunction(() => window.__probe && window.__probe.frame, null, { timeout: 30000 });
      const pr = await page.evaluate(() => window.__probe);
      const good = (x) => x && x.theme === want && (want === "dark" ? lumOf(x.bg) < 0.05 : lumOf(x.bg) > 0.8);
      if (!good(pr.body) || !good(pr.frame)) fail(`กะพริบ ${tag}: ${JSON.stringify(pr)}`);
      else ok(`ไม่กะพริบ ${tag}`);
    } catch (e) {
      fail(`ไม่กะพริบ ${tag}: ${mask(e.message).slice(0, 200)}`);
    } finally {
      await ctx.close();
    }
  }
}

async function noJsFallback(p, state, w) {
  const tag = `${p} [${state} @${w}] JS ปิด ระบบมืด`;
  const ctx = await newCtx({ w, state, scheme: "dark", stored: "skip", js: false });
  const page = await ctx.newPage();
  try {
    await page.goto(urlOf(p, state), { waitUntil: "load", timeout: 180000 });
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor).catch(() => null);
    if (!bg || lumOf(bg) >= 0.05) fail(`${tag}: พื้น ${bg}`);
    else ok(tag);
  } catch (e) {
    fail(`${tag}: ${mask(e.message).slice(0, 200)}`);
  } finally {
    await ctx.close();
  }
}

async function followSystem(p, state, w) {
  const tag = `${p} [${state} @${w}] ไม่เคยเลือก`;
  const ctx = await newCtx({ w, state, scheme: "dark", stored: null });
  const page = await ctx.newPage();
  try {
    await open(page, p, state);
    let s = await themeState(page);
    if (!isDark(s) || s.pref !== "system") fail(`${tag} ระบบมืด: ${JSON.stringify(s)}`);
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForTimeout(200);
    s = await themeState(page);
    if (!isLight(s)) fail(`${tag} ระบบเปลี่ยนเป็นสว่างระหว่างเปิดหน้า: ${JSON.stringify(s)}`);
    await page.reload({ waitUntil: "networkidle" });
    s = await themeState(page);
    if (!isLight(s)) fail(`${tag} ระบบสว่างหลังรีโหลด: ${JSON.stringify(s)}`);
    else ok(`ตามระบบ ${tag}`);
  } catch (e) {
    fail(`${tag}: ${mask(e.message).slice(0, 200)}`);
  } finally {
    await ctx.close();
  }
}

/** skeleton ระหว่างกดลิงก์ไปหน้าอื่น (หน่วงคำขอ RSC) ในโหมดมืด */
async function skeleton(state, w) {
  const tag = `skeleton / → /stocks [${state} @${w}]`;
  const ctx = await newCtx({ w, state, scheme: "light", stored: "dark" });
  const page = await ctx.newPage();
  try {
    await open(page, "/", state);
    await ctx.route(/\/stocks.*_rsc=/, async (route) => {
      await new Promise((r) => setTimeout(r, 4000));
      await route.continue().catch(() => {});
    });
    await page.evaluate(() => {
      const a = [...document.querySelectorAll('a[href^="/stocks"]')].find((x) => x.offsetParent !== null);
      a?.click();
    });
    const shown = await page.waitForSelector(".page-loading", { timeout: 3500 }).then(() => true).catch(() => false);
    if (!shown) {
      console.log(`skip ${tag}: ไม่เห็น skeleton (หน้าโหลดเร็ว/ใช้ cache)`);
      return;
    }
    const res = await page.evaluate(scanLight, LIGHT);
    if (res.bad.length) fail(`พื้นสว่างใน ${tag}: ${res.bad.slice(0, 5).map((b) => `${b.where} ${b.color}`).join(" · ")}`);
    else ok(`ไม่มีพื้นสว่าง ${tag} (${res.n} element)`);
  } catch (e) {
    fail(`${tag}: ${mask(e.message).slice(0, 200)}`);
  } finally {
    await ctx.close();
  }
}

async function firstInsightSlug() {
  const ctx = await newCtx({ w: 1024, state: "guest" });
  const page = await ctx.newPage();
  await open(page, "/insights", "guest");
  const href = await page.$eval(".ins-card-title a", (a) => a.getAttribute("href")).catch(() => null);
  await ctx.close();
  return href;
}

let PAGES;
if (PATHS_ARG) PAGES = PATHS_ARG.split(",").map((p) => ({ path: p, states: p === "/login" ? ["guest"] : ["guest", "member"] }));
else {
  const insight = (await firstInsightSlug()) ?? "/insights";
  PAGES = [
    "/", "/stocks", "/stock/NVDA", "/track-record", "/insights", insight, "/research/ai-financing-web",
    "/watchlist", "/best-price", "/request", "/connect", "/donate", "/methodology", "/this-page-does-not-exist",
  ].map((p) => ({ path: p, states: ["guest", "member"] }));
  PAGES.push({ path: "/login", states: ["guest"] });
  PAGES.push({ path: "/admin/logs", states: ["admin"] });
}
const STATES = ["guest", "member"].filter((s) => s !== "member" || MEMBER);

try {
  // 1) พื้นสว่างในโหมดมืด — ทุกหน้า ทุกความกว้าง ทุกสถานะ
  if (!SKIP_SCAN) {
    for (const { path: p, states } of PAGES) {
      for (const state of states) {
        if (state === "member" && !MEMBER) continue;
        if (state === "admin" && !ADMIN) {
          console.log(`skip ${p}: ไม่มี ADMIN_EMAILS ใน env`);
          continue;
        }
        for (const w of WIDTHS) {
          const ctx = await newCtx({ w, state, scheme: "light", stored: "dark" });
          const page = await ctx.newPage();
          const r = await open(page, p, state);
          const expect404 = p === "/this-page-does-not-exist";
          if (!r || (r.status() >= 400 && !(expect404 && r.status() === 404))) {
            fail(`${p} [${state} @${w}] status ${r?.status() ?? "-"}`);
            await ctx.close();
            continue;
          }
          const s = await themeState(page);
          if (!isDark(s)) fail(`${p} [${state} @${w}] เลือกมืดบนระบบสว่างแต่ไม่มืด: ${JSON.stringify(s)}`);
          await scanPage(page, p, state, w);
          await ctx.close();
        }
      }
    }
    for (const state of STATES) for (const w of [390, 1024]) await skeleton(state, w);
  }
  // 2)–4) สวิตช์/จำค่า/ไม่กะพริบ/ตามระบบ — ทุกความกว้าง ทุกสถานะ (หน้าแรก + /stocks · /login เฉพาะ guest)
  for (const state of STATES) {
    for (const w of WIDTHS) {
      await persistence("/", state, w);
      await noFlash("/", state, w);
      await followSystem("/stocks", state, w);
    }
    await noJsFallback("/", state, 390);
  }
  for (const w of [360, 1024]) {
    await persistence("/login", "guest", w);
    await noFlash("/login", "guest", w);
  }
} finally {
  await browser.close();
}

console.log(`\n${fails.length ? `ไม่ผ่าน ${fails.length} ข้อ` : "ผ่านทั้งหมด"} · seed=${SEED} widths=${WIDTHS.join(",")}`);
process.exit(fails.length ? 1 : 0);
