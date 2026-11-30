import Link from "next/link";

/**
 * Hero — headline / supporting text / CTA ตามที่เจ้าของกำหนดใน docs/design-brief.md 6.1 (ห้ามแก้ถ้อยคำเอง)
 * ฝั่งขวา = "ในหน้านี้" สารบัญแบบสิ่งพิมพ์ บอกเส้นทางอ่าน (inbox home-review-r2 ข้อ 3) และพาไปวิธีวิจัยได้ตั้งแต่จอแรก
 * แถบล่าง = ตัวเลขจริงจาก DB (listStocksWithLatest) — ซ่อนช่องที่ไม่มีข้อมูล
 */
const PATH: { href: string; t: string; d: string }[] = [
  { href: "#read", t: "อ่านผลวิจัยอย่างไร", d: "Bullish / Neutral / Bearish และสถานะสมมติฐานแปลว่าอะไร" },
  { href: "#record", t: "ผลตรวจที่ผ่านมา", d: "สมมติฐานที่รู้ผลแล้ว ถูกยืนยันกี่ข้อ" },
  { href: "#stocks", t: "สำรวจบริษัท", d: "ราคา มุมมองของรายงาน และผลตรวจรายบริษัท" },
  { href: "#insights", t: "ประเด็นอุตสาหกรรม", d: "เรื่องที่กระทบบริษัทมากกว่าหนึ่งแห่ง" },
  { href: "/methodology", t: "วิธีวิจัย 5 ขั้น", d: "ข้อมูลมาจากไหน ตรวจอะไรบ้าง ก่อนขึ้นเว็บ" },
];

export default function Hero({
  companies,
  lastReport,
  lastReview,
}: {
  companies: number;
  lastReport: string | null;
  lastReview: string | null;
}) {
  return (
    <section className="hp-hero" aria-labelledby="hp-hero-title">
      <div className="hp-hero-main">
        <p className="hp-kicker">Understand first. Decide with evidence.</p>
        <h1 id="hp-hero-title" className="hp-hero-title">
          เราตั้งข้อสมมุติเรื่องหุ้น <span className="hp-hero-em">แล้วกลับมาตัดสินทุกสัปดาห์</span>
        </h1>
        <p className="hp-hero-lede">
          วิเคราะห์บริษัทด้วยข้อมูลและหลักฐาน ติดตามว่าสมมติฐานที่ตั้งไว้ยังถูกต้องหรือไม่ เพื่อช่วยให้คุณเข้าใจการลงทุนมากขึ้น
        </p>
        <div className="hp-hero-cta">
          <Link href="/stocks" className="ui-btn ui-btn-primary">
            สำรวจหุ้น
          </Link>
          <Link href="/methodology" className="ui-btn ui-btn-ghost">
            ดูวิธีการทำงาน
          </Link>
        </div>
      </div>

      <nav className="hp-path" aria-labelledby="hp-path-title">
        <p id="hp-path-title" className="hp-path-h">
          ในหน้านี้
        </p>
        <ol>
          {PATH.map((p, i) => (
            <li key={p.href}>
              <a href={p.href}>
                <span className="hp-path-n" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="hp-path-text">
                  <span className="hp-path-t">{p.t}</span>
                  <span className="hp-path-d">{p.d}</span>
                </span>
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <dl className="hp-hero-meta">
        {companies > 0 && (
          <div>
            <dt>บริษัทที่ติดตาม</dt>
            <dd>{companies.toLocaleString("en-US")}</dd>
          </div>
        )}
        {lastReport && (
          <div>
            <dt>รายงานฉบับล่าสุด</dt>
            <dd>{lastReport}</dd>
          </div>
        )}
        {lastReview && (
          <div>
            <dt>รอบทบทวนล่าสุด</dt>
            <dd>{lastReview}</dd>
          </div>
        )}
        <div>
          <dt>ทบทวนสมมติฐาน</dt>
          <dd>ทุกสัปดาห์</dd>
        </div>
      </dl>
    </section>
  );
}
