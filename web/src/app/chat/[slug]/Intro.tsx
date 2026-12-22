"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import Portrait from "@/components/Portrait";
import { firstName, type PersonaView } from "@/lib/appearance";

type Props = { persona: PersonaView; notice: string | null; onAsk: (text: string) => void; onCall: () => void };

export default function Intro({ persona, notice, onAsk, onCall }: Props) {
  const [text, setText] = useState("");
  const { name, era, hasVoice, appearance: look } = persona;
  const first = firstName(name);
  const [plain, accent] = look.headline ?? ["Talk with", name];

  return (
    <main className="intro">
      <div className="intro-copy">
        <p className="status">
          <span className="live-dot" aria-hidden="true" />
          {look.status ?? (hasVoice ? "Ready to talk, by voice or text" : "Ready to chat")}
        </p>
        <h1>
          {plain} <em>{accent}</em>
        </h1>
        <p className="lede">
          {look.lede ?? `Ask ${first} anything${hasVoice ? ", out loud or by typing" : ""}. ${era ? `${era}.` : ""}`}
        </p>

        <form
          className="call-form"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            onAsk(text);
          }}
        >
          <label className="sr-only" htmlFor="ask">
            Message {name}
          </label>
          <input
            id="ask"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={2000}
            placeholder={`Type to ${first}`}
          />
          {hasVoice ? (
            <>
              <button className="btn-send" type="submit" aria-label="Send" disabled={!text.trim()}>
                <Icon name="send" />
              </button>
              <button className="btn-red" type="button" onClick={onCall} data-no-music>
                <Icon name="phone" />
                Call {first}
              </button>
            </>
          ) : (
            <button className="btn-red" type="submit" disabled={!text.trim()}>
              Start chat
            </button>
          )}
        </form>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}

        <div className="chips">
          {persona.suggestedQuestions.map((q) => (
            <button key={q} type="button" className="chip" onClick={() => onAsk(q)}>
              {q}
            </button>
          ))}
        </div>
        <p className="fine-muted">
          {look.note ?? `${first} is an AI character made by Epic Luminaries. Please don't share personal details.`}
        </p>
      </div>

      <figure className="lum-card">
        <Portrait name={name} media={look.media} mode="wave" />
        <figcaption>
          <p className="lum-meta">{look.role ?? "Luminary"}</p>
          <p className="lum-name">{name}</p>
          <p className="lum-epithet">{look.epithet ?? era}</p>
          {look.quote && <blockquote className="lum-quote">“{look.quote}”</blockquote>}
        </figcaption>
      </figure>
    </main>
  );
}
