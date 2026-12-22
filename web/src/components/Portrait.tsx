"use client";

import { useEffect, useRef } from "react";
import { initials, type Appearance } from "@/lib/appearance";

const FADE_S = 0.45; // two copies of a clip dissolve into each other at the loop

/** One muted clip that loops with no visible jump. It pauses when not running. */
function Clip({ src, poster, running, shown }: { src: string; poster?: string; running: boolean; shown: boolean }) {
  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const front = useRef(0);

  useEffect(() => {
    const videos = [a.current!, b.current!];
    if (!running || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const play = (v: HTMLVideoElement) => {
      v.play().catch(() => {}); // blocked autoplay: the poster stays
    };
    let raf = 0;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const step = () => {
      const cur = videos[front.current];
      if (!swap && cur.duration && cur.currentTime >= cur.duration - FADE_S - 0.05) {
        const next = videos[1 - front.current];
        next.currentTime = 0;
        play(next);
        next.style.opacity = "1";
        cur.style.opacity = "0";
        front.current = 1 - front.current;
        swap = setTimeout(() => {
          cur.pause();
          swap = undefined;
        }, FADE_S * 1000 + 60);
      }
      raf = requestAnimationFrame(step);
    };
    play(videos[front.current]);
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(swap);
      videos.forEach((v) => v.pause());
    };
  }, [running, src]);

  const common = { src, muted: true, playsInline: true, preload: "auto", tabIndex: -1 } as const;
  return (
    <div className="clip-box" style={{ opacity: shown ? 1 : 0 }}>
      <video ref={a} {...common} poster={poster} />
      <video ref={b} {...common} style={{ opacity: 0 }} />
    </div>
  );
}

type Props = {
  name: string;
  media: Appearance["media"];
  /** still: the poster. wave: the hello clip. live: listening and talking clips. */
  mode: "still" | "wave" | "live";
  talking?: boolean;
  className?: string;
};

export default function Portrait({ name, media, mode, talking = false, className = "" }: Props) {
  const base = mode === "wave" ? media?.wave : mode === "live" ? media?.idle : undefined;
  return (
    <div className={`portrait ${className}`} aria-hidden="true">
      {!media?.poster && <span className="monogram">{initials(name)}</span>}
      {/* eslint-disable-next-line @next/next/no-img-element -- media may be any URL a persona sets */}
      {media?.poster && <img src={media.poster} alt="" />}
      {base && <Clip key={base} src={base} poster={media?.poster} running shown />}
      {mode === "live" && media?.talk && <Clip src={media.talk} running={talking} shown={talking} />}
    </div>
  );
}
