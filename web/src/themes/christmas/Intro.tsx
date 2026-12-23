"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Icon from "@/components/Icon";
import Portrait from "@/components/Portrait";
import { firstName, type PersonaView } from "@/lib/appearance";
import { CALL_SECONDS } from "@/lib/voice/limits";

type Props = {
  persona: PersonaView;
  notice: string | null;
  /** The scrolling part of the walk, and the section it ends at. */
  story: RefObject<HTMLDivElement | null>;
  door: RefObject<HTMLElement | null>;
  /** The visitor has gone in: stop loading what only this part shows. */
  away: boolean;
  onCall: (name: string) => void;
  onWrite: (name: string) => void;
};

/** One tidy first name, whatever was typed. */
function tidyName(raw: string): string {
  const first = raw.replace(/[^\p{L}\p{M} '-]/gu, "").trim().split(/\s+/)[0].slice(0, 30);
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/** Three lines on the way through the forest, then the door: who's calling? */
export default function Intro({ persona, notice, story, door, away, onCall, onWrite }: Props) {
  const { name, era, hasVoice, appearance: look } = persona;
  const first = firstName(name);
  const status = look.status ?? `${first} is here`;
  const [plain, accent] = look.headline ?? ["Talk with", name];
  const [typed, setTyped] = useState("");
  const [hint, setHint] = useState("");
  const [arrived, setArrived] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const mins = CALL_SECONDS / 60;

  // Each part fades in as it scrolls into view.
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          // Santa's card waves only while it is on screen, so its clip isn't decoded during the walk.
          if (e.target === door.current) setArrived(e.isIntersecting);
          if (e.isIntersecting) e.target.classList.add("seen");
        }
      },
      { threshold: 0.35 },
    );
    for (const el of [...story.current!.children, door.current!]) seen.observe(el);
    return () => seen.disconnect();
  }, [story, door]);

  return (
    <>
      <div className="film-story" ref={story}>
        <section className="beat beat-1">
          <p className="beat-k">Epic Luminaries{look.tag && ` · ${look.tag}`}</p>
          <h2 className="beat-title">
            Somewhere past <em>the pines</em>
          </h2>
          <p className="beat-hint" aria-hidden="true">
            <span />
            Scroll to walk in
          </p>
        </section>
        <section className="beat beat-2">
          <h2 className="beat-title">
            a light is <em>still on</em>
          </h2>
        </section>
        <section className="beat beat-3">
          <p className="beat-k">{status}</p>
          <h2 className="beat-title">
            Knock, and <em>come in</em>
          </h2>
        </section>
      </div>

      <section className="intro" id="door" ref={door} aria-labelledby="intro-title">
        <p className="status">
          <span className="live-dot" aria-hidden="true" />
          {status}
        </p>
        <h1 className="intro-title" id="intro-title">
          <span className="line">
            <span>{plain}</span>
          </span>{" "}
          <span className="line">
            <em>{accent}</em>
          </span>
        </h1>
        <p className="lede">{look.lede ?? `Ask ${first} anything, out loud or by typing. ${era ? `${era}.` : ""}`}</p>
        <form
          className="call-form"
          ref={form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const caller = tidyName(typed);
            if (caller) return (hasVoice ? onCall : onWrite)(caller);
            setHint(`Tell ${first} your first name for a proper hello.`);
            form.current?.querySelector("input")?.focus();
            if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
              form.current?.animate({ transform: ["translateX(-6px)", "translateX(5px)", "translateX(-3px)", "none"] }, 350);
            }
          }}
        >
          <label className="sr-only" htmlFor="first-name">
            Your first name
          </label>
          <input
            id="first-name"
            name="first-name"
            autoComplete="given-name"
            maxLength={30}
            placeholder="Your first name"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setHint("");
            }}
          />
          <button className="btn btn-primary btn-call" type="submit" data-no-music>
            <Icon name={hasVoice ? "phone" : "send"} />
            <span>{hasVoice ? `Knock & call ${first}` : `Write to ${first}`}</span>
          </button>
          <p className="form-hint" role="alert">
            {hint}
          </p>
        </form>
        <div className="intro-more">
          {notice && (
            <p className="call-notice" role="status">
              {notice}
            </p>
          )}
          {hasVoice && (
            <button type="button" className="btn-text" onClick={() => onWrite(tidyName(typed))} data-no-music>
              <Icon name="send" />
              <span>Rather type? Write to {first}</span>
            </button>
          )}
        </div>
        {/* on a dark plate of its own, so it reads over any frame of the film */}
        <div className="fine-box">
          {hasVoice && <p className="fine">Free, {mins === 2 ? "two" : mins} minutes, with your microphone on.</p>}
          <p className="fine fine-safe">
            {look.note ?? `${first} is an AI character made by Epic Luminaries. Please don't share personal details.`}
          </p>
        </div>
        <aside className="lum-card" aria-label={`${name}, ${look.role ?? "luminary"}`}>
          <span className="lum-holly" aria-hidden="true" />
          <Portrait name={name} media={look.media} mode={arrived && !away ? "wave" : "still"} className="lum-portrait" />
          <div className="lum-body">
            <p className="lum-meta">{look.role ?? "Luminary"}</p>
            <p className="lum-name">{name}</p>
            <p className="lum-epithet">{look.epithet ?? era}</p>
            {look.quote && <p className="lum-quote">“{look.quote}”</p>}
          </div>
        </aside>
      </section>
    </>
  );
}
