import { unstable_cache } from "next/cache";
import * as db from "@/lib/db";

/**
 * query ที่หน้าเว็บใช้ ห่อด้วย cache 60 วินาที — หน้าเว็บ import จากไฟล์นี้ ไม่ใช่จาก lib/db.ts ตรงๆ
 *
 * ทำไม cache ได้: ข้อมูลเปลี่ยนเฉพาะตอนรัน pipeline / รอบทบทวน (ingest) ไม่ได้ต่างกันตามคนดู
 * แต่ทุกคลิกเดิมต้องวิ่ง Vercel (us-east) → Turso หลายรอบ + ดึงข้อมูลก้อนใหญ่ใหม่หมด
 * แลกกับ: หลัง ingest เว็บจริงเห็นข้อมูลใหม่ช้าสุด ~60 วินาที (เดิมทันที)
 *
 * แยกไฟล์ออกจาก lib/db.ts เพราะ unstable_cache ใช้ได้เฉพาะใน Next — สคริปต์/เทสต์ที่ import lib/db.ts ตรงๆ จะได้ไม่พัง
 * argument ของฟังก์ชัน (ticker / runId / slug) ถูกรวมเข้า cache key ให้อัตโนมัติ
 * access_logs ไม่อยู่ในนี้ตั้งใจ — หน้า /admin/logs ต้องเห็นของล่าสุดเสมอ
 */
const opts = { revalidate: 60, tags: ["db"] };

export const listStocksWithLatest = unstable_cache(db.listStocksWithLatest, ["db:listStocksWithLatest"], opts);
export const getStock = unstable_cache(db.getStock, ["db:getStock"], opts);
export const listRuns = unstable_cache(db.listRuns, ["db:listRuns"], opts);
export const getRunBundle = unstable_cache(db.getRunBundle, ["db:getRunBundle"], opts);
export const listHints = unstable_cache(db.listHints, ["db:listHints"], opts);
export const listStockSectors = unstable_cache(db.listStockSectors, ["db:listStockSectors"], opts);
export const listLatestRunInsightSlugs = unstable_cache(
  db.listLatestRunInsightSlugs,
  ["db:listLatestRunInsightSlugs"],
  opts
);
export const getHint = unstable_cache(db.getHint, ["db:getHint"], opts);
export const listLatestSnapshots = unstable_cache(db.listLatestSnapshots, ["db:listLatestSnapshots"], opts);
export const listActiveItems = unstable_cache(db.listActiveItems, ["db:listActiveItems"], opts);
export const listReviews = unstable_cache(db.listReviews, ["db:listReviews"], opts);
export const listLatestReviews = unstable_cache(db.listLatestReviews, ["db:listLatestReviews"], opts);
export const listThesisChecks = unstable_cache(db.listThesisChecks, ["db:listThesisChecks"], opts);
/**
 * ไม่ห่อ cache โดยตั้งใจ (2026-11-30, inbox home-review-r2 ข้อ 7)
 * ผลของ query นี้ใหญ่เกิน 2MB (เพดานของ data cache ใน Next) → ค่าใหม่ "เขียนลง cache ไม่ได้" แต่ค่าเก่าที่เคยเขียนไว้
 * ตอนข้อมูลยังเล็ก (entry 15 ต.ค. 2569 ที่มีรอบทบทวนถึง 14 ต.ค.) ยังถูกเสิร์ฟต่อแบบ stale-while-revalidate ไม่มีวันหมด
 * หน้าแรก / ผลงานย้อนหลัง / สำรวจหุ้น / login จึงเคยโชว์ตัวเลขและ "ทบทวนล่าสุด 14 ต.ค." ค้าง ทั้งที่ DB มีถึง 19 พ.ย.
 * อ่านตรงจาก DB ทุกครั้ง = พฤติกรรมเดียวกับที่ cache ทำได้จริงอยู่แล้ว (เกิน 2MB ไม่เคยถูกเก็บ) แต่ไม่ค้างของเก่า
 */
export const listTrackRecordRows = db.listTrackRecordRows;
/**
 * ผลตรวจแบบเบา (ไม่มีข้อความ ~150KB) — หน้าแรก / ผลงานย้อนหลัง / สำรวจหุ้น / login ใช้ตัวนี้นับตัวเลข
 * เล็กกว่าเพดาน 2MB ของ data cache มาก จึง cache 60 วินาทีได้เหมือน query อื่น (ไม่เจอปัญหาค่าค้างแบบ listTrackRecordRows)
 */
export const listTrackRecordSlim = unstable_cache(db.listTrackRecordSlim, ["db:listTrackRecordSlim"], opts);
/** ข้อความเต็มเฉพาะข้อที่หน้านั้นแสดงจริง (≤ ~100 ข้อต่อหน้า) — ไม่ cache: key ต่างกันทุกหน้า/ตัวกรอง */
export const getTrackRecordDetails = db.getTrackRecordDetails;
/**
 * ข้อความเต็มของชุดเล็กที่หน้าแรกใช้ (ฟีดรอบทบทวน ~หลักสิบข้อ — ขนาดอยู่ที่ scripts/measure-home-skeleton.mjs / outbox r6) cache 60 วินาทีได้
 * ห้ามใช้กับชุดใหญ่ (เพดาน data cache 2MB — เกินแล้วค่าเก่าค้าง ดูเหตุที่ listTrackRecordRows ด้านบน) · key = รายการ id
 */
export const getTrackRecordDetailsSmall = unstable_cache(db.getTrackRecordDetails, ["db:getTrackRecordDetailsSmall"], opts);
/** ข้อความย่อของการ์ดใน /track-record — ไม่ cache เหตุผลเดียวกับ getTrackRecordDetails */
export const getTrackRecordPreviews = db.getTrackRecordPreviews;
/** ทุกผลตัดสินแบบไม่มีข้อความ (~3 พันแถว ≈ 200KB) สำหรับผลสะสมรายสัปดาห์ — ต่ำกว่าเพดาน 2MB จึง cache ได้ */
export const listTrackRecordHistory = unstable_cache(db.listTrackRecordHistory, ["db:listTrackRecordHistory"], opts);
