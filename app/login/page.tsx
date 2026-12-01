import { signIn } from "@/auth";
import type { TrackRecordSlimRow } from "@/lib/db";
import { listTrackRecordSlim, listStocksWithLatest, listHints } from "@/lib/cached";
import { tally, isThesisClaim } from "@/lib/track-record";
import { fmtDate } from "@/lib/stock-price";
import ResearchPerformance from "@/components/home/ResearchPerformance";
import Methodology from "@/components/home/Methodology";
import "../home.css";
import "./login.css";

export const dynamic = "force-dynamic";

/** ค่ามากสุดของวันที่ 'YYYY-MM-DD' (null = ไม่มี) */
const maxDate = (ds: (string | null | undefined)[]) =>
  ds.reduce<string | null>((m, d) => (d && (!m || d > m) ? d : m), null);

/**
 * /login — หน้าแรกของคนที่ยังไม่ login (รีดีไซน์ 2026-12-01 · inbox 2026-11-30-redesign-all-pages ขั้น C)
 * ภาษาภาพเดียวกับหน้าแรก: hero แถบขาว (หัวเรื่องเดียวกับหน้าแรก + ปุ่ม Google) → ผลตรวจสมมติฐาน (components/home/ResearchPerformance
 * ชุดเดียวกับหน้าแรก เห็นตัวหาร) → วิธีทำงาน 5 ขั้น · ไม่มีลิงก์ไปหน้าที่ต้อง login (จะเด้งกลับมาหน้านี้)
 *
 * ตัวเลขทุกตัวมาจาก DB (query/สูตรเดียวกับหน้าแรก) เป็นยอดรวมเท่านั้น — ไม่มีอีเมล ชื่อหุ้น หรือข้อความรายงาน เนื้อหายังต้อง login
 * query ไหนพัง = ซ่อนส่วนนั้น หน้า login ต้องขึ้นได้เสมอแม้ DB ล่ม
 * การ login/logout: signIn("google") ของ Auth.js เหมือนเดิม · callbackUrl รับเฉพาะ path ภายในเว็บ (กัน open redirect)
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const { callbackUrl, error } = await searchParams;
  // รับเฉพาะ path ภายในเว็บ กัน open redirect
  const redirectTo = callbackUrl?.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/";

  const [trackRows, stocks, hints] = await Promise.all([
    listTrackRecordSlim().catch(() => [] as TrackRecordSlimRow[]),
    listStocksWithLatest().catch(() => []),
    listHints().catch(() => []),
  ]);
  const thesisRows = trackRows.filter(isThesisClaim);
  const thesis = tally(thesisRows);
  const riskTotal = trackRows.length - thesisRows.length;
  const checkedAsOf = maxDate(thesisRows.map((r) => r.review_date));
  const lastReport = maxDate(stocks.map((s) => s.latest_run_date));
  const lastReview = maxDate(stocks.map((s) => s.latest_review_date));

  /** สิ่งที่สมาชิกเปิดดูได้ — ทุกข้อคือหน้าที่มีอยู่จริง · ตัวเลขจาก DB (ซ่อนตัวเลขถ้า query พัง) */
  const access: { t: string; d: string }[] = [
    { t: stocks.length > 0 ? `รายงานวิเคราะห์ ${stocks.length.toLocaleString("en-US")} บริษัท` : "รายงานวิเคราะห์รายบริษัท", d: "ธุรกิจ ความเสี่ยง สมมติฐาน และแหล่งข้อมูลที่ตรวจต้นทางได้" },
    { t: hints.length > 0 ? `Industry Insights ${hints.length.toLocaleString("en-US")} เรื่อง` : "Industry Insights", d: "ประเด็นที่กระทบบริษัทมากกว่าหนึ่งแห่ง" },
    { t: "ผลงานย้อนหลังรายข้อ", d: "สมมติฐานทุกข้อ ผลตัดสิน และหลักฐานของแต่ละรอบทบทวน" },
    { t: "รายการติดตามของคุณ", d: "เก็บบริษัทที่สนใจไว้ดูรอบทบทวนใหม่" },
  ];

  return (
    <div className="hp lg">
      <section className="hp-hero lg-hero" aria-labelledby="lg-title">
        <div className="hp-hero-main">
          <p className="hp-kicker">Understand first. Decide with evidence.</p>
          <h1 id="lg-title" className="hp-hero-title">
            เราตั้งข้อสมมุติเรื่องหุ้น <span className="hp-hero-em">แล้วกลับมาตัดสินทุกสัปดาห์</span>
          </h1>
          <p className="hp-hero-lede">
            วิเคราะห์บริษัทด้วยข้อมูลและหลักฐาน ติดตามว่าสมมติฐานที่ตั้งไว้ยังถูกต้องหรือไม่ เพื่อช่วยให้คุณเข้าใจการลงทุนมากขึ้น
          </p>
          <div className="lg-cta">
            {error && (
              <p className="lg-error" role="alert">
                เข้าสู่ระบบไม่สำเร็จ ({error}) ลองกดใหม่อีกครั้ง
              </p>
            )}
            <form
              action={async () => {
                "use server";
                await signIn("google", { redirectTo });
              }}
            >
              <button type="submit" className="ui-btn ui-btn-primary lg-btn">
                <svg className="lg-g" data-keep-light="logo" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 2.9-2.2 5.4-4.7 7.1l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.5z" />
                  <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
                  <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
                </svg>
                เข้าสู่ระบบด้วย Google
              </button>
            </form>
            <p className="lg-cta-note">สำหรับสมาชิก ไม่มีค่าใช้จ่าย · เนื้อหาเพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน</p>
          </div>
        </div>

        <div className="hp-path lg-access">
          <p className="hp-path-h">หลังเข้าสู่ระบบ เปิดดูได้</p>
          <ol>
            {access.map((a, i) => (
              <li key={a.d}>
                <div className="lg-access-row">
                  <span className="hp-path-n" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="hp-path-text">
                    <span className="hp-path-t">{a.t}</span>
                    <span className="hp-path-d">{a.d}</span>
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>

        {(stocks.length > 0 || lastReport || lastReview) && (
          <dl className="hp-hero-meta">
            {stocks.length > 0 && (
              <div>
                <dt>บริษัทที่ติดตาม</dt>
                <dd>{stocks.length.toLocaleString("en-US")}</dd>
              </div>
            )}
            {lastReport && (
              <div>
                <dt>รายงานฉบับล่าสุด</dt>
                <dd>{fmtDate(lastReport)}</dd>
              </div>
            )}
            {lastReview && (
              <div>
                <dt>รอบทบทวนล่าสุด</dt>
                <dd>{fmtDate(lastReview)}</dd>
              </div>
            )}
            <div>
              <dt>ทบทวนสมมติฐาน</dt>
              <dd>ทุกสัปดาห์</dd>
            </div>
          </dl>
        )}
      </section>

      {trackRows.length > 0 && (
        <ResearchPerformance thesis={thesis} riskTotal={riskTotal} asOf={checkedAsOf ? fmtDate(checkedAsOf) : null} link={false} />
      )}
      <Methodology cta={false} />
    </div>
  );
}
