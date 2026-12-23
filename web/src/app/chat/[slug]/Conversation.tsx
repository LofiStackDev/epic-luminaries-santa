"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import Portrait from "@/components/Portrait";
import { firstName, type PersonaView } from "@/lib/appearance";
import DebugPanel from "./DebugPanel";
import type { Chat } from "./useChat";

type Props = {
  persona: PersonaView;
  chat: Chat;
  notice: string | null;
  onAsk: (text: string) => void;
  onCall: () => void;
};

export default function Conversation({ persona, chat, notice, onAsk, onCall }: Props) {
  const { messages, busy, cost } = chat;
  const [input, setInput] = useState("");
  const [open, setOpen] = useState<Set<number>>(new Set());
  const log = useRef<HTMLDivElement>(null);
  const first = firstName(persona.name);
  const look = persona.appearance;
  // The portrait talks while a reply is streaming in.
  const talking = busy && !!messages[messages.length - 1]?.content;

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, notice]);

  const toggle = (i: number) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  return (
    <main className="talk">
      <header className="talk-head">
        <Portrait name={persona.name} media={look.media} mode="live" talking={talking} className="portrait-small" />
        <div>
          <h1 className="lum-name">{persona.name}</h1>
          <p className="lum-epithet">{look.epithet ?? persona.era}</p>
        </div>
        {messages.some((m) => m.debug) && (
          <span className="cost" title="Estimated cost of the text replies so far">
            ${cost.toFixed(5)}
          </span>
        )}
        {persona.hasVoice && (
          <button type="button" className="btn-mic" onClick={onCall} disabled={busy}>
            <Icon name="phone" />
            Call {first}
          </button>
        )}
      </header>

      <div className="talk-log" ref={log} role="log" aria-label={`Conversation with ${persona.name}`} tabIndex={0}>
        {messages.map((m, i) => (
          <div key={i} className={`turn turn-${m.role}`}>
            <div className="bubble" dir="auto">
              {m.content || (m.pending && <span className="typing">{first} is thinking…</span>)}
              {m.error && <p className="bubble-error">That reply didn&apos;t arrive: {m.error}</p>}
            </div>
            {m.debug && (
              <button type="button" className="debug-toggle" aria-expanded={open.has(i)} onClick={() => toggle(i)}>
                {open.has(i) ? "Hide debug" : "Debug"} · {m.debug.retrieval.decision} · {m.debug.llm.model} · $
                {m.debug.total_cost_usd.toFixed(6)}
              </button>
            )}
            {m.debug && open.has(i) && <DebugPanel d={m.debug} />}
          </div>
        ))}
        {!chat.started && (
          <div className="chips">
            {persona.suggestedQuestions.map((q) => (
              <button key={q} type="button" className="chip" onClick={() => onAsk(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
      </div>

      <form
        className="type-form"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !input.trim()) return;
          onAsk(input);
          setInput("");
        }}
      >
        <label className="sr-only" htmlFor="message">
          Message {persona.name}
        </label>
        <input
          id="message"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={2000}
          placeholder={`Type to ${first}`}
          autoFocus
        />
        <button className="btn-send" type="submit" aria-label="Send" disabled={busy || !input.trim()}>
          <Icon name="send" />
        </button>
      </form>
    </main>
  );
}
