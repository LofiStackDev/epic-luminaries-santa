"use client";

import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { SITE_URL } from "@/lib/site";
import Backdrop from "@/themes/christmas/Backdrop";
import Bar from "@/themes/christmas/Bar";
import { CALLER_KEY } from "@/themes/christmas/caller";
import { christmasFonts } from "@/themes/christmas/fonts";
import Books from "./Books";
import FinalRing from "./FinalRing";
import Hologram from "./Hologram";
import Letter from "./Letter";
import Memorial from "./Memorial";
import { startMotion } from "./motion";
import "@/themes/christmas/base.css";
import "@/themes/christmas/backdrop.css";
import "./wishlist.css";

const FAQ = [
  [
    "Are the luminaries real people speaking?",
    "No. Every luminary is an AI character built from a life and its work. It's a way to explore ideas, never the real person speaking.",
  ],
  [
    "Is it respectful to my faith?",
    "Every tradition is presented side by side, with the same care and respect. None leads and none is ranked. Luminaries help you think, and they don't give religious rulings. For those, turn to your community and teachers.",
  ],
  ["Who can see a memorial?", "Only you. Memorials and conversations are encrypted, never shared, and yours to delete at any time."],
  [
    "What does it cost?",
    "Explorer is free forever, with 5 conversations a month and no card needed. Voice calls start with Scholar, and voice memorials come with Sage.",
  ],
];

const never = () => () => {};
const callerName = () => {
  try {
    return sessionStorage.getItem(CALLER_KEY) ?? "";
  } catch {
    return ""; // private mode
  }
};

export default function Wishlist() {
  const root = useRef<HTMLDivElement>(null);
  const caller = useSyncExternalStore(never, callerName, () => "");
  useEffect(() => startMotion(root.current!), []);

  return (
    <div ref={root} className={`xmas xmas-wish ${christmasFonts}`}>
      <a className="skip" href="#wish-card">
        Skip to the wishlist form
      </a>
      <Backdrop />
      <Bar tag="Christmas special" link="Visit the main site" />

      <main>
        <section className="w-hero" aria-labelledby="wish-title">
          <div className="w-hero-copy">
            <p className="status">
              <span className="live-dot" aria-hidden="true" />
              <span>{caller ? `${caller}, Santa sent you` : "Santa sent you"}</span>
            </p>
            <h1 id="wish-title" className="split">
              Three gifts that last <em>past Christmas</em>
            </h1>
            <p className="lede">
              Santa has flown home. On Epic Luminaries you can talk with history&apos;s greatest minds, read the holy books of four faiths,
              and keep someone you have lost a little closer.
            </p>
            <ol className="w-index">
              <li>
                <a href="#talk">
                  <span className="k">01</span>
                  <span>Talk with great minds</span>
                </a>
              </li>
              <li>
                <a href="#books">
                  <span className="k">02</span>
                  <span>Read the holy books</span>
                </a>
              </li>
              <li>
                <a href="#memorial">
                  <span className="k">03</span>
                  <span>Memorial Corner</span>
                </a>
              </li>
            </ol>
          </div>
          <Letter />
        </section>

        <ul className="w-facts" aria-label="At a glance">
          <li>
            <b data-count="45">45</b>
            <span>luminaries across 2,500 years</span>
          </li>
          <li>
            <b data-count="4">4</b>
            <span>faiths, side by side</span>
          </li>
          <li>
            <b>Free</b>
            <span>to begin, 5 conversations a month</span>
          </li>
        </ul>

        <section className="feature" id="talk" aria-labelledby="talk-title">
          <div className="feature-copy">
            <p className="eyebrow">01 · Luminaries</p>
            <h2 id="talk-title" className="split">
              Talk with history&apos;s <em>greatest minds</em>
            </h2>
            <p>
              Ask Tagore about courage, Einstein about wonder, Rumi about love. Each luminary is built from their own life, writings and era,
              and answers you in their own manner.
            </p>
            <ul className="ticks">
              <li>Talk out loud on a voice call, or type if you&apos;d rather read</li>
              <li>Ask in the language you think in, with 7 languages on Seeker</li>
              <li>They remember, so a conversation can grow into a practice</li>
            </ul>
          </div>
          <Hologram />
        </section>

        <section className="feature feature-flip" id="books" aria-labelledby="books-title">
          <div className="feature-copy">
            <p className="eyebrow">02 · Holy books</p>
            <h2 id="books-title" className="split">
              Read the holy books of <em>four faiths</em>
            </h2>
            <p>
              The scriptures of the Hindu, Christian, Muslim and Buddhist traditions, in one quiet place to read and reflect. Every faith sits
              side by side, with the same care. None leads, none is ranked.
            </p>
            <ul className="ticks">
              <li>Hindu, Christian, Muslim and Buddhist scripture</li>
              <li>Read at your own pace, and come back to where you stopped</li>
              <li>A place to read, not to rule: for guidance, turn to your community and teachers</li>
            </ul>
          </div>
          <Books />
        </section>

        <section className="feature" id="memorial" aria-labelledby="mem-title">
          <div className="feature-copy">
            <p className="eyebrow">03 · Memorial Corner</p>
            <h2 id="mem-title" className="split">
              Keep the voices you miss <em>a little closer</em>
            </h2>
            <p>
              Create a private memorial of someone you have lost, from a photo, a few memories and their voice recordings. Hear their voice
              again, and keep their stories in one place.
            </p>
            <ul className="ticks">
              <li>A photo, memories and voice notes, all in one corner</li>
              <li>Private to your account, encrypted, and yours to delete</li>
              <li>A way to remember, not a replacement for the person or for grief support</li>
            </ul>
          </div>
          <Memorial />
        </section>

        <section className="faq" aria-labelledby="faq-title">
          <div className="faq-head">
            <p className="eyebrow">Before you join</p>
            <h2 id="faq-title" className="split">
              A few honest <em>answers</em>
            </h2>
          </div>
          <div className="faq-list">
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <i aria-hidden="true" />
                </summary>
                <div className="faq-a">
                  <p>{a}</p>
                </div>
              </details>
            ))}
          </div>
        </section>

        <FinalRing />
      </main>

      <footer className="foot">
        <p>
          Santa and every luminary are AI characters built by Epic Luminaries, a way to explore ideas, never the real person speaking. Your
          email is used only for this wishlist.
        </p>
        <p className="foot-links">
          <a href={SITE_URL}>{new URL(SITE_URL).host}</a>
          <Link href="/chat/santa">Call Santa again</Link>
        </p>
      </footer>
    </div>
  );
}
