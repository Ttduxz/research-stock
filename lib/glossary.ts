/**
 * คำอธิบายศัพท์สั้นๆ สำหรับข้อความย่อบนหน้าแรก (inbox 2026-11-30-home-review-r3 ข้อ 1)
 * - เป็นนิยามทั่วไปของศัพท์ ไม่ใช่เนื้อหาวิจัย: ไม่มีตัวเลข/ข้อเท็จจริงเฉพาะบริษัท · ภาษาไทย 1 บรรทัด
 * - คำอธิบายละเอียดตามบริบทของแต่ละเรื่องอยู่ที่หน้า insight (กล่อง "ศัพท์ที่ต้องรู้" จาก glossary_json ของรายงาน)
 * - เพิ่มคำ: ใส่ term + pattern ที่จับได้ทั้งรูปเอกพจน์/พหูพจน์ · ตัวย่อให้ตรงตัวพิมพ์ใหญ่ (กันจับคำอื่นที่สะกดเหมือน)
 */
export interface GlossaryEntry {
  term: string;
  pattern: RegExp;
  meaning: string;
}

// ขอบคำแบบ ASCII — ภาษาไทยติดกับคำอังกฤษได้ จึงไม่ใช้ \b (ซึ่งมองตัวไทยเป็น non-word อยู่แล้ว แต่ไม่รองรับ "/")
const W = (src: string, flags = "") => new RegExp(`(?<![A-Za-z0-9])(?:${src})(?![A-Za-z0-9])`, flags);

