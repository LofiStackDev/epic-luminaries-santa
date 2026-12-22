"use client";

import { useEffect, useRef, useState } from "react";
import { createJingle, type Jingle } from "./jingle";

const KEY = "luminary_music";

/**
 * Music switch. The tune starts at the visitor's first tap or key press and
 * stops when this unmounts, which happens when a chat or call begins.
 */
export default function Music() {
  // This component only renders in the browser, so localStorage is available.
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== "off";
    } catch {
      return true;
    }
  });
  const jingle = useRef<Jingle | null>(null);
  const wanted = useRef(on);

  useEffect(() => {
    const play = () => {
      if (!wanted.current || document.hidden) return;
      jingle.current ??= createJingle();
      jingle.current.play();
    };
    const first = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-no-music]")) return;
      play();
    };
    const onVisibility = () => {
      if (document.hidden) jingle.current?.pause(100);
      else if (jingle.current) play();
    };
    window.addEventListener("pointerdown", first, true);
    window.addEventListener("keydown", first, true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pointerdown", first, true);
      window.removeEventListener("keydown", first, true);
      document.removeEventListener("visibilitychange", onVisibility);
      jingle.current?.dispose();
      jingle.current = null;
    };
  }, []);

  const toggle = () => {
    const next = !on;
    wanted.current = next;
    setOn(next);
    try {
      localStorage.setItem(KEY, next ? "on" : "off");
    } catch {}
    if (next) {
      jingle.current ??= createJingle();
      jingle.current.play();
    } else {
      jingle.current?.pause();
    }
  };

  return (
    <button type="button" className="btn-sound" aria-pressed={on} aria-label="Music" onClick={toggle} data-no-music>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 18V6l10-2v12" />
        <circle cx="6.5" cy="18" r="2.5" />
        <circle cx="16.5" cy="16" r="2.5" />
        {!on && <path d="M3 3l18 18" />}
      </svg>
      <span>{on ? "Music on" : "Music off"}</span>
    </button>
  );
}
