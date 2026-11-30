/**
 * ทดสอบ preview access (scripts/preview-access-lib.mjs) — logic ล้วน ไม่แตะ DB/เน็ต/model
 * Usage: node scripts/test-preview-access.mjs · exit 1 ถ้ามีเคสไม่ตรง
 */
import { resolvePreviewAccess, tokensEqual, previewConfigured, stripPreviewFromSearch } from "./preview-access-lib.mjs";

let bad = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : ` ${extra}`}`);
  if (!cond) bad++;
};

const TOKEN = "s3cret-preview-token-0123456789"; // ยาว >16 (ค่าสมมติเฉพาะเทสต์ ไม่ใช่ token จริง)

// tokensEqual
ok("tokensEqual ตรง", tokensEqual(TOKEN, TOKEN));
ok("tokensEqual ต่าง", !tokensEqual(TOKEN, TOKEN + "x"));
ok("tokensEqual ยาวต่าง", !tokensEqual("abc", "abcd"));
ok("tokensEqual ว่าง", !tokensEqual("", ""));
ok("tokensEqual ไม่ใช่ string", !tokensEqual(TOKEN, null) && !tokensEqual(undefined, TOKEN));

// previewConfigured
ok("ไม่ตั้ง token = ปิด", !previewConfigured(null) && !previewConfigured(undefined) && !previewConfigured(""));
ok("token สั้นเกิน = ปิด", !previewConfigured("short"));
ok("token ยาวพอ = เปิด", previewConfigured(TOKEN));

// ไม่ได้ตั้ง env → ไม่ allow แม้ query ถูก (เพราะไม่มี expected)
ok(
  "ไม่ตั้ง env → บล็อกทุกกรณี",
  !resolvePreviewAccess({ pathname: "/", queryToken: "anything", expectedToken: null }).allow,
);

// query ถูก → allow ผ่านตรง (ไม่ redirect) + ตั้ง cookie ไว้ให้หน้าถัดไป
{
  const r = resolvePreviewAccess({ pathname: "/", queryToken: TOKEN, expectedToken: TOKEN });
  ok("query ถูก → allow ผ่านตรง ไม่ strip", r.allow && r.setCookie && !r.stripQuery && r.reason === "query");
}

// query ผิด, ไม่มี cookie → บล็อก
ok(
  "query ผิด → บล็อก",
  !resolvePreviewAccess({ pathname: "/", queryToken: TOKEN + "x", expectedToken: TOKEN }).allow,
);

// cookie ถูก → allow (ไม่ตั้งซ้ำ ไม่ตัด query)
{
  const r = resolvePreviewAccess({ pathname: "/stock/NVDA", cookieToken: TOKEN, expectedToken: TOKEN });
  ok("cookie ถูก → allow", r.allow && !r.setCookie && !r.stripQuery && r.reason === "cookie");
}

// cookie ผิด → บล็อก
ok(
  "cookie ผิด → บล็อก",
  !resolvePreviewAccess({ pathname: "/", cookieToken: "wrong-but-long-enough-xxxxx", expectedToken: TOKEN }).allow,
);

// /admin กันเด็ดขาด แม้ token ถูก (กันอีเมลผู้ใช้หลุด)
ok(
  "/admin + token ถูก → บล็อก",
  !resolvePreviewAccess({ pathname: "/admin", queryToken: TOKEN, expectedToken: TOKEN }).allow,
);
ok(
  "/admin/logs + cookie ถูก → บล็อก",
  !resolvePreviewAccess({ pathname: "/admin/logs", cookieToken: TOKEN, expectedToken: TOKEN }).allow,
);
ok(
  "/administrator (ไม่ใช่ /admin จริง) → ไม่ถูกบล็อกผิด",
  resolvePreviewAccess({ pathname: "/administrator", cookieToken: TOKEN, expectedToken: TOKEN }).allow,
);

// stripPreviewFromSearch — ต้องไม่หลง token ไว้ใน callbackUrl
ok("strip: ว่าง → ว่าง", stripPreviewFromSearch("") === "" && stripPreviewFromSearch(null) === "");
ok("strip: มีแค่ _preview → ว่าง", stripPreviewFromSearch("?_preview=" + TOKEN) === "");
ok("strip: _preview ไม่นำหน้า ? → ว่าง", stripPreviewFromSearch("_preview=" + TOKEN) === "");
{
  const out = stripPreviewFromSearch("?_preview=" + TOKEN + "&ticker=NVDA");
  ok("strip: เก็บ param อื่น ตัด _preview", out === "?ticker=NVDA", `got=${out}`);
}
ok("strip: ไม่มี _preview → คงเดิม", stripPreviewFromSearch("?ticker=NVDA") === "?ticker=NVDA");
ok(
  "strip: ไม่มี token หลงเหลือ",
  !stripPreviewFromSearch("?a=1&_preview=" + TOKEN + "&b=2").includes(TOKEN),
);

// สุ่ม token ผิดหลายตัว ต้องบล็อกทั้งหมด
let leaked = 0;
for (let i = 0; i < 500; i++) {
  const guess = Array.from({ length: TOKEN.length }, () =>
    "abcdefghijklmnopqrstuvwxyz0123456789-".charAt(Math.floor(Math.random() * 37)),
  ).join("");
  if (guess !== TOKEN && resolvePreviewAccess({ pathname: "/", queryToken: guess, expectedToken: TOKEN }).allow) leaked++;
}
ok("สุ่ม token ผิด 500 ครั้ง ไม่มีหลุด", leaked === 0, `leaked=${leaked}`);

console.log(bad === 0 ? "\nALL PASS" : `\n${bad} FAIL`);
process.exit(bad === 0 ? 0 : 1);
