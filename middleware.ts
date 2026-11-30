import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/admin";
import { resolvePreviewAccess, stripPreviewFromSearch, PREVIEW_COOKIE, PREVIEW_QUERY } from "@/scripts/preview-access-lib.mjs";

/**
 * บังคับ login ทั้งเว็บ + กัน /admin ให้เฉพาะ ADMIN_EMAILS
 * runtime nodejs (Next 15.5+) — auth.ts import libsql ผ่าน events
 *
 * Preview access: ถ้าตั้ง env PREVIEW_ACCESS_TOKEN ไว้ ผู้ตรวจเว็บ (เช่น ChatGPT) เข้าดูได้ด้วย token
 * แทน login Google — เปิด URL ด้วย ?_preview=<token> (ผ่านหน้านั้นเลย + ตั้ง cookie ให้เปิดหน้าอื่นต่อได้)
 * ไม่ได้ตั้ง env = ปิดสนิท · /admin และข้อมูลผูกอีเมล เข้าด้วย preview ไม่ได้ (ดู scripts/preview-access-lib.mjs)
 */
export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  const email = req.auth?.user?.email ?? null;

  if (pathname === "/login") {
    return email ? NextResponse.redirect(new URL("/", req.nextUrl)) : NextResponse.next();
  }

  if (!email) {
    const expectedToken = process.env.PREVIEW_ACCESS_TOKEN ?? null;
    const preview = resolvePreviewAccess({
      pathname,
      cookieToken: req.cookies.get(PREVIEW_COOKIE)?.value ?? null,
      queryToken: req.nextUrl.searchParams.get(PREVIEW_QUERY),
      expectedToken,
    });
    if (preview.allow) {
      const res = NextResponse.next();
      if (preview.setCookie && expectedToken) {
        // ตั้ง cookie ไว้ให้เปิดหน้าอื่นต่อได้โดยไม่ต้องใส่ token ซ้ำ — แต่ไม่ redirect
        // ผ่านหน้านั้นเลย เพื่อให้ client ที่ไม่เก็บ cookie/ไม่ตาม redirect เข้าได้ด้วยการใส่ ?_preview ทุก URL
        res.cookies.set(PREVIEW_COOKIE, expectedToken, {
          httpOnly: true,
          sameSite: "lax",
          secure: true,
          path: "/",
          maxAge: 60 * 60 * 24, // 1 วัน
        });
      }
      return res;
    }

    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const url = new URL("/login", req.nextUrl);
    // ตัด _preview ออกจาก callbackUrl กันไม่ให้ token สะท้อนลง URL/log ตอนถูกบล็อก
    url.searchParams.set("callbackUrl", pathname + stripPreviewFromSearch(search));
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/admin") && !isAdmin(email)) {
    return new NextResponse("Not found", { status: 404 });
  }

  // การเปิดหน้าไม่ได้ log ที่นี่ — production prefetch ลิงก์ในจอผ่าน middleware ด้วยและแยกไม่ออก
  // (header prefetch ถูกตัดก่อนถึง middleware) → log จากฝั่ง browser แทน ดู components/PageViewLogger.tsx
  return NextResponse.next();
});

export const config = {
  runtime: "nodejs",
  // ไม่ผ่าน middleware: ไฟล์ static, route ของ Auth.js เอง, health check,
  // MCP + OAuth ของ agent (ยืนยันตัวด้วย bearer token ใน route เอง — ถูก redirect ไป /login แล้ว client จะพัง)
  // ภาพพรีวิวตอนแชร์ลิงก์ (/opengraph-image — crawler ของ LINE/Facebook ไม่มี session) ยกเว้นเฉพาะ path นี้ตรงตัว
  // หน้ายินยอม /oauth/authorize ยังผ่าน middleware ตั้งใจ — ต้อง login Google ก่อน
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/auth|api/health|api/mcp|api/oauth|\\.well-known|opengraph-image$|.*\\.(?:png|jpg|jpeg|svg|ico|webp|txt|xml)$).*)"],
};
