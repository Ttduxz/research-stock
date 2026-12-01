#!/usr/bin/env node
/**
 * หน้า /insights + /insights/[slug] (docs/design-brief.md PAGE 6) — ตัวเลข/รายการตรง DB + ตัวกรอง + รายงานแต่ละเรื่อง
 * inbox 2026-11-30-redesign-all-pages ขั้น C · ไม่มีตัวเลขคงที่ในเทส: query DB เอง (อ่านอย่างเดียว) ณ ตอนรัน
 *
 * ใช้: เปิดเว็บที่ port อื่นที่ไม่ใช่ 3000 แล้ว
 *   node scripts/test-insights.mjs --base http://localhost:3100 [--slugs a,b,c]
 *
 *   1) รายการ: หัวหน้า "ยังมีผลอยู่ x/y" · รายงานล่าสุด / ทบทวนล่าสุด = DB · การ์ด = จำนวนเรื่องใน DB · ปิดแล้วอยู่ท้าย
 *   2) ตัวกรอง: ค้นหา ticker (= DB) · มุมมอง/สถานะ/เดือน (= DB) · ชิปกลุ่ม · ค่าอยู่ใน URL · เปิด URL ที่มีตัวกรองได้ผลเดิม
 *      · ล้างตัวกรอง · เรียง "ผลกระทบ" แบ่งชั้น · การ์ดชี้ /insights/<slug> ที่มีจริง
 *   3) รายงาน (สุ่มตามชนิด: ใหม่สุดที่ยังไม่ทบทวน · ทบทวนแล้ว · ปิดแล้ว · ไม่มีภาพ ถ้ามี): หัวข้อ/สถานะ/วันที่รายงาน/ทบทวน = DB
 *      · จำนวนภาพ .hv = visuals_json · ตัวเลขประกอบ = stats_json · แหล่ง = sources_json (http) · สารบัญหัวข้อชี้ id ที่มีจริง
 *      · เมนูในหน้าชี้ section ที่มีจริง · ลิงก์หุ้นชี้ ticker ที่มีในตาราง stocks เท่านั้น · ปิดแล้ว = กล่องผลทบทวนบนสุด
 *   4) ภาพประกอบยัง interactive (กดแท่ง/ขั้นถัดไป แล้วสถานะเปลี่ยน) · ศัพท์ในเนื้อหา (.gl) คลิกแล้วคำอธิบายขึ้น
 *   5) slug ที่ไม่มี → หน้า not-found (ไม่มีเนื้อหารายงาน)
 * exit 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ตั้งค่า/เชื่อมต่อไม่ได้
 */
