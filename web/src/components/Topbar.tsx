import Image from "next/image";
import type { ReactNode } from "react";

export default function Topbar({ tag, children }: { tag?: string; children?: ReactNode }) {
  return (
    <header className="topbar">
      <div className="brand">
        <Image className="brand-mark" src="/brand/logo.png" alt="" width={36} height={36} />
        <span>Epic Luminaries</span>
      </div>
      {tag && <span className="topbar-tag">{tag}</span>}
      <div className="topbar-right">{children}</div>
    </header>
  );
}
