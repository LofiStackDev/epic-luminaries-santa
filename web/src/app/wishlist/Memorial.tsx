"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { clock } from "@/app/chat/[slug]/callText";
import { useTurns } from "./onScreen";

const EXAMPLES = [
  { img: "grandpa", alt: "Silhouette of an older man", name: "A corner for someone wise", memories: 32, notes: 4, quote: "Walk slowly. The good things wait for you." },
  { img: "grandma", alt: "Silhouette of an older woman", name: "A corner for someone kind", memories: 24, notes: 6, quote: "Cook slowly, and feed whoever comes to the door." },
  { img: "mum", alt: "Silhouette of a woman", name: "A corner for someone who held you", memories: 57, notes: 11, quote: "Eat first. Then tell me everything." },
  { img: "sam", alt: "Silhouette of a young man", name: "A corner for someone who made you laugh", memories: 18, notes: 3, quote: "Last one to the lake buys the coffee." },
];
const TEXT_FADE = 450; // ms: the words fade out, change and fade back in
const NOTE_SECONDS = 42;
const WAVE = Array.from({ length: 14 }, (_, k) => (0.3 + 0.6 * Math.abs(Math.sin(k * 1.7))).toFixed(2));

/** Four example memorials that take turns in one frame. */
export default function Memorial() {
  const fig = useRef<HTMLElement>(null);
  const [slide, setSlide] = useState(0);
  const [words, setWords] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(0);
  const m = EXAMPLES[words];

  const hold = useTurns(fig, 5000, () => setSlide((slide + 1) % EXAMPLES.length));

  useEffect(() => {
    const t = setTimeout(() => setWords(slide), TEXT_FADE);
    return () => clearTimeout(t);
  }, [slide]);

  // The example note only counts down; there is no recording behind it.
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setPlayed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [playing]);
  const ended = played >= NOTE_SECONDS;
  const on = playing && !ended;

  return (
    <figure
      ref={fig}
      className={`art art-voice art-mem3${words === slide ? "" : " mem-swapping"}`}
      aria-label="Example memorials: four people someone might remember, shown one at a time"
    >
      <div className="mem-frame">
        <div className="mem-media">
          <div className="mem-move">
            {EXAMPLES.map((e, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- both sizes are made by hand
              <img
                key={e.img}
                className={`mem-slide${i === slide ? " is-on" : ""}`}
                src={`/wishlist/${e.img}.webp`}
                srcSet={`/wishlist/${e.img}-960.webp 960w, /wishlist/${e.img}.webp 1344w`}
                sizes="(max-width: 640px) 92vw, (max-width: 1024px) 680px, 600px"
                width={1344}
                height={756}
                alt={i === slide ? e.alt : ""}
                aria-hidden={i !== slide}
                loading="lazy"
                decoding="async"
              />
            ))}
          </div>
        </div>
        <span className="mem-glow" aria-hidden="true" />
        <div className="mem-dots" role="group" aria-label="Example memorials">
          {EXAMPLES.map((e, i) => (
            <button
              key={e.img}
              type="button"
              aria-pressed={i === slide}
              aria-label={`Show example: ${e.name}`}
              onClick={() => {
                setSlide(i);
                hold(10_000);
              }}
              onFocus={(ev) => ev.currentTarget.matches(":focus-visible") && hold(Infinity)}
              onBlur={() => hold(2000)}
            >
              <i aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      <div className="voice-meta">
        <p className="mem-k">Example memorial</p>
        <p className="mem-name">{m.name}</p>
        <dl className="mem-stats">
          <div>
            <dt>Photo</dt>
            <dd>1</dd>
          </div>
          <div>
            <dt>Memories</dt>
            <dd>{m.memories}</dd>
          </div>
          <div>
            <dt>Voice notes</dt>
            <dd>{m.notes}</dd>
          </div>
        </dl>
      </div>
      <div className="voice-foot">
        <blockquote className="mem-quote">“{m.quote}”</blockquote>
        <div className="voice-controls">
          <button
            className="play"
            type="button"
            aria-pressed={on}
            aria-label="Play the example voice note animation"
            onClick={() => {
              if (ended) setPlayed(0);
              setPlaying(!on);
            }}
          >
            <svg className="i-play" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5v14l11-7z" />
            </svg>
            <svg className="i-pause" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
            </svg>
          </button>
          <span className="vn-label">Voice note</span>
          <span className="vn-wave" aria-hidden="true">
            {WAVE.map((h, k) => (
              <i key={k} style={{ "--k": k, "--h": h } as CSSProperties} />
            ))}
          </span>
          <span className="vn-time mono">{clock(Math.max(0, NOTE_SECONDS - played))}</span>
        </div>
      </div>
    </figure>
  );
}
