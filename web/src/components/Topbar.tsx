import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export default function Topbar({ tag, children }: { tag?: string; children?: ReactNode }) {
  return (
    <header className="topbar">
      <Link className="brand" href="/">
        <Image className="brand-mark" src="/brand/logo.png" alt="" width={36} height={36} />
        <span>Epic Luminaries</span>
      </Link>
      {tag && <span className="topbar-tag">{tag}</span>}
      <div className="topbar-right">{children}</div>
    </header>
  );
}
