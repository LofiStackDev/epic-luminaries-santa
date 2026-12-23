"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { createJingle, type Jingle } from "./jingle";

const KEY = "luminary_music";
// Events that can carry a tap, click or key press (a finger going down does not, a mouse button does).
const STARTS = ["pointerdown", "pointerup", "touchend", "click", "keydown"];

/**
 * Music switch, on at every visit. Browsers allow sound only after a tap, click or key press, never
 * a scroll, so the tune starts at the visitor's first one, anywhere on the page; where the browser
 * allows sound without one, it starts as the page opens. Its sound is made inside that gesture: a
 * context made earlier can stay silent in Safari while it says it is running.
 *
 * On phones the first swipe starts it too: until the music plays, a clear layer over the walk takes
 * the first touch and scrolls the page itself, so the browser sees the finger lifting as a tap rather
 * than the end of a scroll. A tap on that layer goes on to whatever is under it.
 *
 * A wheel, trackpad or scroll bar can never start sound, so on computers the first scroll while the
 * music is silent makes the switch glow until it plays, asking for the click that will.
 *
 * Turning it off holds for this visit only. It stops when this unmounts, when a chat or call begins.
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
  // Without Web Audio (a few hardened browsers) there is no music, and no switch for it.
  const [canPlay] = useState(() => "AudioContext" in window || "webkitAudioContext" in window);
  const [sounding, setSounding] = useState(false);
  const [host] = useState(() =>
    window.matchMedia("(pointer: coarse)").matches ? document.querySelector(".xmas-film") : null,
  );
  const [touching, setTouching] = useState(false); // the first touch is under way on the layer
  const [caught, setCaught] = useState(false); // and has ended
  const [nudge, setNudge] = useState(false); // scrolled while silent: the switch asks for a click
  const jingle = useRef<Jingle | null>(null);
  const wanted = useRef(on);
  const startedAt = useRef(-Infinity);

  const make = () => {
    const j: Jingle = createJingle((playing) => {
      if (jingle.current === j) setSounding(playing);
    });
    return (jingle.current = j);
  };
  // A fresh tune for this gesture, unless one is playing or this tap already started one.
  const start = (force = false) => {
    if (!wanted.current || document.hidden || jingle.current?.isPlaying()) return;
    if (!force && navigator.userActivation && !navigator.userActivation.isActive) return;
    if (!force && performance.now() - startedAt.current < 1000) return;
    startedAt.current = performance.now();
    jingle.current?.dispose();
    make().play();
  };

  useEffect(() => {
    if (!canPlay) return;
    // iPhones keep Web Audio silent while the ring switch is on silent, unless the page plays as media.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    const first = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-no-music]")) return;
      // A finger landing on the swipe layer waits for its lift: some browsers already count the press
      // as a tap, and starting here would remove the layer before it could carry the swipe.
      if (e.type === "pointerdown" && e.target instanceof Element && e.target.closest(".music-catch")) return;
      start();
    };
    // A scroll can't start sound (wheel, trackpad, scroll bar), so the first one lights up the switch.
    const onScroll = () => {
      if (window.scrollY > 40 && wanted.current && !jingle.current?.isPlaying()) setNudge(true);
    };
    const onVisibility = () => {
      if (document.hidden) jingle.current?.pause(100);
      else if (jingle.current && wanted.current) jingle.current.play();
    };
    for (const type of STARTS) window.addEventListener(type, first, true);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    // Where sound is allowed without a gesture (or the visitor already clicked), this plays now;
    // elsewhere it is dropped, so that the first gesture makes the one that plays.
    let probe: ReturnType<typeof setTimeout> | undefined;
    if (wanted.current) {
      const tried = make();
      tried.play();
      probe = setTimeout(() => {
        if (jingle.current !== tried || tried.isPlaying()) return;
        tried.dispose();
        jingle.current = null;
      }, 500);
    }
    return () => {
      clearTimeout(probe);
      for (const type of STARTS) window.removeEventListener(type, first, true);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      jingle.current?.dispose();
      jingle.current = null;
      if (session) session.type = "auto"; // the call needs the microphone
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start and make use only refs and a state setter
  }, []);

  const toggle = () => {
    // On, but no sound yet: this click starts it rather than turning it off.
    if (on && !jingle.current?.isPlaying()) {
      wanted.current = true;
      start(true);
      return;
    }
    const next = !on;
    wanted.current = next;
    setOn(next);
    try {
      sessionStorage.setItem(KEY, next ? "on" : "off");
    } catch {}
    if (next) start(true);
    else jingle.current?.pause();
  };

  // ---------- the first swipe on a phone (see above) ----------
  const swipe = useRef({ y: 0, t: 0, v: 0, moved: 0 });
  const down = (e: PointerEvent<HTMLDivElement>) => {
    setTouching(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    swipe.current = { y: e.clientY, t: e.timeStamp, v: 0, moved: 0 };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    const dy = s.y - e.clientY;
    window.scrollBy(0, dy);
    s.v = 0.7 * (dy / Math.max(1, e.timeStamp - s.t)) + 0.3 * s.v; // px per ms
    s.moved += Math.abs(dy);
    s.y = e.clientY;
    s.t = e.timeStamp;
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    // the music has started from this lift (the listener above ran first); hand the page back
    setCaught(true);
    const s = swipe.current;
    if (s.moved < 10) {
      e.currentTarget.style.pointerEvents = "none";
      const el = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>("a, button, input, textarea, label");
      if (el?.matches("input, textarea")) el.focus();
      else el?.click();
      return;
    }
    // carry on like a flick, slowing down as the page itself would
    let v = s.v;
    let last = performance.now();
    let stop = false;
    window.addEventListener("touchstart", () => (stop = true), { once: true, passive: true });
    const glide = (now: number) => {
      const dt = now - last;
      last = now;
      window.scrollBy(0, v * dt);
      v *= Math.pow(0.996, dt);
      if (!stop && Math.abs(v) > 0.02) requestAnimationFrame(glide);
    };
    requestAnimationFrame(glide);
  };
  // Kept through the touch that started the music, so that its end still reaches the layer.
  const catching = host && on && !caught && (touching || !sounding);
  if (!canPlay) return null;

  return (
    <>
      <button
        type="button"
        className="sound"
        aria-pressed={on}
        data-sounding={sounding}
        data-nudge={nudge && on && !sounding}
        onClick={toggle}
        data-no-music
      >
        <span className="sound-bars" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span>{!on ? "Music off" : sounding ? "Music on" : "Play music"}</span>
      </button>
      {catching &&
        createPortal(
          <div
            className="music-catch"
            aria-hidden="true"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => setCaught(true)}
          />,
          host,
        )}
    </>
  );
}
