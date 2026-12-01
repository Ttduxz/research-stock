import type { Metadata } from "next";
import QRCode from "qrcode";
import { buildPromptPayPayload, maskPromptPayId, normalizePromptPayId } from "@/lib/promptpay";
import "../home.css";
import "../utility.css";
import "./donate.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สนับสนุนค่าระบบ | Tee Stock Research",
  description: "สนับสนุนค่าระบบ AI ที่ผลิตและทบทวนรายงานผ่าน PromptPay",
};

/**
 * หน้าสนับสนุน — QR PromptPay แบบไม่ระบุยอด (สร้างจาก env PROMPTPAY_ID ฝั่ง server)
 * การ์ด QR ใช้คลาส donate-* / thaiqr-* ของ globals.css (พื้นขาวเสมอ แอปธนาคารสแกนติดง่าย) · เลย์เอาต์หน้าเป็น dn2-
 */
export default async function DonatePage() {
  const promptPayId = process.env.PROMPTPAY_ID ?? "";
  const recipientName = process.env.PROMPTPAY_NAME;
  const valid = !!normalizePromptPayId(promptPayId);

  // QR แบบไม่ระบุจำนวนเงิน — ผู้สนับสนุนใส่ยอดเองในแอปธนาคาร
  const qrSvg = valid
    ? await QRCode.toString(buildPromptPayPayload(promptPayId), {
        type: "svg",
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#0b1a33", light: "#ffffff" },
      })
    : null;

  return (
    <article className="hp ut dn2">
      <header className="ut-hero">
        <p className="hp-eyebrow">สนับสนุนค่าระบบ</p>
        <h1 className="ut-title">สนับสนุนการทำงาน</h1>
        <p className="ut-lede">
          รายงานทุกฉบับผลิตและทบทวนทุกสัปดาห์ด้วยระบบ AI ซึ่งมีค่าใช้จ่ายจริง ถ้ารายงานมีประโยชน์กับคุณ ร่วมสนับสนุนได้ตามสะดวกผ่าน PromptPay
        </p>
      </header>

      <div className="ut-sec dn2-grid">
        <section id="dn-qr" className="donate-card dn2-card" data-keep-light="qr" aria-label="QR PromptPay">
          <div className="thaiqr-strip">
            <span className="thaiqr-title">THAI QR PAYMENT</span>
            <span className="thaiqr-pp">PromptPay</span>
          </div>

          {qrSvg ? (
            <div className="donate-qr" role="img" aria-label="QR PromptPay ไม่ระบุจำนวนเงิน" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          ) : (
            <div className="donate-qr donate-qr-missing">ยังไม่ได้ตั้งค่า PROMPTPAY_ID</div>
          )}

          <div className="donate-amount">
            <span className="donate-amount-free">ระบุจำนวนเงินในแอปธนาคาร</span>
          </div>

          {valid && (
            <p className="donate-recipient">
              {recipientName ? `${recipientName} · ` : ""}PromptPay {maskPromptPayId(promptPayId)}
            </p>
          )}
        </section>

        <section id="dn-how" className="dn2-side" aria-labelledby="dn-how-t">
          <p className="hp-eyebrow">3 ขั้น</p>
          <h2 id="dn-how-t" className="hp-h2 dn2-h2">
            วิธีโอน
          </h2>
          <ol className="ut-steps">
            <li>
              <span className="ut-step-n" aria-hidden="true">
                1
              </span>
              <p className="ut-step-body">เปิดแอปธนาคารหรือ e-Wallet แล้วเลือก “สแกน QR”</p>
            </li>
            <li>
              <span className="ut-step-n" aria-hidden="true">
                2
              </span>
              <p className="ut-step-body">
                สแกน QR นี้ <span className="ut-step-d dn2-hint">บนมือถือ: บันทึกภาพหน้าจอ แล้วเลือกจากคลังรูปในแอปธนาคาร</span>
              </p>
            </li>
            <li>
              <span className="ut-step-n" aria-hidden="true">
                3
              </span>
              <p className="ut-step-body">ใส่จำนวนเงิน ตรวจชื่อผู้รับให้ตรง แล้วกดยืนยัน</p>
            </li>
          </ol>

          <p className="dn2-note">
            การสนับสนุนไม่มีผลต่อเนื้อหาการวิเคราะห์ใดๆ · รายงานทั้งหมดเป็นเพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน
          </p>
        </section>
      </div>
    </article>
  );
}