export const GLOSSARY: GlossaryEntry[] = [
  { term: "SPV", pattern: W("SPVs?"), meaning: "นิติบุคคลเฉพาะกิจที่ตั้งขึ้นเพื่อถือสินทรัพย์หรือกู้เงินแยกจากงบดุลของบริษัทที่ตั้ง (Special Purpose Vehicle)" },
  { term: "DRAM", pattern: W("DRAM"), meaning: "หน่วยความจำหลักแบบชั่วคราวที่คอมพิวเตอร์ มือถือ และเซิร์ฟเวอร์ใช้ขณะทำงาน" },
  { term: "HBM", pattern: W("HBM\\d?e?"), meaning: "หน่วยความจำ DRAM แบบซ้อนชั้น ส่งข้อมูลได้เร็วมาก ใช้คู่กับชิป AI (High Bandwidth Memory)" },
  { term: "NAND", pattern: W("NAND"), meaning: "หน่วยความจำแบบเก็บข้อมูลถาวร ใช้ใน SSD มือถือ และอุปกรณ์เก็บข้อมูล" },
  { term: "wafer", pattern: W("wafers?", "i"), meaning: "แผ่นซิลิคอนที่เป็นวัตถุดิบตั้งต้นของการผลิตชิป" },
  { term: "GPU", pattern: W("GPUs?"), meaning: "ชิปประมวลผลแบบขนาน ใช้ฝึกและรันโมเดล AI" },
  { term: "hyperscaler", pattern: W("hyperscalers?", "i"), meaning: "ผู้ให้บริการคลาวด์รายใหญ่ที่สร้าง data center ขนาดมหึมา เช่น Amazon, Microsoft, Google" },
  { term: "data center", pattern: W("data cent(?:er|re)s?", "i"), meaning: "อาคารที่รวมเซิร์ฟเวอร์จำนวนมากไว้ประมวลผลและเก็บข้อมูล ใช้ไฟฟ้าสูงมาก" },
  { term: "REIT", pattern: W("REITs?"), meaning: "กองทรัสต์อสังหาริมทรัพย์ที่ซื้อขายในตลาดหุ้น รายได้หลักมาจากค่าเช่า และต้องจ่ายปันผลสูง" },
  { term: "OEM", pattern: W("OEMs?"), meaning: "บริษัทผู้ผลิตสินค้าสำเร็จรูปออกขาย เช่น ผู้ผลิตมือถือและพีซี" },
  { term: "MOU", pattern: W("MOU"), meaning: "บันทึกความเข้าใจ ข้อตกลงเบื้องต้นที่ยังไม่ผูกพันเต็มรูปแบบเหมือนสัญญา" },
  { term: "moratorium", pattern: W("moratori(?:um|a)", "i"), meaning: "การสั่งพักหรือระงับชั่วคราว เช่น หยุดออกใบอนุญาตก่อสร้างไว้ก่อน" },
  { term: "private credit", pattern: W("private credit", "i"), meaning: "สินเชื่อที่กองทุนหรือผู้จัดการสินทรัพย์ปล่อยกู้เองแทนธนาคาร ไม่มีราคาซื้อขายในตลาดทุกวัน" },
  { term: "CDS", pattern: W("CDS"), meaning: "สัญญาประกันความเสี่ยงที่ลูกหนี้จะผิดนัดชำระ ราคายิ่งสูง = ตลาดมองความเสี่ยงยิ่งสูง" },
  { term: "capex", pattern: W("capex", "i"), meaning: "เงินลงทุนในสินทรัพย์ระยะยาว เช่น อาคาร เครื่องจักร และ data center" },
  { term: "PJM", pattern: W("PJM"), meaning: "ผู้ดูแลโครงข่ายและตลาดไฟฟ้าขายส่งที่ใหญ่ที่สุดในสหรัฐฯ ครอบคลุมหลายรัฐฝั่งตะวันออก" },
  { term: "FERC", pattern: W("FERC"), meaning: "หน่วยงานกำกับกิจการพลังงานระดับรัฐบาลกลางของสหรัฐฯ" },
  { term: "Fed", pattern: W("Fed"), meaning: "ธนาคารกลางสหรัฐฯ ผู้กำหนดอัตราดอกเบี้ยนโยบาย" },
  { term: "FOMC", pattern: W("FOMC"), meaning: "คณะกรรมการของ Fed ที่ประชุมกำหนดอัตราดอกเบี้ยนโยบาย" },
  { term: "bp", pattern: W("\\d+(?:\\.\\d+)?bp|bps?"), meaning: "basis point = 0.01% เช่น 25bp = 0.25%" },
  { term: "yield", pattern: W("yields?", "i"), meaning: "อัตราผลตอบแทนต่อปีของพันธบัตร ถ้าซื้อที่ราคาตลาดตอนนี้" },
  { term: "tariff", pattern: W("tariffs?", "i"), meaning: "ภาษีนำเข้าสินค้า" },
  { term: "gridlock", pattern: W("gridlock", "i"), meaning: "ภาวะที่ประธานาธิบดีกับสภามาจากคนละขั้ว ทำให้ออกกฎหมายใหม่ได้ยาก" },
  { term: "valuation", pattern: W("valuations?", "i"), meaning: "การประเมินว่าราคาหุ้นแพงหรือถูกเมื่อเทียบกับกำไร ยอดขาย หรือสินทรัพย์" },
  // ศัพท์ในหน้าวิธีวิจัย (/methodology)
  { term: "momentum", pattern: W("momentum", "i"), meaning: "แรงส่งในช่วงล่าสุด เช่น ทิศทางของราคาหรือผลประกอบการว่ากำลังเร่งขึ้นหรือชะลอลง" },
  // ศัพท์ในหน้าเชื่อมต่อ AI (/connect)
  { term: "MCP", pattern: W("MCP"), meaning: "Model Context Protocol มาตรฐานเปิดที่ให้แอป AI ต่อเข้ากับแหล่งข้อมูลหรือเครื่องมือภายนอกได้" },
  { term: "OAuth", pattern: W("OAuth"), meaning: "มาตรฐานการให้สิทธิ์: login กับเว็บต้นทางแล้วกดอนุญาต แอปอื่นจึงเข้าถึงข้อมูลได้โดยไม่ต้องรู้รหัสผ่าน" },
  { term: "API key", pattern: W("API keys?"), meaning: "รหัสลับส่วนตัวที่โปรแกรมใช้ยืนยันตัวแทนการ login ใครได้ไปก็ใช้สิทธิ์เดียวกับบัญชีของคุณ" },
];

export interface GlossaryHit {
  start: number;
  end: number;
  entry: GlossaryEntry;
}

/** หาคำในข้อความ — แต่ละศัพท์ไฮไลต์ครั้งแรกครั้งเดียว · ช่วงที่ทับกันเลือกอันที่เริ่มก่อน/ยาวกว่า */
export function findGlossaryTerms(text: string): GlossaryHit[] {
  const hits: GlossaryHit[] = [];
  for (const entry of GLOSSARY) {
    const m = entry.pattern.exec(text);
    if (m) hits.push({ start: m.index, end: m.index + m[0].length, entry });
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: GlossaryHit[] = [];
  for (const h of hits) if (!out.length || h.start >= out[out.length - 1].end) out.push(h);
  return out;
}
