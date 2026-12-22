"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { SITE_URL } from "@/lib/site";
import { portrait, RING } from "./faces";

/** The last call to action, circled by luminaries. */
export default function FinalRing() {
  const section = useRef<HTMLElement>(null);
  const copy = useRef<HTMLDivElement>(null);

  // The ring is sized from the words it circles, so no face ever touches them.
  // Where it can't fit (phones), the faces drift by in a row above the words.
  useEffect(() => {
    const box = section.current!;
    const words = copy.current!;
    const fit = () => {
      const face = Math.round(Math.min(64, Math.max(44, window.innerWidth * 0.045)));
      box.classList.remove("ring-row"); // measure the words without the row
      const cx = words.offsetWidth / 2;
      const cy = words.offsetHeight / 2;
      let far = 0;
      for (const p of words.querySelectorAll<HTMLElement>(":scope > :not(.final-row)")) {
        const [l, t] = [p.offsetLeft, p.offsetTop];
        for (const x of [l, l + p.offsetWidth]) for (const y of [t, t + p.offsetHeight]) far = Math.max(far, Math.hypot(x - cx, y - cy));
      }
      const r = Math.ceil(far + face * Math.SQRT1_2 + Math.max(28, face * 0.45));
      box.classList.toggle("ring-row", 2 * r + face + 24 > box.clientWidth);
      box.style.setProperty("--ring-r", `${r}px`);
      box.style.setProperty("--ring-av", `${face}px`);
    };
    let raf = 0;
    const later = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    };
    const ro = new ResizeObserver(later);
    ro.observe(box);
    void document.fonts.ready.then(later);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <section className="w-final" aria-labelledby="final-title" ref={section}>
      <div className="final-ring" aria-hidden="true">
        <div className="ring-spin">
          {RING.map((id, i) => (
            <span key={id} style={{ "--a": `${(i / RING.length) * 360}deg` } as CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element -- already sized by the image host */}
              <img src={portrait(id, 120)} alt="" width={60} height={60} loading="lazy" decoding="async" />
            </span>
          ))}
        </div>
      </div>
      <div className="final-copy" ref={copy}>
        <div className="final-row" aria-hidden="true">
          <div className="final-row-track">
            {[...RING, ...RING].map((id, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- already sized by the image host
              <img key={i} src={portrait(id, 96)} alt="" width={48} height={48} loading="lazy" decoding="async" />
            ))}
          </div>
        </div>
        <p className="eyebrow">45 luminaries · 2,500 years</p>
        <h2 id="final-title" className="split">
          Who will you <em>call first?</em>
        </h2>
        <div className="final-actions">
          <a className="btn btn-primary" href="#wish-card">
            Add me to the wishlist
          </a>
          <a className="btn btn-quiet" href={SITE_URL}>
            Visit Epic Luminaries
          </a>
        </div>
      </div>
    </section>
  );
}
