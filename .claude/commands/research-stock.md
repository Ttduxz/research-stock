---
description: รัน pipeline วิเคราะห์หุ้นเต็มรูปแบบ (research → analyze → theorize → บันทึกลง DB) สำหรับ ticker ที่ระบุ
argument-hint: <TICKER> [ชื่อบริษัท/ตลาด ถ้า ticker กำกวม]
---

รัน pipeline วิเคราะห์หุ้นสำหรับ: $ARGUMENTS

คุณคือ orchestrator ของระบบ Tee Stock Research ทำตามขั้นตอนนี้ตามลำดับ (ขั้น 2-4.5 ต้องรอผลขั้นก่อนหน้า):

**ด่านตรวจ 2 ด่านที่ข้ามไม่ได้:** 2.7 ตรวจข้อมูลก่อนคิด (`data-sanity` → `check-sanity.mjs`) และ 4.5 ตรวจภาษาก่อนเผยแพร่ (`stock-compliance` → `check-compliance.mjs`) — ทั้งคู่เป็น agent ที่ *หาและชี้* เท่านั้น สคริปต์เป็นคนตัดสินผ่าน/ไม่ผ่าน และคนแก้คือทีมที่เขียนของนั้น (researcher / analyst / theorist) ไม่ใช่ตัวด่านเอง

**ขั้น 2.5 กับ 2.6 ต่างจุดประสงค์กัน** — 2.5 คือหุ้นตัวนี้ *สร้าง* hint ใหม่หรือไม่ (research team เจอเรื่องใหญ่ระหว่างค้น), 2.6 คือหุ้นตัวนี้ *ได้รับผลกระทบจาก* hint ที่มีอยู่แล้วหรือไม่ (ไม่ว่าจะเป็นของวันนี้หรือเก่ากว่านั้น) — ทำทั้งคู่ทุกครั้ง ทั้งสองขั้นมักจะไม่มีอะไรให้ทำ (ไม่มี hint ใหม่ / ไม่เกี่ยวข้องกับ hint เก่า) ซึ่งเป็นเรื่องปกติ

**กติกาประหยัด token (สำคัญ):** ทีม agent ถูกกำหนดโมเดลไว้ในไฟล์ spec แล้ว (researcher/data-sanity/stock-compliance = sonnet, analyst/theorist = opus, `hint-analyst` = fable — ตั้งแต่ 2026-09-29 เพราะ opus ทุกทีมกินโควตาเกิน) ห้าม override; ระหว่างรอ agent อย่าโพสต์ข้อความสถานะยาว — โพสต์เฉพาะตอนมี action จริง; **orchestrator ห้ามอ่านไฟล์ JSON ของ pipeline เอง** (ส่ง path ให้ agent, ตรวจด้วยสคริปต์/`ls`) · **1 session = 1 ticker และเปิดทีละ session** — 28 ก.ย. เปิด 6 session ขนานกันจนชน 5-hour limit พร้อมกัน ถูกตัดกลางทาง 5 session

**โควตาค้นเว็บ:** WebSearch มีโควตา ~200 ครั้งต่อ session ใช้ร่วมกันทุก agent — full run กินราว 60-100 ครั้ง **ห้ามรันคำสั่งนี้ต่อท้าย `/review-week` หรือหลังรันหุ้นไปแล้ว 2 ตัวใน session เดียวกัน** (นี่คือสาเหตุที่รายงาน PLTR/TSLA 2026-09-17 ออกมาอ้างหน้ารวมข่าวแทนต้นทาง) ถ้า researcher รายงานว่าโควตาหมด pipeline จะหยุดที่ขั้น 2.7 (exit 2) ให้บอก user เปิด session ใหม่แล้วรัน `--resume`

**อาร์กิวเมนต์เสริม:** `--resume` = ทำต่อจากขั้นที่ค้าง (ขั้นไหนก็ได้ — research partial, หลัง sanity, หลัง analyst, ค้างด่านภาษา, ยังไม่ ingest) · `--review=latest` (หรือ `--review=<id>`) = รอบนี้เกิดจาก reviewer ยกธง — ส่งต่อให้ `assemble-bundle.mjs` ซึ่งหยิบ id ของรอบทบทวนล่าสุดของ ticker จาก DB ให้เอง (ต้อง stance=escalate ไม่งั้นสคริปต์ปฏิเสธ) แล้วผูก `review_id` + `run_type: update` — user ไม่ต้องรู้เลข id

