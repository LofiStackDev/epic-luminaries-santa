"use client";

import { useEffect, useRef, type RefObject } from "react";

export const stillMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Calls back when the element enters or leaves the screen (or nearly does). */
export function watchScreen(el: Element, onChange: (on: boolean) => void, margin = "80px 0px"): () => void {
  const io = new IntersectionObserver(([e]) => onChange(e.isIntersecting), { rootMargin: margin });
  io.observe(el);
  return () => io.disconnect();
}

/** Runs `turn` every `ms` while the element is on screen and nobody holds it. */
export function useTurns(el: RefObject<Element | null>, ms: number, turn: () => void) {
  const latest = useRef(turn);
  const holdUntil = useRef(0);
  useEffect(() => {
    latest.current = turn;
  });
  useEffect(() => {
    let on = false;
    let next = 0;
    const stop = watchScreen(el.current!, (v) => {
      on = v;
      next = performance.now() + ms;
    });
    const t = setInterval(() => {
      const now = performance.now();
      if (!on || document.hidden || now < Math.max(next, holdUntil.current)) return;
      next = now + ms;
      latest.current();
    }, 250);
    return () => {
      stop();
      clearInterval(t);
    };
  }, [el, ms]);
  /** Wait this long before the next turn; Infinity holds it, 0 lets go. */
  return (wait: number) => {
    holdUntil.current = performance.now() + wait;
  };
}
