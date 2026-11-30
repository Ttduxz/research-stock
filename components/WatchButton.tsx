"use client";

import { useOptimistic, useTransition } from "react";
import { toggleWatch } from "@/app/watchlist/actions";
import Icon from "@/components/Icon";

/**
 * ปุ่มดาวติดตาม — เปลี่ยนสถานะบนจอทันที (useOptimistic) แล้วค่อยบันทึกเบื้องหลัง
 * ถ้าบันทึกไม่สำเร็จ React คืนสถานะเดิมให้เอง (ค่า watching จาก server ไม่เปลี่ยน)
 * ดาวเป็น SVG (components/Icon.tsx) — ตัวอักษร ☆/★ แต่ละเครื่องวาดไม่เท่ากันและบางฟอนต์เป็นอิโมจิสี
 */
export default function WatchButton({
  ticker,
  watching,
  compact = false,
}: {
  ticker: string;
  watching: boolean;
  /** แสดงแค่ดาว ไม่มีข้อความ — ใช้ในการ์ดหน้า /watchlist และหน้าแรก */
  compact?: boolean;
}) {
  const [shown, setShown] = useOptimistic(watching);
  const [pending, startTransition] = useTransition();

  const label = shown ? `เลิกติดตาม ${ticker}` : `ติดตาม ${ticker}`;

  return (
    <button
      type="button"
      className={`watch-btn ${shown ? "on" : ""} ${compact ? "compact" : ""}`}
      aria-pressed={shown}
      aria-label={label}
      title={label}
      data-pending={pending ? "" : undefined}
      onClick={(e) => {
        // ปุ่มนี้อยู่ในแถวที่กดกางได้ (<summary> หน้า /watchlist) — กัน default ไม่ให้กด ★ แล้วแถวกาง/หุบไปด้วย
        e.preventDefault();
        startTransition(async () => {
          setShown(!shown);
          await toggleWatch(ticker, !shown);
        });
      }}
    >
      <span className="watch-star">
        <Icon name="star" size={16} fill={shown ? "currentColor" : "none"} strokeWidth={1.9} />
      </span>
      {!compact && <span>{shown ? "ติดตามแล้ว" : "ติดตาม"}</span>}
    </button>
  );
}