1. **เตรียม workspace** — รันก่อนเสมอ (ทั้งโหมดปกติและ `--resume`):
   ```
   node scripts/pipeline-status.mjs <TICKER>
   ```
   - exit 0 = มีงานค้าง → สคริปต์พิมพ์ DIR + ขั้นถัดไป **ใช้ DIR นั้นแล้วกระโดดไปขั้นนั้นเลย** (ขั้นก่อนหน้าทำเสร็จแล้ว ไฟล์อยู่ครบ ห้ามรันซ้ำ) ถ้ามี `hint-context.md` ใน DIR ใช้แทนการทำขั้น 2.6 ใหม่ · ถ้าสคริปต์บอก `--review=latest` ให้ใช้ตอนขั้น 5 แม้ user ไม่ได้ใส่ · ขั้น 3 / 5 ให้รันสคริปต์ด่านตรวจ (`check-sanity` / `check-compliance`) ยืนยัน exit 0 ก่อน
   - บรรทัด `ซ้ำ — review #X ได้ run #Y ไปแล้ว` = DIR นั้นเป็นการรันซ้ำ **ห้าม ingest** บอก user แล้วจบ
   - exit 5 = ticker นี้มี run ไปแล้วไม่เกิน 3 วัน → **หยุดถาม user ก่อน** (กันรันซ้ำข้าม session — 28 ก.ย. MA ถูกรันสองรอบ เสีย full run ทั้งก้อน)
   - exit 4 = ไม่มีงานค้าง → กำหนด `DIR = pipeline/output/<TICKER>-<YYYY-MM-DD>` (วันที่วันนี้) สร้าง directory แล้วเขียน `<DIR>/run-args.json` = `{"review": "latest"}` ถ้ามี `--review=...` (ไม่มีก็ `{}`) เพื่อให้ session ถัดไปทำต่อได้ถ้าถูกตัดกลางทาง ถ้า ticker กำกวม (มีหลายตลาด) ให้ระบุตลาดตามที่ user บอก หรือเลือกตลาดหลักของหุ้นนั้น
   - เปิด session ใหม่แล้วไม่รู้ว่าค้างอะไรบ้าง: `node scripts/pipeline-status.mjs` (ไม่ใส่ ticker) พิมพ์งานค้างทุกตัวพร้อมคำสั่ง — ตัวที่ขึ้น "ไม่ค้นเว็บ" ถูกกว่ามาก ทำก่อน

2. **Research team**: spawn agent `stock-researcher` ด้วย prompt ที่ระบุ ticker, ชื่อบริษัทเท่าที่รู้, และสั่งให้เขียนผลลง `<DIR>/research.json` — รอจนเสร็จ แล้วอ่านไฟล์ตรวจว่า JSON ถูกต้องและมี research_items
   - โหมด `--resume`: บอก agent ว่า "ทำต่อจาก research.json เดิม" (spec ของ agent รู้ว่าต้องเก็บของเดิม ทำเฉพาะ `coverage.missing` แล้วตั้ง `status: complete`)
   - ถ้า agent รายงานกลับว่าโควตาหมด/เขียนไฟล์เป็น partial: ไม่ต้อง spawn `data-sanity` — รัน `node scripts/check-sanity.mjs <DIR> --coverage-only` เพื่อพิมพ์สถานะ แล้วบอก user ตามข้อ exit 2 ในขั้น 2.7

2.5. **เช็ค hint** (ประเด็นที่กระทบกว้างกว่าหุ้นตัวนี้): ถ้า `research.json` มี `hints` ไม่ว่างเปล่า ให้ทำต่อไปนี้ต่อ hint แต่ละอัน **ก่อน** ไปขั้น 3:
   - รัน `node scripts/list-hints.mjs` เช็คว่ามีรายงาน hint เรื่องเดียวกัน/คล้ายกันถูกทำไปแล้วในช่วง 30 วันที่ผ่านมาหรือไม่ (ใช้วิจารณญาณเทียบหัวข้อ/`dek` ไม่ต้องตรงคำเป๊ะ) — ถ้าซ้ำ ข้าม ไม่ต้องทำซ้ำ
   - ถ้าไม่ซ้ำและยังมั่นใจว่าสำคัญพอ (ดูเกณฑ์ใน spec ของ `stock-researcher`): spawn agent `hint-analyst` ด้วย prompt ที่ส่ง title, why_it_matters, evidence จาก hint นั้น + ticker ที่เจอ (`discovered_from`) + วันที่วันนี้ (`run_date`) สั่งเขียนผลลง `<DIR>/hints/<slug>.json`
   - ตรวจไฟล์ผลลัพธ์ว่ามี `slug`, `title`, `content_md` แล้วรัน `node scripts/ingest-hint.mjs <DIR>/hints/<slug>.json` ตรวจว่าขึ้น `✔ ingested hint`
   - เก็บรายชื่อ hint ที่ทำสำเร็จไว้สรุปในขั้น 7

