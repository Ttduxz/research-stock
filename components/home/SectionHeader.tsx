import Link from "next/link";
import type { ReactNode } from "react";
import Icon from "@/components/Icon";

/**
 * หัว section มาตรฐานของหน้าแรก: ป้ายเล็ก (eyebrow) + หัวข้อ + คำอธิบายสั้น + ลิงก์ "ดูทั้งหมด" (ถ้ามี)
 * ลำดับชั้นตัวอักษร: eyebrow 12px ตัวหนา → หัวข้อ 22–26px → คำอธิบาย 15px สีรอง
 */
export default function SectionHeader({
  id,
  eyebrow,
  title,
  desc,
  action,
}: {
  id: string;
  eyebrow?: string;
  title: ReactNode;
  desc?: ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div className="hp-head">
      <div className="hp-head-text">
        {eyebrow && <p className="hp-eyebrow">{eyebrow}</p>}
        <h2 id={id} className="hp-h2">
          {title}
        </h2>
        {desc && <p className="hp-head-desc">{desc}</p>}
      </div>
      {action && (
        <Link href={action.href} className="hp-more">
          {action.label}
          <Icon name="arrow-right" size={16} />
        </Link>
      )}
    </div>
  );
}
