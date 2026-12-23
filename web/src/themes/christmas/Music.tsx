"use client";

import { useEffect, useRef, useState } from "react";
import { createJingle, type Jingle } from "./jingle";

const KEY = "luminary_music";

/**
 * Music switch, on at every visit. The tune is started as the page opens; where
 * the browser allows sound only after a tap, click or key press, it starts at the
 * visitor's first one, anywhere on the page. On phones that is when the finger
 * lifts (pointerup / touchend): a touch going down does not count, so listening to
 * pointerdown alone left phones silent. Turning it off holds for this visit only.
 * It stops when this unmounts, which happens when a chat or call begins.
 */
export default function Music() {
  // This component only renders in the browser, so sessionStorage is available.
  const [on, setOn] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) !== "off";
    } catch {
      return true;
    }
  });
  const jingle = useRef<Jingle | null>(null);
  const wanted = useRef(on);

  useEffect(() => {
    // iPhones keep Web Audio silent while the ring switch is on silent, unless the page plays as media.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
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
    const starts = ["pointerdown", "pointerup", "touchend", "click", "keydown"];
    for (const type of starts) window.addEventListener(type, first, true);
    document.addEventListener("visibilitychange", onVisibility);
    play();
    return () => {
      for (const type of starts) window.removeEventListener(type, first, true);
      document.removeEventListener("visibilitychange", onVisibility);
      jingle.current?.dispose();
      jingle.current = null;
      if (session) session.type = "auto"; // the call needs the microphone
    };
  }, []);

  const toggle = () => {
    // On, but still waiting for a first tap: this tap starts it rather than turning it off.
    if (on && !jingle.current?.isPlaying()) {
      wanted.current = true;
      jingle.current ??= createJingle();
      jingle.current.play();
      return;
    }
    const next = !on;
    wanted.current = next;
    setOn(next);
    try {
      sessionStorage.setItem(KEY, next ? "on" : "off");
    } catch {}
    if (next) {
      jingle.current ??= createJingle();
      jingle.current.play();
    } else {
      jingle.current?.pause();
    }
  };

  return (
    <button type="button" className="sound" aria-pressed={on} aria-label="Music" onClick={toggle} data-no-music>
      <span className="sound-bars" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span>{on ? "Music on" : "Music off"}</span>
    </button>
  );
}