2.6. **เช็คความเกี่ยวข้องกับ hint ที่มีอยู่แล้ว** (ทั้งของเก่าและที่เพิ่งทำในขั้น 2.5): รัน `node scripts/list-hints.mjs 3650 --active` (ดูย้อนหลังยาวเพราะจุดประสงค์คือหา exposure ไม่ใช่กัน dedup — `--active` ตัด hint ที่รอบทบทวนตัดสินแล้วว่าเกิดขึ้นครบแล้ว/ถูกหักล้างแล้วออก **ห้ามเอาเรื่องพวกนั้นมาปรับหุ้นตัวนี้** ดู `/review-hints`) ดูหัวข้อ+`dek` ทั้งหมด แล้วใช้วิจารณญาณเทียบกับ sector/ธุรกิจของหุ้นที่กำลัง research (จาก `stock.sector`/`details.business_md` ใน research.json) — ถ้าเห็นว่าหุ้นตัวนี้เกี่ยวข้องหรืออาจได้รับผลกระทบจริงๆ (ไม่ใช่เดาเลื่อนลอยหรือแค่อยู่ sector เดียวกันแบบห่างๆ) ให้รัน `node scripts/get-hint.mjs <slug>` ดึงเนื้อหาเต็ม แล้วสรุปสั้นๆ (2-4 ประโยค: ประเด็นคืออะไร + exposure ของหุ้นนี้โดยเฉพาะ) ไว้ส่งต่อในขั้น 3 และ 4 พร้อม slug — ไม่เจอ hint ที่เกี่ยวข้องจริงก็ข้ามได้ ไม่ต้องฝืนหา · **เขียนสรุปนี้ลง `<DIR>/hint-context.md` เสมอ** (ไม่เจอก็เขียน "ไม่มี hint ที่เกี่ยวข้อง") — ถ้า session ถูกตัดหลังจากนี้ รอบ `--resume` ใช้ไฟล์นี้ได้เลยไม่ต้องดึง hint ใหม่

2.7. **ด่านตรวจคุณภาพข้อมูล (data-sanity)** — ก่อนให้ analyst ใช้ตัวเลขใดๆ: spawn agent `data-sanity` ส่ง path `<DIR>/research.json` + วันที่วันนี้ สั่งเขียน `<DIR>/sanity.json` แล้วรัน
   ```
   node scripts/check-sanity.mjs <DIR>
   ```
   - exit 0 (CLEAN/FLAGS) → ไปขั้น 3 โดย**ส่ง path ของ sanity.json ให้ analyst ด้วย** (analyst ต้องอ่านและใส่คำเตือนใน "ข้อจำกัดของการวิเคราะห์" ตามคอลัมน์ `contaminates`)
   - exit 3 (RESOLVE — ค้นเพิ่มแล้วน่าจะหาย: ตัวเลขขัดกัน / ข่าวสำคัญอ้างหน้ารวมข่าว / segment margin หายทั้งที่มี filing / บอกว่าหาไม่ได้แต่ไม่บอกว่าค้นที่ไหน) → ส่งรายการ `[resolve]` จากบรรทัดผลลัพธ์ของสคริปต์กลับให้ `stock-researcher` "โหมดค้นเพิ่ม" แก้เฉพาะจุดที่ระบุ **หนึ่งรอบ** (agent จะตั้ง `coverage.resolve_round = 1`) แล้ว spawn `data-sanity` ใหม่ + รันสคริปต์อีกครั้ง — รอบสองสคริปต์จะลดธง resolve ที่เหลือเป็น flag เอง (researcher ต้องบันทึกแล้วว่าค้นที่ไหนไม่เจอ) → ไปขั้น 3 ตามปกติ · ข้อที่ยังเหลือ analyst จะเขียนได้ว่า "ค้นจาก X แล้วไม่มี" ไม่ใช่ "หาไม่ได้" เฉยๆ
   - exit 2 (PARTIAL — researcher ค้นไม่ครบ เช่นโควตาค้นเว็บหมด) → **หยุด pipeline ทันที** ห้าม spawn analyst บอก user ว่าค้นถึงไหนแล้ว (สคริปต์พิมพ์ `coverage.done`/`missing`) และให้เปิด session ใหม่แล้วรัน `/research-stock <TICKER> --resume` — รายงานที่ทำจากข้อมูลครึ่งเดียวไม่มีค่าพอจะเสีย token ของ analyst/theorist
   - exit 1 (BLOCKING) → ส่งธง blocking (คัดจากบรรทัดผลลัพธ์ของสคริปต์ ไม่ต้องอ่านไฟล์เอง) กลับให้ `stock-researcher` แก้**เฉพาะจุดที่ระบุ**ใน research.json **หนึ่งครั้ง** แล้ว spawn `data-sanity` ใหม่ — ถ้ายัง BLOCKING อยู่ ให้หยุดและบอก user ว่าข้อมูลหุ้นตัวนี้ไม่พอทำรายงานที่เชื่อถือได้ (ดีกว่าออกรายงานที่มั่นใจแต่ผิด)
   - ส่วนใหญ่จะได้ FLAGS สองสามข้อ ซึ่งเป็นเรื่องปกติ — ด่านนี้มีไว้ให้ analyst รู้ว่าตัวเลขไหนต้องระวัง ไม่ใช่เพื่อบล็อก แต่ **"หาไม่ได้" ที่ยังไม่ได้ลองหาจากต้นทางไม่ใช่ข้อจำกัด มันคืองานที่ยังไม่เสร็จ** — นั่นคือหน้าที่ของ exit 3

