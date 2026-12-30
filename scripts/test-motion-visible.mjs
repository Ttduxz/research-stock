#!/usr/bin/env node
/**
 * เนื้อหาต้องไม่ค้างซ่อน (inbox 2026-12-30-home-hero-trustflow งาน 2 · docs/hallmark-audit-2026-12-30.md กอง ก ข้อ 1–4)
 * รันแบบ "ไม่เปิด" reduced motion โดยตั้งใจ — เทสอื่นใช้ reducedMotion: "reduce" จึงมองไม่เห็นบั๊กชุดนี้
 *   1) /stock/[ticker]: จุด bear/base/bull เส้นราคา แถบโซน และแถบ margin ต้องเห็น · แถบ margin ยาวเท่าตัวเลข (เต็ม = 100%)
 *   2) /insights/[slug]: ศัพท์ .gl ตอนโฟกัสด้วยคีย์บอร์ดต้องมี outline
 *   3) /insights/[slug]: ภาพต้องแสดงค่าจริงแม้ bundle ไม่โหลด
 *   4) /stock/[ticker]: กราฟการเงินต้องแสดงแม้ bundle ไม่โหลด
 * ไม่มี element ให้ตรวจ = ไม่ผ่าน (กันเทสผ่านเพราะหา selector ไม่เจอ)
 *
 * ใช้: node scripts/test-motion-visible.mjs --base http://localhost:3100 [--ticker NVDA] [--slug <slug>]
 * exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import { chromium } from "playwright-core";
import { baseUrl, redact, withTok, browserPath, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const STOCK = `/stock/${opt("ticker", "NVDA")}`;
const INSIGHT = `/insights/${opt("slug", "hyperscaler-ai-debt-wave-credit-repricing")}`;

const failures = [];

async function open(browser, path, noBundle) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "no-preference" });
  await blockAccessLog(ctx);
  if (noBundle) await ctx.route(/\/_next\/static\/.*\.js/, (r) => r.abort());
  const page = await ctx.newPage();
  const res = await page.goto(BASE + withTok(path), { waitUntil: noBundle ? "load" : "networkidle", timeout: 60000 });
  if (!res || res.status() >= 400) throw new Error(`${path} ตอบ ${res && res.status()}`);
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
  await page.waitForTimeout(1200);
  return { ctx, page };
}

/** นับ element ที่ถูกซ่อนด้วย opacity 0 / scale 0 / ขนาด 0 (ตาม prop) */
async function hidden(page, label, selectors) {
  const rows = await page.evaluate((sels) => {
    const bad = (el, how) => {
      const cs = getComputedStyle(el);
      if (Number(cs.opacity) === 0) return true;
      if (cs.transform !== "none") {
        const m = new DOMMatrix(cs.transform);
        if (m.a === 0 || m.d === 0) return true;
      }
      return how === "size" ? parseFloat(cs.width) === 0 || parseFloat(cs.height) === 0 : false;
    };
    return sels.map(([sel, how]) => {
      const els = [...document.querySelectorAll(sel)];
      return { sel, n: els.length, hidden: els.filter((e) => bad(e, how)).length };
    });
  }, selectors);
  for (const r of rows) {
    console.log(`${label} ${r.sel}: ${r.n} ชิ้น · ซ่อน ${r.hidden}`);
    if (r.n === 0) failures.push(`${label}: ไม่พบ ${r.sel}`);
    if (r.hidden > 0) failures.push(`${label}: ${r.sel} ค้างซ่อน ${r.hidden}/${r.n}`);
  }
}

let browser;
try {
  browser = await chromium.launch({ executablePath: browserPath(), headless: true });
  const jobs = [
    async () => {
      const { ctx, page } = await open(browser, STOCK, false);
      await hidden(page, "หน้าหุ้น", [[".ladder-dot"], [".ladder-price"], [".ladder-zone"], [".meter .fill"]]);
      const meters = await page.evaluate(() =>
        [...document.querySelectorAll(".meter")].map((m) => ({
          pct: parseFloat(m.querySelector(".meter-top b").textContent),
          bar: (m.querySelector(".fill").getBoundingClientRect().width / m.querySelector(".track").getBoundingClientRect().width) * 100,
        }))
      );
      for (const m of meters) {
        const want = Math.min(100, Math.max(0, m.pct));
        console.log(`แถบ margin ${m.pct}%: ยาว ${m.bar.toFixed(1)}%`);
        if (!(Math.abs(m.bar - want) <= 1)) failures.push(`แถบ margin ${m.pct}% ยาว ${m.bar.toFixed(1)}% ไม่ตรงตัวเลข`);
      }
      await ctx.close();
    },
    async () => {
      const { ctx, page } = await open(browser, INSIGHT, false);
      const gl = page.locator(".gl").first();
      await page.keyboard.press("Shift"); // ให้เบราว์เซอร์นับเป็นการใช้คีย์บอร์ด
      await gl.focus();
      const o = await gl.evaluate((e) => {
        const cs = getComputedStyle(e);
        return { fv: e.matches(":focus-visible"), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
      });
      console.log(`ศัพท์ .gl โฟกัส: outline ${o.style} ${o.width}px`);
      if (!o.fv || o.style === "none" || o.width < 2) failures.push("ศัพท์ .gl: โฟกัสด้วยคีย์บอร์ดไม่มี outline");
      await ctx.close();
    },
    async () => {
      const { ctx, page } = await open(browser, INSIGHT, true);
      await hidden(page, "ภาพ insight (ไม่มี bundle)", [[".hv-bar", "size"], [".hv-cmp-bar", "size"], [".hv-node"], [".hv-mark"]]);
      await ctx.close();
    },
    async () => {
      const { ctx, page } = await open(browser, STOCK, true);
      await hidden(page, "กราฟการเงิน (ไม่มี bundle)", [[".chart-bar"], [".chart-val"], [".chart-dot"]]);
      await ctx.close();
    },
  ];
  await Promise.all([jobs.slice(0, 2), jobs.slice(2)].map(async (q) => { for (const j of q) await j(); }));
  await browser.close();
} catch (e) {
  console.error(redact(`ตั้งค่า/เชื่อมต่อไม่ได้: ${e?.message ?? e}`));
  await browser?.close();
  process.exit(2);
}

if (failures.length) {
  console.log(`\nไม่ผ่าน ${failures.length} จุด:`);
  for (const f of failures) console.log("  - " + f);
  process.exit(1);
}
console.log("\nผ่านทั้งหมด");