import { createClient } from "@libsql/client";
import { chromium } from "playwright-core";
import { ROOT, envValue, baseUrl, redact, withTok, browserPath, blockAccessLog } from "./test-web-lib.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const BASE = baseUrl(opt("base", null));
const failures = [];
const notes = [];
const check = (cond, msg) => {
  if (!cond) failures.push(msg);
};
const eq = (label, page, db) => check(page === db, `${label}: หน้าเว็บ ${page} ≠ DB ${db}`);
const fmtDate = (d) =>
  new Date(String(d).slice(0, 10) + "T00:00:00Z").toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const json = (s) => {
  try {
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
};
const tickersOf = (s) => [...new Set(String(s ?? "").split(",").map((t) => t.trim().toUpperCase()).filter(Boolean))];

// ---------------- DB (อ่านอย่างเดียว) ----------------
const url = envValue("TURSO_DATABASE_URL") || `file:${ROOT.split("\\").join("/")}/data/stock.db`;
const db = createClient({ url, authToken: envValue("TURSO_AUTH_TOKEN") || undefined });
let hints, stockSet;
try {
  hints = (
    await db.execute(
      `SELECT slug, title, dek, direction, run_date, COALESCE(status,'active') AS status, last_checked_on, discovered_from,
              stats_json, sources_json, visuals_json, content_md, tldr_md, opinion_md FROM hints`
    )
  ).rows.map((r) => ({ ...r }));
  stockSet = new Set((await db.execute("SELECT ticker FROM stocks")).rows.map((r) => String(r.ticker).toUpperCase()));
} catch (e) {
  console.error("อ่าน DB ไม่ได้:", redact(e.message));
  process.exit(2);
}
if (hints.length === 0) {
  console.error("DB ไม่มี hint — ตรวจอะไรไม่ได้");
  process.exit(2);
}
const maxOf = (xs) => xs.filter(Boolean).reduce((m, d) => (!m || d > m ? d : m), null);
const activeN = hints.filter((h) => h.status === "active").length;

const exe = browserPath();
if (!exe) {
  console.error("ไม่พบ Chrome/Edge — ตั้ง CHROME_PATH");
  process.exit(2);
}
const browser = await chromium.launch({ executablePath: exe, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
await blockAccessLog(ctx);
const page = await ctx.newPage();
const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error" && !/favicon/i.test(m.text())) consoleErrors.push(redact(m.text()).slice(0, 160));
});
const go = async (p) => {
  try {
    return await page.goto(BASE + withTok(p), { waitUntil: "networkidle", timeout: 60000 });
  } catch (e) {
    console.error("เปิดหน้าไม่ได้:", redact(e.message).split("\n")[0]);
    await browser.close();
    process.exit(2);
  }
};
const shownCount = async () => Number((await page.locator(".ins-count b").textContent()).replace(/\D/g, ""));
const cardSlugs = () =>
  page.$$eval(".ins-card-title a", (as) => as.map((a) => a.getAttribute("href").replace("/insights/", "")));

try {
  // ---------- 1) รายการ ----------
  await go("/insights");
  const meta = await page.$$eval(".ins-meta > div", (ds) => ds.map((d) => [d.querySelector("dt").textContent.trim(), d.querySelector("dd").textContent.trim()]));
  const m = Object.fromEntries(meta);
  eq("ยังมีผลอยู่", m["ยังมีผลอยู่"], `${activeN}/${hints.length} เรื่อง`);
  eq("รายงานล่าสุด", m["รายงานล่าสุด"], fmtDate(maxOf(hints.map((h) => h.run_date))));
  const lastRev = maxOf(hints.map((h) => h.last_checked_on));
  eq("ทบทวนล่าสุด", m["ทบทวนล่าสุด"], lastRev ? fmtDate(lastRev) : "ยังไม่มี");
  eq("จำนวนที่แสดง", await shownCount(), hints.length);
  const slugs = await cardSlugs();
  eq("จำนวนการ์ด", slugs.length, hints.length);
  check(new Set(slugs).size === slugs.length, "การ์ดซ้ำ");
  const known = new Set(hints.map((h) => h.slug));
  check(slugs.every((s) => known.has(s)), "การ์ดชี้ slug ที่ไม่มีใน DB");
  const closedSlugs = hints.filter((h) => h.status !== "active").map((h) => h.slug);
  if (closedSlugs.length) {
    const tail = slugs.slice(-closedSlugs.length);
    check(closedSlugs.every((s) => tail.includes(s)), "เรื่องที่ปิดแล้วไม่ได้อยู่ท้ายหน้า");
  }
  // การ์ดบอกวันที่รายงาน/ทบทวนแยกป้าย
  const firstCard = await page.$eval(".ins-card", (c) => [...c.querySelectorAll("dt")].map((d) => d.textContent.trim()));
  check(firstCard.includes("วันที่รายงาน") && firstCard.includes("ทบทวนล่าสุด"), "การ์ดไม่มีป้ายวันที่รายงาน/ทบทวนแยกกัน");

  // ---------- 2) ตัวกรอง ----------
  const tk = tickersOf(hints[0].discovered_from)[0] ?? "NVDA";
  const expectQ = hints.filter(
    (h) => h.title.toLowerCase().includes(tk.toLowerCase()) || String(h.dek ?? "").toLowerCase().includes(tk.toLowerCase()) || tickersOf(h.discovered_from).some((t) => t.includes(tk))
  ).length;
  await page.fill("#insight-search", tk);
  await page.waitForTimeout(250);
  eq(`ค้นหา ${tk}`, await shownCount(), expectQ);
  check(new URL(page.url()).searchParams.get("q") === tk, "คำค้นไม่อยู่ใน URL");
  await page.click(".ins-reset");
  await page.waitForTimeout(150);
  eq("ล้างตัวกรอง", await shownCount(), hints.length);
  check(!new URL(page.url()).searchParams.get("q"), "ล้างตัวกรองแล้ว URL ยังมี q");

  const selects = page.locator(".ins-field select");
  for (const dir of ["positive", "negative", "mixed"]) {
    await selects.nth(0).selectOption(dir);
    await page.waitForTimeout(120);
    eq(`มุมมอง ${dir}`, await shownCount(), hints.filter((h) => h.direction === dir).length);
  }
  await selects.nth(0).selectOption("");
  const statusVals = await selects.nth(1).locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  for (const st of statusVals) {
    await selects.nth(1).selectOption(st);
    await page.waitForTimeout(120);
    eq(`สถานะ ${st}`, await shownCount(), hints.filter((h) => h.status === st).length);
  }
  await selects.nth(1).selectOption("");
  const monthVals = await selects.nth(2).locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  eq("ตัวเลือกเดือน", monthVals.join(","), [...new Set(hints.map((h) => h.run_date.slice(0, 7)))].sort().reverse().join(","));
  await selects.nth(2).selectOption(monthVals[0]);
  await page.waitForTimeout(120);
  eq(`เดือน ${monthVals[0]}`, await shownCount(), hints.filter((h) => h.run_date.startsWith(monthVals[0])).length);
  check(new URL(page.url()).searchParams.get("month") === monthVals[0], "เดือนไม่อยู่ใน URL");
  await selects.nth(2).selectOption("");

  // ชิปกลุ่ม: ผลรวมแต่ละชิป ≥ ทั้งหมด (เรื่องเดียวอยู่ได้หลายกลุ่ม) · กดแล้วจำนวน = ตัวเลขบนชิป
  const chips = await page.$$eval(".ins-chip", (cs) => cs.map((c) => Number(c.querySelector(".ins-chip-n").textContent)));
  eq("ชิปทุกกลุ่ม", chips[0], hints.length);
  check(chips.slice(1).reduce((a, b) => a + b, 0) >= hints.length, "ผลรวมชิปกลุ่มน้อยกว่าจำนวนเรื่อง");
  await page.locator(".ins-chip").nth(1).click();
  await page.waitForTimeout(120);
  eq("ชิปกลุ่มแรก", await shownCount(), chips[1]);
  check(!!new URL(page.url()).searchParams.get("seg"), "กลุ่มไม่อยู่ใน URL");
  await page.locator(".ins-chip").nth(0).click();

  // เรียงตามผลกระทบ → หัวข้อชั้น
  await selects.nth(3).selectOption("impact");
  await page.waitForTimeout(150);
  const groupTitles = await page.$$eval(".ins-group-title", (hs) => hs.map((h) => h.textContent));
  check(groupTitles.some((t) => /85–100|60–84|ต่ำกว่า 60/.test(t)), "เรียงตามผลกระทบแต่ไม่แบ่งชั้น");

  // URL ที่มีตัวกรอง → ผลเดิม
  await go("/insights?dir=negative&sort=newest");
  eq("เปิด URL ?dir=negative", await shownCount(), hints.filter((h) => h.direction === "negative").length);
  const newest = await cardSlugs();
  const expectNewest = hints
    .filter((h) => h.direction === "negative" && h.status === "active")
    .sort((a, b) => b.run_date.localeCompare(a.run_date))[0];
  if (expectNewest) check(hints.find((h) => h.slug === newest[0]).run_date === expectNewest.run_date, "เรียงรายงานใหม่สุดก่อนไม่ถูก");

  // ---------- 3) รายงานรายเรื่อง ----------
  const pickSlugs = opt("slugs", null)?.split(",");
  const byDate = [...hints].sort((a, b) => b.run_date.localeCompare(a.run_date));
  const cases = pickSlugs
    ? pickSlugs.map((s) => hints.find((h) => h.slug === s)).filter(Boolean)
    : [
        byDate.find((h) => !h.last_checked_on), // ใหม่สุดที่ยังไม่ทบทวน
        byDate.find((h) => h.last_checked_on && h.status === "active"), // ทบทวนแล้วยังมีผล
        byDate.find((h) => h.status !== "active"), // ปิดแล้ว
        byDate.find((h) => !json(h.visuals_json)?.length), // ไม่มีภาพ
        byDate.find((h) => tickersOf(h.discovered_from).some((t) => !stockSet.has(t))), // ต้นทางไม่ใช่หุ้นในระบบ
        byDate[byDate.length - 1], // เก่าสุด
      ];
  const kinds = ["ยังไม่ทบทวน", "ทบทวนแล้ว", "ปิดแล้ว", "ไม่มีภาพ", "ต้นทางนอกระบบ", "เก่าสุด"];
  cases.forEach((c, i) => !c && !pickSlugs && notes.push(`ไม่มีเรื่องชนิด "${kinds[i]}" ใน DB ตอนนี้ — ข้าม`));
  let testedVisual = false;
  let testedGloss = false;
  for (const h of [...new Map(cases.filter(Boolean).map((c) => [c.slug, c])).values()]) {
    const where = `/insights/${h.slug}`;
    const r = await go(where);
    check(r.status() === 200, `${where}: สถานะ ${r.status()}`);
    const d = await page.evaluate(() => {
      const facts = Object.fromEntries(
        [...document.querySelectorAll(".ins-facts > div")].map((x) => [x.querySelector("dt").textContent.trim(), x.querySelector("dd").textContent.trim()])
      );
      return {
        title: document.querySelector(".ins-dtitle")?.textContent.trim(),
        facts,
        review: !!document.querySelector(".ins-review"),
        reviewTop: !!document.querySelector(".ins-dhero .ins-review"),
        hv: document.querySelectorAll("#hint-content .hv").length,
        stats: document.querySelectorAll(".ins-stats > li").length,
        sources: document.querySelectorAll("#sources .ins-src-group li").length,
        outline: [...document.querySelectorAll(".ins-outline a")].map((a) => a.getAttribute("href")),
        toc: [...document.querySelectorAll(".ins-toc a")].map((a) => a.getAttribute("href")),
        stockLinks: [...document.querySelectorAll("a[href^='/stock/']")].map((a) => a.getAttribute("href").split("/")[2].toUpperCase()),
        ids: [...document.querySelectorAll("[id]")].map((e) => e.id),
        tldr: !!document.querySelector("#summary"),
        opinion: !!document.querySelector("#opinion"),
      };
    });
    eq(`${where} หัวข้อ`, d.title, h.title);
    const stLabel = { active: "ยังมีผลอยู่", "played-out": "เกิดขึ้นครบแล้ว", invalidated: "ถูกหักล้างแล้ว" }[h.status];
    eq(`${where} สถานะ`, d.facts["สถานะ"], stLabel);
    eq(`${where} วันที่รายงาน`, d.facts["วันที่รายงาน"], fmtDate(h.run_date));
    eq(`${where} ทบทวนล่าสุด`, d.facts["ทบทวนล่าสุด"], h.last_checked_on ? fmtDate(h.last_checked_on) : "ยังไม่ได้ทบทวน");
    if (h.status !== "active") check(d.reviewTop, `${where}: เรื่องที่ปิดแล้วไม่มีกล่องผลทบทวนบนสุด`);
    eq(`${where} ภาพประกอบ`, d.hv, json(h.visuals_json)?.length ?? 0);
    eq(`${where} ตัวเลขประกอบ`, d.stats, json(h.stats_json)?.length ?? 0);
    eq(`${where} แหล่งข้อมูล`, d.sources, (json(h.sources_json) ?? []).filter((s) => /^https?:\/\//i.test(s.url ?? "")).length);
    eq(`${where} ประเด็นหลัก`, d.tldr, !!h.tldr_md);
    eq(`${where} ความเห็น`, d.opinion, !!h.opinion_md);
    const h2n = (String(h.content_md).match(/^## /gm) ?? []).length;
    if (h2n > 1) eq(`${where} สารบัญหัวข้อ`, d.outline.length, h2n);
    for (const a of [...d.outline, ...d.toc]) check(d.ids.includes(a.slice(1)), `${where}: ลิงก์ ${a} ไม่มีปลายทาง`);
    for (const t of d.stockLinks) check(stockSet.has(t), `${where}: ลิงก์ไป /stock/${t} ที่ไม่มีในระบบ`);
    for (const t of tickersOf(h.discovered_from).filter((t) => stockSet.has(t)))
      check(d.stockLinks.includes(t), `${where}: หุ้นต้นทาง ${t} ไม่มีลิงก์`);

    // 4) ภาพยัง interactive
    if (!testedVisual && d.hv > 0) {
      const bar = page.locator("#hint-content .hv-bar-col").nth(1);
      const next = page.locator("#hint-content .hv-btn[aria-label='ขั้นถัดไป']").first();
      if (await bar.count()) {
        await bar.scrollIntoViewIfNeeded();
        await bar.click();
        check(/is-active/.test(await bar.getAttribute("class")), `${where}: กดแท่งในภาพแล้วไม่เปลี่ยนสถานะ`);
        testedVisual = true;
      } else if (await next.count()) {
        await next.scrollIntoViewIfNeeded();
        const dot = page.locator("#hint-content .hv-dot").nth(1);
        await next.click();
        await page.waitForTimeout(150);
        check((await dot.getAttribute("aria-selected")) === "true", `${where}: กดขั้นถัดไปในภาพแล้วไม่เปลี่ยน`);
        testedVisual = true;
      }
    }
    if (!testedGloss) {
      const g = page.locator("#hint-content .gl").first();
      if (await g.count()) {
        await g.scrollIntoViewIfNeeded();
        await g.click();
        await page.waitForTimeout(100);
        check(await page.locator(".gl-tip.is-on").count(), `${where}: คลิกศัพท์ในเนื้อหาแล้วคำอธิบายไม่ขึ้น`);
        await page.mouse.move(0, 0);
        await page.waitForTimeout(100);
        check(await page.locator(".gl-tip.is-on").count(), `${where}: ศัพท์ที่คลิกเปิดไว้ปิดเองเมื่อเมาส์ออก (พึ่ง hover)`);
        await g.click();
        await page.waitForTimeout(100);
        check(!(await page.locator(".gl-tip.is-on").count()), `${where}: คลิกซ้ำแล้วคำอธิบายไม่ปิด`);
        await page.keyboard.press("Enter");
        await page.waitForTimeout(100);
        check(await page.locator(".gl-tip.is-on").count(), `${where}: กด Enter ที่ศัพท์แล้วคำอธิบายไม่ขึ้น`);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(100);
        check(!(await page.locator(".gl-tip.is-on").count()), `${where}: กด Esc แล้วคำอธิบายไม่ปิด`);
        testedGloss = true;
      }
    }
  }
  check(testedVisual, "ไม่ได้ทดสอบภาพ interactive เลย (ไม่เจอแท่ง/ขั้นในภาพ)");
  check(testedGloss, "ไม่ได้ทดสอบศัพท์ในเนื้อหาเลย");

  // ---------- 5) slug ที่ไม่มี ----------
  const nErr = consoleErrors.length;
  const nf = await go("/insights/no-such-insight-xyz");
  // ตอนนี้ตอบ 404 จริง (QA r5 ข้อ 3) — browser จึงพิมพ์ "status of 404" ของหน้านี้เอง = ผลที่ต้องการ ไม่นับเป็น error
  consoleErrors.splice(nErr, consoleErrors.length - nErr, ...consoleErrors.slice(nErr).filter((e) => !/status of 404/.test(e)));
  check(nf.status() === 404, `slug ที่ไม่มี: ตอบ ${nf.status()} (ต้อง 404)`);
  const nfd = await page.evaluate(() => ({ doc: !!document.querySelector(".ins-dtitle"), text: document.body.innerText }));
  check(!nfd.doc && /404|ไม่พบ|could not be found/i.test(nfd.text), "slug ที่ไม่มี: ไม่ได้หน้า not-found");
  notes.push(`slug ที่ไม่มี: สถานะ HTTP ${nf.status()}`);
} catch (e) {
  failures.push(`สคริปต์ล้ม: ${redact(e.message).split("\n")[0]}`);
}
await browser.close();

if (consoleErrors.length) failures.push(`console error: ${[...new Set(consoleErrors)].slice(0, 5).join(" | ")}`);
for (const n of notes) console.log(`หมายเหตุ: ${n}`);
if (failures.length) {
  console.log(`ไม่ผ่าน ${failures.length} จุด`);
  for (const f of failures) console.log(` - ${f}`);
  process.exit(1);
}
console.log(`ผ่าน — insight ${hints.length} เรื่อง (ยังมีผล ${activeN}) · ตรวจรายการ ตัวกรอง รายงานรายเรื่อง ภาพ interactive ศัพท์ และ not-found`);
