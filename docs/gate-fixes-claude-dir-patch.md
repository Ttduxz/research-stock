# Patch สำหรับ `.claude/**` (เขียนตรงไม่ได้ในงาน inbox 2026-10-31 — ให้ Myself/เจ้าของ apply)

สคริปต์ฝั่ง `scripts/` เปลี่ยนแล้ว ส่วนนี้คือข้อความที่ต้องใส่ใน spec/คำสั่งให้ agent ทำตามด่านใหม่

## 1. `.claude/agents/stock-compliance.md` — หัวข้อ Output
เพิ่มใน JSON ที่เขียน (ระดับเดียวกับ `verdict`, `findings`):
```json
"coverage": { "research_items_total": <จำนวน research_items ใน research.json>, "research_items_checked": <จำนวนที่อ่านครบจริง> }
```
กฎ: อ่าน `research.json` ให้ครบทุก item (ไฟล์ใหญ่อ่านแบ่ง offset/limit) แล้วนับ · `check-compliance.mjs` เทียบกับจำนวนจริง ไม่เท่า/ไม่มี = exit 1
**ผลที่ตามมา:** compliance.json รุ่นก่อนไม่มี `coverage` จะไม่ผ่านด่านจนกว่า agent เขียนใหม่ — ต้อง apply ก่อน full run ครั้งถัดไป

## 2. `.claude/commands/research-stock.md` — ขั้น 4.5 (ด่านภาษา)
ก่อน spawn `stock-compliance` ให้รัน (ไม่ pipe):
`node scripts/check-compliance.mjs <DIR> --precheck` — exit 1 = analysis/theories/research ไฟล์ใดไฟล์หนึ่ง parse ไม่ได้ → ส่งกลับทีมที่เขียนไฟล์นั้นแก้ก่อน ห้าม spawn agent ตรวจไฟล์พัง
(ถึงข้ามขั้นนี้ `check-compliance.mjs <DIR>` ปกติก็ปฏิเสธไฟล์พังเอง และ `ingest.mjs` เรียก `gate-verify.mjs` ซ้ำ)

## 3. `.claude/agents/data-sanity.md` — ตัวอย่าง JSON
ตัวอย่าง `checks_passed` ให้ใช้ชื่อข้อตรวจล้วน ๆ ครบ 7 ข้อที่ไม่มีธง: `staleness, contradiction, aggregation, magnitude, completeness, duplication, sourcing`
(สคริปต์ยืดหยุ่นแล้ว: รับ "staleness (คำอธิบาย)", ตัวพิมพ์ใหญ่, `{check:"..."}` — แต่ข้อที่ไม่ได้ตรวจจริงยังต้องไม่อยู่ในรายการ และทุกข้อต้องอยู่ใน flags หรือ checks_passed)
