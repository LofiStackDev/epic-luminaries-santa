"use client";

import { useEffect, useEffectEvent } from "react";

const STAY_MS = 5000;

type Props = { first: string; line?: [string, string]; onDone: () => void; onStay: () => void };

/** The call is over: a few seconds outside in the snow, then on to the wishlist. */
export default function Farewell({ first, line = ["You're off to meet some friends,", "the luminaries"], onDone, onStay }: Props) {
  const done = useEffectEvent(onDone);
  useEffect(() => {
    const t = setTimeout(() => done(), STAY_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <main className="farewell" aria-live="polite">
      <p className="farewell-k">{first}&apos;s sleigh is leaving</p>
      <h2 className="farewell-title">
        {line[0]} <em>{line[1]}</em>
      </h2>
      <div className="farewell-bar" aria-hidden="true">
        <i style={{ animationDuration: `${STAY_MS}ms` }} />
      </div>
      <button type="button" className="btn-text" onClick={onStay}>
        Stay and write to {first}
      </button>
    </main>
  );
}