3. **Analyze team**: spawn agent `stock-analyst` ด้วย prompt ที่บอก path ของ `<DIR>/research.json` **และ `<DIR>/sanity.json`** (ผลด่านตรวจข้อมูลจากขั้น 2.7) และสั่งเขียนผลลง `<DIR>/analysis.json` — ถ้าขั้น 2.6 เจอ hint ที่เกี่ยวข้อง ให้แนบสรุป + slug + `direction`/`magnitude` ไปใน prompt ด้วย พร้อมย้ำว่าต้อง **factor เข้ากับ risk_level/verdict จริงตามทิศทางของ hint** (ลบ → ระวัง, บวก → โอกาส) ไม่ใช่แค่แปะหมายเหตุท้ายรายงานหรือตีความเป็นความเสี่ยงเสมอไป (ดู spec ของ agent) — รอจนเสร็จ ตรวจไฟล์

4. **Theorie team**: spawn agent `stock-theorist` ด้วย prompt ที่บอก path ทั้ง `<DIR>/research.json` และ `<DIR>/analysis.json` สั่งเขียนผลลง `<DIR>/theories.json` — ถ้าขั้น 2.6 เจอ hint ที่เกี่ยวข้อง ให้แนบสรุป + slug + `direction`/`magnitude` ไปใน prompt ด้วยเช่นกัน พร้อมย้ำว่าต้อง **factor เข้ากับ entry_plan จริงตามทิศทางของ hint** (ลบ → risks/bear scenario/ลด allocation ไม้ลึก, บวก → catalysts/bull scenario/พิจารณาเพิ่ม allocation ไม้ตื้น) ไม่ใช่แค่พูดถึงเฉยๆ (ดู spec ของ agent) — รอจนเสร็จ ตรวจไฟล์ว่ามีทั้ง `theories`, `summary_md` และ `entry_plan` (แผนแบ่งไม้ 1/2/3)

