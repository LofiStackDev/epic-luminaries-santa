"use client";

import { useEffect, useRef } from "react";
import type { Phase } from "..";
import { lightsSvg, ornamentsHtml, sceneSvg, SLEIGH_SVG } from "./drawings";
import { startSnow } from "./snow";

/** Redraw an element's SVG whenever its size changes. */
function useDrawing(draw: (w: number, h: number) => string) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const paint = () => {
      el.innerHTML = draw(el.clientWidth || 1, el.clientHeight || 1);
    };
    paint();
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(paint, 120);
    });
    ro.observe(el);
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, [draw]);
  return ref;
}

export default function Backdrop({ phase }: { phase: Phase }) {
  const lights = useDrawing(lightsSvg);
  const scene = useDrawing(sceneSvg);
  const sky = useRef<HTMLCanvasElement>(null);
  useEffect(() => (sky.current ? startSnow(sky.current) : undefined), []);

  return (
    <div aria-hidden="true">
      <canvas ref={sky} className="xm-sky" />
      <div className="xm-cane xm-cane-left" />
      <div className="xm-cane xm-cane-right" />
      <div className="xm-garland" />
      <div ref={lights} className="xm-lights" />
      <div ref={scene} className="xm-scene" />
      {phase === "intro" && (
        <>
          <div className="xm-baubles xm-left" dangerouslySetInnerHTML={{ __html: ornamentsHtml("left") }} />
          <div className="xm-baubles xm-right" dangerouslySetInnerHTML={{ __html: ornamentsHtml("right") }} />
          <div className="xm-sleigh" dangerouslySetInnerHTML={{ __html: SLEIGH_SVG }} />
        </>
      )}
    </div>
  );
}
