"use client";

import { Conversation, type VoiceConversation } from "@elevenlabs/client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { PersonaView } from "@/lib/appearance";
import { HISTORY_CHARS, HISTORY_MAX, TIME_CUE, WARN_SECONDS } from "@/lib/voice/limits";
import type { CallEnd } from "./callText";
import type { Msg } from "./useChat";

type Options = {
  persona: PersonaView;
  /** The conversation on this page so far, so the character still knows it. */
  earlier: Msg[];
  /** Said when the call connects, instead of the persona's usual greeting. */
  greeting?: string;
  /** Runs once, with what was said and why the call ended. */
  onEnd: (transcript: Msg[], why: CallEnd) => void;
};

/** `ahead`: how far the server's clock is ahead of ours, in ms. */
type Grant = { token: string; ticket: string; seconds: number; ahead: number };
type Stage = "ringing" | "live" | "more-time";

// The end of a call, in seconds left. The warning takes about 8 seconds to say.
const CUE_AT = 30; // ask for the warning, if the caller is quiet
const CUE_ANYWAY_AT = 22; // ask for it even if there is sound on the line
const CLOSE_AT = 5; // too late for another answer: close once nobody is being cut off

/** A call that starts when the component using this mounts and ends when it unmounts. */
export function useCall({ persona, earlier, greeting, onEnd }: Options) {
  const [stage, setStage] = useState<Stage>("ringing");
  const [mode, setMode] = useState<"speaking" | "listening">("listening");
  const [lines, setLines] = useState<Msg[]>([]);
  const [left, setLeft] = useState(0);
  const [total, setTotal] = useState(0);
  const [muted, setMuted] = useState(false);
  const call = useRef<VoiceConversation | null>(null);
  const grant = useRef<Grant | null>(null);
  const answeredAt = useRef(0);
  const quietSince = useRef(0); // when the character last stopped talking; 0 while talking
  const warned = useRef(false); // the caller knows, or is being told, that time is nearly up
  const extended = useRef(false);
  const mounted = useRef(false);
  const begun = useRef(false);
  const over = useRef(false);

  const add = (role: Msg["role"], content: string) => {
    if (content.trim()) setLines((ls) => [...ls, { role, content }]);
  };
  const lastBy = (role: Msg["role"]) => lines.findLast((l) => l.role === role)?.content;

  /** What was said on this call, in the shape and size the server takes. */
  const spoken = () => lines.slice(-HISTORY_MAX).map((l) => ({ role: l.role, content: l.content.slice(0, HISTORY_CHARS) }));

  const secondsLeft = () =>
    answeredAt.current && grant.current ? grant.current.seconds - (Date.now() - answeredAt.current) / 1000 : Infinity;

  /** Close the current ElevenLabs conversation and report its length. */
  const disconnect = () => {
    const c = call.current;
    call.current = null;
    c?.endSession().catch(() => {});
    if (answeredAt.current && grant.current) {
      const seconds = (Date.now() - answeredAt.current) / 1000;
      fetch("/api/voice/ended", {
        method: "POST",
        keepalive: true, // still sent when the page is closing
        headers: { "Content-Type": "application/json" },
        // After an extended call, the transcript completes the stored summary.
        body: JSON.stringify({ ticket: grant.current.ticket, seconds, ...(extended.current && { transcript: spoken() }) }),
      }).catch(() => {});
    }
    answeredAt.current = 0;
  };

  const finish = (why: CallEnd) => {
    if (over.current) return;
    over.current = true;
    disconnect();
    onEnd(lines, why);
  };

  const timeUp = () => {
    disconnect();
    if (extended.current) finish("time-up");
    else setStage("more-time");
  };

  // The other side hung up. Kept in a ref so the callback sees the latest captions.
  const dropped = useRef<(failed: boolean) => void>(() => {});
  useEffect(() => {
    dropped.current = (failed) => {
      if (over.current || !call.current) return; // we hung up ourselves
      const seconds = answeredAt.current ? (Date.now() - answeredAt.current) / 1000 : 0;
      // ElevenLabs ends the call at the limit; our own clock may be a little behind.
      if (grant.current && seconds > grant.current.seconds - 5) timeUp();
      else finish(failed ? "cut-off" : "hung-up");
    };
  });

  /** Ask our server for a call token. With an email address, for more time. */
  const requestGrant = async (more?: { ticket: string; email: string; transcript: Msg[] }): Promise<Grant> => {
    const res = await fetch(`/api/voice/token?slug=${encodeURIComponent(persona.slug)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(more ?? {}),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    return { ...body, ahead: body.now - Date.now() };
  };

  const connect = async (g: Grant, resume: boolean) => {
    grant.current = g;
    // Hand over what was said before. It goes along with each question and is not
    // stored for this.
    const before = resume ? [...earlier, ...lines] : earlier;
    const history = before.some((m) => m.role === "user")
      ? before
          .filter((m) => !m.error && !m.pending && m.content.trim())
          .slice(-HISTORY_MAX)
          .map((m) => ({ role: m.role, content: m.content.slice(0, HISTORY_CHARS) }))
      : [];
    const firstMessage = resume ? (persona.appearance.resume ?? "I'm back! Now, where were we?") : greeting;
    const c = await Conversation.startSession({
      conversationToken: g.token,
      connectionType: "webrtc",
      // With the end of the call the brain can keep late answers short and say so.
      // Connecting takes a moment, so the real end is slightly later.
      customLlmExtraBody: { history, endsAt: Date.now() + g.ahead + g.seconds * 1000, more: !resume },
      ...(firstMessage && { overrides: { agent: { firstMessage } } }),
      onModeChange: ({ mode: m }) => {
        quietSince.current = m === "speaking" ? 0 : Date.now();
        setMode(m);
      },
      onMessage: ({ role, message }) => {
        if (message === TIME_CUE) return;
        // An answer this late comes with the warning.
        if (role === "user" && secondsLeft() <= WARN_SECONDS) warned.current = true;
        add(role === "user" ? "user" : "assistant", message);
      },
      // Interrupted: keep only what was actually said aloud.
      onAgentResponseCorrection: ({ corrected_agent_response: said }) =>
        setLines((ls) => {
          const i = ls.findLastIndex((l) => l.role === "assistant");
          return i < 0 ? ls : ls.map((l, n) => (n === i ? { ...l, content: said } : l)).filter((l) => l.content.trim());
        }),
      onError: (message) => console.warn("Voice call:", message),
      onDisconnect: (d) => dropped.current(d.reason === "error"),
    });
    if (!mounted.current || over.current) {
      c.endSession().catch(() => {});
      return;
    }
    call.current = c as VoiceConversation;
    answeredAt.current = Date.now();
    warned.current = false;
    quietSince.current = 0; // the greeting comes first
    setMuted(false);
    setLeft(g.seconds);
    setTotal(g.seconds);
    setStage("live");
  };

  const start = useEffectEvent(async () => {
    // Asked for already now, so that it is here once the microphone is.
    const asked = Date.now();
    const early = requestGrant();
    early.catch(() => {}); // handled below, if the microphone is allowed
    try {
      // The microphone before the call: the character greets as soon as the call
      // connects, so a caller still reading the prompt would miss it.
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch {
      return finish("no-mic");
    }
    if (!mounted.current || over.current) return; // left while the prompt was open
    try {
      // A token doesn't last: get a new one if the prompt was open for long.
      await connect(await (Date.now() - asked < 5 * 60_000 ? early : requestGrant()), false);
    } catch (e) {
      console.warn("Voice call:", e);
      finish("no-answer");
    }
  });

  /** Two more minutes for an email address. Rejects with a message to show. */
  const moreTime = async (email: string) => {
    const g = await requestGrant({ ticket: grant.current!.ticket, email, transcript: spoken() });
    extended.current = true;
    setStage("ringing");
    try {
      await connect(g, true);
    } catch (e) {
      console.warn("Voice call:", e);
      finish("no-reconnect");
    }
  };

  const leave = useEffectEvent(() => {
    over.current = true;
    disconnect();
  });
  useEffect(() => {
    mounted.current = true;
    if (!begun.current) {
      begun.current = true;
      start();
    }
    return () => {
      mounted.current = false;
      // React runs effects twice in development; only a real unmount hangs up.
      setTimeout(() => {
        if (!mounted.current) leave();
      }, 0);
    };
  }, []);

  const tick = useEffectEvent(() => {
    if (!answeredAt.current || !grant.current) return;
    const rest = secondsLeft();
    setLeft(Math.max(0, rest));
    // Between two sentences the character is quiet for a moment too.
    const quiet = quietSince.current > 0 && Date.now() - quietSince.current > 700;
    if (rest <= 0 || (rest <= CLOSE_AT && quiet)) return timeUp();
    if (warned.current || !quiet || rest > CUE_AT || !call.current) return;
    if (rest > CUE_ANYWAY_AT && call.current.getInputVolume() > 0.1) return; // the caller is talking
    warned.current = true;
    call.current.sendUserMessage(TIME_CUE);
  });
  useEffect(() => {
    if (stage !== "live") return;
    const t = setInterval(() => tick(), 250);
    return () => clearInterval(t);
  }, [stage]);

  const live = stage === "live";
  return {
    stage,
    live,
    talking: live && mode === "speaking",
    /** For styling: ringing, listening, speaking or paused. */
    state: live ? mode : stage === "ringing" ? ("ringing" as const) : ("paused" as const),
    /** Seconds left, and the length of this part of the call. */
    left,
    total,
    muted: live && muted,
    toggleMute() {
      call.current?.setMicMuted(!muted);
      setMuted(!muted);
    },
    /** Send typed words. False when nobody is on the line. */
    say(text: string) {
      if (!live || !call.current || !text.trim()) return false;
      add("user", text.trim());
      if (secondsLeft() <= WARN_SECONDS) warned.current = true;
      call.current.sendUserMessage(text.trim());
      return true;
    },
    theirs: lastBy("assistant"),
    yours: lastBy("user"),
    moreTime,
    hangUp: () => finish("hung-up"),
  };
}