4.5. **ด่านตรวจภาษาก่อนเผยแพร่ (compliance gate)** — รายงานนี้คนทั่วไปอ่าน กติกา "เป็นการศึกษา ไม่ใช่คำแนะนำการลงทุน" ต้องถูกบังคับจริง ไม่ใช่แค่เขียนไว้: spawn agent `stock-compliance` ส่ง path `<DIR>/analysis.json`, `<DIR>/theories.json`, `<DIR>/research.json` สั่งเขียน `<DIR>/compliance.json` แล้วรัน
   ```
   node scripts/check-compliance.mjs <DIR>
   ```
   - exit 0 → ไปขั้น 5 (มี `flag`/`note` ได้) — **แต่ flag ที่เป็นข้อเท็จจริงผิด (วันที่/ตัวเลข/ชื่อไม่ตรงกับ research) หรือข้อสรุปเกินหลักฐานที่เป็นฐานของทฤษฎี ต้องส่งกลับให้ทีมที่เขียนแก้ก่อน ingest เสมอ ห้ามปล่อยผ่านเพื่อประหยัด** (user: "เราจะไม่ปล่อยข้อมูลผิดๆ" — LLY 2026-09-29 ปล่อยวันที่ราคาผิดไป ต้องตามแก้ทีหลัง) · ปล่อยผ่านได้เฉพาะ note เรื่องศัพท์ไม่แปล/สำนวน · ถ้าพบข้อมูลผิดหลัง ingest แล้ว: ทีมที่เขียนแก้ไฟล์ใน DIR → `stock-compliance` ตรวจใหม่ → `node scripts/correct-run.mjs <DIR> --run=<id> --apply` (แก้ข้อความของ run เดิม ไม่สร้าง run ซ้ำ — ห้าม ingest ใหม่)
   - exit 1 → สคริปต์พิมพ์ประโยคที่มีปัญหา (`[fail]` จาก agent / `[hard]` จากคำต้องห้ามที่โค้ดจับได้ / disclaimer ขาด) ส่งประโยคเหล่านั้นพร้อมเหตุผลกลับให้**ทีมที่เขียน** (`analysis.json` → `stock-analyst`, `theories.json` → `stock-theorist`) แก้เฉพาะประโยคที่ถูกชี้ **ห้ามแก้ verdict/คะแนน/เป้าราคา/ช่วงราคาไม้เพราะเรื่องนี้** แล้ว spawn `stock-compliance` ใหม่ + รันสคริปต์อีกครั้ง — ทำซ้ำได้ไม่เกิน 2 รอบ ถ้ายังไม่ผ่าน ให้หยุดและบอก user (ห้าม ingest รายงานที่ไม่ผ่านด่านนี้)
   - ด่านนี้**ไม่แก้ข้อความเอง** — คนเขียนคือ analyst/theorist เท่านั้น

5. **ประกอบ bundle**: รัน `node scripts/assemble-bundle.mjs <DIR>` (รวม 3 ไฟล์เป็น `<DIR>/bundle.json` อัตโนมัติ; ถ้ารอบนี้มาจาก reviewer ยกธง ใส่ `--review=latest` หรือ `--review=<id>` ต่อท้าย) ตรวจว่าขึ้น `✔ assembled` และ `details=yes` — สคริปต์ปฏิเสธ research.json ที่ยัง partial

6. **บันทึกลง DB**: รัน `node scripts/ingest.mjs <DIR>/bundle.json` และตรวจว่าขึ้น `✔ ingested`
   - ถ้าตั้ง env `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN` ไว้ จะเขียนตรงขึ้น production DB — เว็บอัปเดตทันที ข้ามขั้น 6.5 ได้
   - ไม่งั้นเขียนลง `data/stock.db` ในเครื่อง แล้วทำขั้น 6.5

   **6.5 อัปเดตเว็บ production (โหมดไม่มี Turso)**: รัน `npm run deploy` (export snapshot + deploy ขึ้น Vercel) ตรวจว่าจบด้วย URL production

7. **สรุปให้ user สั้นๆ** (user อ่านรายงานเต็มในเว็บเอง — สรุปยาวในแชทเปลือง token): บรรทัดเดียวต่อ ticker = run #, verdict, คะแนน, ลิงก์ `/stock/<TICKER>` + ปัญหาที่ user ต้องรู้ (ด่านตรวจติด/ค้างขั้นไหน) — ไม่ต้องเล่าทฤษฎี/scenario/แผนไม้ ถ้าขั้น 2.5 มี hint ที่ทำสำเร็จ บอกแยกพร้อม `/insights/<slug>` — ปิดท้ายเตือนว่าไม่ใช่คำแนะนำการลงทุน

**เมื่อสั่งวิเคราะห์หลาย ticker พร้อมกัน**: ทำครบทุกขั้น (รวมขั้น 2.5) ต่อ ticker ก่อนไป ticker ถัดไป แล้วสรุปรวมท้ายสุดเป็น "N รายงานหุ้น + X hint" (X นับเฉพาะ hint ที่ไม่ซ้ำกับที่มีอยู่แล้ว) ไม่ต้องรอให้ทำครบทุก ticker ก่อนค่อยเช็ค hint
