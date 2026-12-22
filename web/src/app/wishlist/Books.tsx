"use client";

import { useRef, useState, type CSSProperties } from "react";
import { stillMotion, useTurns } from "./onScreen";

const BOOKS = [
  { faith: "Hindu", name: "Bhagavad Gita" },
  { faith: "Christian", name: "Holy Bible" },
  { faith: "Muslim", name: "Holy Quran" },
  { faith: "Buddhist", name: "Dhammapada" },
];

/** Four identical floating books. They open in turn, for the same time each: none leads. */
export default function Books() {
  const fig = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(-1);
  const hold = useTurns(fig, 3600, () => {
    if (!stillMotion()) setOpen((open + 1) % BOOKS.length);
  });
  const take = (i: number) => {
    hold(Infinity);
    setOpen(i);
  };

  return (
    <figure
      ref={fig}
      className="art art-books3"
      aria-label="Four identical holy books side by side: the Bhagavad Gita, the Holy Bible, the Holy Quran and the Dhammapada"
    >
      <div className="b3-light" aria-hidden="true" />
      <ul className="b3-row">
        {BOOKS.map((b, i) => (
          <li key={b.name} className={`b3${open === i ? " is-open" : ""}`} style={{ "--i": i } as CSSProperties}>
            <button
              className="b3-hit"
              type="button"
              aria-pressed={open === i}
              aria-label={`${b.name}, ${b.faith} scripture`}
              onPointerEnter={(e) => e.pointerType === "mouse" && take(i)}
              onPointerLeave={(e) => e.pointerType === "mouse" && hold(1500)}
              onClick={() => {
                setOpen(i);
                hold(6000);
              }}
              onFocus={(e) => e.currentTarget.matches(":focus-visible") && take(i)}
              onBlur={() => hold(1500)}
            >
              <span className="b3-float">
                <span className="b3-book">
                  <span className="b3-back" />
                  <span className="b3-spine" />
                  <span className="b3-edge" />
                  <span className="b3-top" />
                  <span className="b3-page">
                    <i className="b3-orn" />
                    <small>{b.faith}</small>
                    <b>{b.name}</b>
                    <i className="b3-rule" />
                  </span>
                  <span className="b3-cover">
                    <span className="b3-front">
                      <i className="b3-frame" />
                      <b>{b.name}</b>
                    </span>
                    <span className="b3-inside" />
                  </span>
                  <span className="b3-snow" />
                </span>
              </span>
              <span className="b3-shadow" />
            </button>
            <p className="b3-label" aria-hidden="true">
              <span>{b.faith}</span>
              <b>{b.name}</b>
            </p>
          </li>
        ))}
      </ul>
    </figure>
  );
}
