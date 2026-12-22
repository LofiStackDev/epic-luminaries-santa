"use client";

import { useEffect, useRef, useState } from "react";
import { HOLOGRAMS, portrait } from "./faces";
import type { Holo } from "./holo";
import { stillMotion, useTurns, watchScreen } from "./onScreen";

/** A luminary's face drawn in points of light, with a picker. */
export default function Hologram() {
  const [pick, setPick] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const holo = useRef<Holo | null>(null);
  const current = useRef(0);
  const { name, era } = HOLOGRAMS[pick];

  const choose = (i: number) => {
    current.current = i;
    setPick(i);
    holo.current?.morph(HOLOGRAMS[i].img);
  };
  // They take turns until the visitor chooses one.
  const hold = useTurns(stage, 7000, () => {
    if (holo.current && !stillMotion()) choose((pick + 1) % HOLOGRAMS.length);
  });

  // three.js is large: load it when the section is near.
  useEffect(() => {
    const host = stage.current!;
    let left = false;
    let near = false;
    const stop = watchScreen(
      host,
      (on) => {
        holo.current?.setActive(on);
        if (!on || near) return;
        near = true;
        import("./holo")
          .then(({ createHolo }) => {
            if (left) return;
            holo.current = createHolo(host);
            holo.current.morph(HOLOGRAMS[current.current].img);
          })
          .catch((e) => console.warn("Hologram:", e));
      },
      "600px 0px",
    );
    return () => {
      left = true;
      stop();
      holo.current?.dispose();
      holo.current = null;
    };
  }, []);

  return (
    <figure className="art art-holo" aria-label="A particle hologram of a luminary. Choose Tagore, Einstein, Marcus Aurelius or the Buddha.">
      <div className="holo" ref={stage} aria-hidden="true" />
      {["tl", "tr", "bl", "br"].map((c) => (
        <span key={c} className={`hud-corner ${c}`} aria-hidden="true" />
      ))}
      <div className="holo-id" key={name}>
        <p className="holo-name">{name}</p>
        <p className="holo-era mono">{era}</p>
      </div>
      <span className="holo-status mono">
        <span className="dot" aria-hidden="true" />
        Ready
      </span>
      <ul className="holo-picker" aria-label="Choose a luminary">
        {HOLOGRAMS.map((l, i) => (
          <li key={l.short}>
            <button
              type="button"
              className={i === pick ? "is-on" : ""}
              aria-pressed={i === pick}
              onClick={() => {
                hold(Infinity);
                choose(i);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- already sized by the image host */}
              <img src={portrait(l.img, 80)} alt="" width={32} height={32} loading="lazy" decoding="async" />
              <span>{l.short}</span>
            </button>
          </li>
        ))}
      </ul>
    </figure>
  );
}
