import Image from "next/image";
import type { ReactNode } from "react";
import { SITE_URL } from "@/lib/site";

/** The bar over the Christmas pages. */
export default function Bar({ tag, link, children }: { tag?: string; link: string; children?: ReactNode }) {
  return (
    <header className="topbar">
      <a className="brand" href={SITE_URL} aria-label="Epic Luminaries home">
        <Image className="brand-mark" src="/brand/logo.png" alt="" width={30} height={30} />
        <span className="brand-name">Epic Luminaries</span>
      </a>
      {tag && <span className="topbar-tag">{tag}</span>}
      <div className="topbar-right">
        {children}
        <a className="toplink" href={SITE_URL}>
          {link}
        </a>
      </div>
    </header>
  );
}
