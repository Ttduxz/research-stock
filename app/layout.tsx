import type { Metadata } from "next";
import { Anuphan, Inter } from "next/font/google";
import { Suspense } from "react";
import MotionLayer from "@/components/MotionLayer";
import PageViewLogger from "@/components/PageViewLogger";
import GlobalNav from "@/components/nav/GlobalNav";
import SiteFooter from "@/components/nav/SiteFooter";
import { auth, signOut } from "@/auth";
import { isAdmin } from "@/lib/admin";
import "./globals.css";
// token ชุดใหม่ (docs/design-brief.md ข้อ 4) ต้องโหลดหลัง CSS ชุดเก่า — แปลงตัวแปรเก่าเป็นโทนใหม่ด้วย
import "./tokens.css";
import "./nav.css";

// รันก่อน body วาดครั้งแรก เพื่อตัดสินใจว่าจะเปิด motion ไหม — กันภาพ "โผล่มาก่อนแล้วค่อยหายไป reveal"
// ถ้า JS ปิดทั้งหมด จะไม่มีคลาสไหนถูกใส่ → CSS ของ motion ไม่ทำงาน เนื้อหาแสดงครบตามปกติ
const MOTION_BOOT = `try{document.documentElement.classList.add(window.matchMedia('(prefers-reduced-motion: reduce)').matches?'motion-off':'motion-ready')}catch(e){}`;

// ธีมสี (inbox 2026-12-01-dark-mode): ตั้ง <html data-theme> ก่อนวาดครั้งแรก — ไม่มีจอกะพริบสีผิด
// ค่าที่เลือกอยู่ใน localStorage "theme" (components/nav/ThemeSwitch.tsx) · ไม่มีค่า = ตามระบบ (และตามเมื่อระบบเปลี่ยนระหว่างเปิดหน้า)
// JS ปิด → ไม่มี data-theme → app/tokens.css ใช้ @media (prefers-color-scheme) แทน
const THEME_BOOT = `(function(){var d=document.documentElement,m;try{m=window.matchMedia('(prefers-color-scheme: dark)')}catch(e){}function a(){var p=null;try{p=localStorage.getItem('theme')}catch(e){}if(p!=='light'&&p!=='dark')p='system';d.setAttribute('data-theme-pref',p);d.setAttribute('data-theme',p==='system'?(m&&m.matches?'dark':'light'):p)}a();try{m.addEventListener('change',function(){if(d.getAttribute('data-theme-pref')!=='system')return;d.classList.add('theme-switching');a();void getComputedStyle(d).backgroundColor;requestAnimationFrame(function(){requestAnimationFrame(function(){d.classList.remove('theme-switching')})})})}catch(e){}})()`;

// ฟอนต์ (brief ข้อ 4.2): Inter = อังกฤษ/ตัวเลข (tabular) · Anuphan = ไทย — font stack ใน app/tokens.css
// Inter ไม่มีตัวไทย ตัวไทยจึงตกไปใช้ Anuphan เองโดยไม่ต้องแยก span
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter" });
const anuphan = Anuphan({ subsets: ["thai", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-anuphan" });

// ลิงก์ที่แชร์ใน LINE/Facebook — crawler ไม่ได้ login จึงถูก redirect ไป /login เสมอ และเห็นแค่ข้อมูลชุดนี้ + app/opengraph-image.tsx
// (ไม่ใส่ title.template: หน้าต่างๆ ตั้ง title แบบ "X | Tee Stock Research" ไว้เองแล้ว ใส่ template จะได้ชื่อเว็บซ้ำสองรอบ)
const SITE_NAME = "Tee Stock Research";
const SITE_DESC =
  "ทีมวิจัยหุ้นด้วย AI เขียนรายงานวิเคราะห์หุ้นเป็นภาษาไทย แล้วกลับมาตรวจคำทำนายของตัวเองทุกสัปดาห์ด้วยหลักฐานที่มีลิงก์ — เพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน";
// URL เต็มของภาพ og — บน Vercel ใช้โดเมน production (ตัวแปรที่ Vercel ใส่ให้เอง) นอกนั้นเป็น localhost
const SITE_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : `http://localhost:${process.env.PORT ?? 3000}`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_NAME,
  description: SITE_DESC,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "th_TH",
    title: `${SITE_NAME} — วิจัยหุ้นด้วย AI ที่ตรวจตัวเองทุกสัปดาห์`,
    description: SITE_DESC,
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — วิจัยหุ้นด้วย AI ที่ตรวจตัวเองทุกสัปดาห์`,
    description: SITE_DESC,
  },
};

// เมนูตอน login: ใช้ session จริงเท่านั้น — เทสหัวเว็บตอน login สร้าง session cookie จริงเฉพาะตอนเทส (scripts/test-web-lib.mjs)
// ไม่มีโค้ดพิเศษสำหรับเทสใน layout (เดิม NAV_FIXTURE ถอดออก 2026-11-30 · inbox redesign-all-pages ขั้น B)
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const email = session?.user?.email ?? null;
  return (
    // suppressHydrationWarning: สคริปต์ boot ด้านล่างใส่คลาสบน <html> ก่อน React hydrate (motion-ready / sb-collapsed)
    // ซึ่งตั้งใจให้ต่างจาก HTML ฝั่ง server — มีผลเฉพาะ attribute ของ <html> เอง ไม่ปิดคำเตือนของลูกข้างใน
    <html lang="th" className={`${inter.variable} ${anuphan.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      </head>
      <body>
        <MotionLayer />
        {email && (
          <Suspense fallback={null}>
            <PageViewLogger />
          </Suspense>
        )}
        <GlobalNav
          email={email}
          admin={!!email && isAdmin(email)}
          signOutAction={async () => {
            "use server";
            await signOut({ redirectTo: "/login" });
          }}
        />
        <div className="page-shell">
          <main className="container">{children}</main>
          <SiteFooter />
        </div>
      </body>
    </html>
  );
}
