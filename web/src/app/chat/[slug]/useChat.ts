"use client";

import { useState } from "react";
import type { PersonaView } from "@/lib/appearance";
import type { BrainDebug } from "@/lib/brain/brain";

export type Msg = {
  role: "user" | "assistant";
  content: string;
  debug?: BrainDebug;
  error?: string;
  pending?: boolean;
};

export type Chat = ReturnType<typeof useChat>;

/** The text conversation: history, streaming replies and voice transcripts. */
export function useChat(persona: PersonaView) {
  const [messages, setMessages] = useState<Msg[]>([{ role: "assistant", content: persona.greeting }]);
  const [busy, setBusy] = useState(false);
  // The name typed on the intro, as something the visitor said. The greeting alone
  // uses the name too, but then the character often claims not to know it.
  const [intro, setIntro] = useState<Msg[]>([]);

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    const history = [...messages, { role: "user" as const, content: q }];
    setMessages([...history, { role: "assistant", content: "", pending: true }]);
    const patchLast = (fn: (m: Msg) => Msg) => setMessages((ms) => [...ms.slice(0, -1), fn(ms[ms.length - 1])]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: persona.slug,
          messages: [...intro, ...history].filter((m) => !m.error).map(({ role, content }) => ({ role, content })),
        }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message || `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const evt = buf.slice(0, i).trim();
          buf = buf.slice(i + 2);
          if (!evt.startsWith("data:")) continue;
          const data = evt.slice(5).trim();
          if (data === "[DONE]") continue;
          const json = JSON.parse(data);
          if (json.error) throw new Error(json.error.message);
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) patchLast((m) => ({ ...m, content: m.content + delta }));
          if (json.luminary_debug) patchLast((m) => ({ ...m, debug: json.luminary_debug }));
        }
      }
      patchLast((m) => ({ ...m, pending: false }));
    } catch (e) {
      patchLast((m) => ({ ...m, pending: false, error: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  }

  const started = messages.length > 1;
  return {
    messages,
    /** What a call should know: the visitor's name and what was said so far. */
    earlier: started ? [...intro, ...messages] : intro,
    busy,
    /** True once there is more than the opening greeting. */
    started,
    cost: messages.reduce((s, m) => s + (m.debug?.total_cost_usd ?? 0), 0),
    send,
    /** Greet a visitor who gave a name, as long as nothing else was said. */
    greet: (name: string, text: string) => {
      setIntro([{ role: "user", content: `Hello! My name is ${name}.` }]);
      setMessages((ms) => (ms.length > 1 ? ms : [{ role: "assistant", content: text }]));
    },
    /** Add what was said on a call, so the visitor can carry on by text. */
    addTranscript: (t: Msg[]) => setMessages((ms) => (ms.length > 1 ? [...ms, ...t] : t)),
  };
}
