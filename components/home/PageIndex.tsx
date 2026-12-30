/**
 * "ในหน้านี้" + ข้อมูลหน้า (จำนวนบริษัท / วันที่) — เดิมอยู่ใน Hero ย้ายลงมาใต้แผงผลตรวจ
 * เพื่อให้ "X ใน 10" เห็นตั้งแต่จอแรก (inbox 2026-12-30-home-hero-trustflow) · ลิงก์และข้อความเดิมครบ เรียงตามลำดับบนหน้า
 * ตัวเลขจริงจาก DB (listStocksWithLatest) — ซ่อนช่องที่ไม่มีข้อมูล
 */
const PATH: { href: string; t: string; d: string }[] = [
  { href: "#record", t: "ผลตรวจที่ผ่านมา", d: "สมมติฐานที่รู้ผลแล้ว ถูกยืนยันกี่ข้อ" },
  { href: "#read", t: "อ่านผลวิจัยอย่างไร", d: "Bullish / Neutral / Bearish และสถานะสมมติฐานแปลว่าอะไร" },
  { href: "#stocks", t: "สำรวจบริษัท", d: "ราคา มุมมองของรายงาน และผลตรวจรายบริษัท" },
  { href: "#insights", t: "ประเด็นอุตสาหกรรม", d: "เรื่องที่กระทบบริษัทมากกว่าหนึ่งแห่ง" },
  { href: "/methodology", t: "วิธีวิจัย 5 ขั้น", d: "ข้อมูลมาจากไหน ตรวจอะไรบ้าง ก่อนขึ้นเว็บ" },
];

export default function PageIndex({
  companies,
  lastReport,
  lastReview,
}: {
  companies: number;
  lastReport: string | null;
  lastReview: string | null;
}) {
  return (
    <div className="hp-index">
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
    </div>
  );
}
