"use client";

import { Conversation, type VoiceConversation } from "@elevenlabs/client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import Icon from "@/components/Icon";
import Portrait from "@/components/Portrait";
import { firstName, type PersonaView } from "@/lib/appearance";
import { HISTORY_CHARS, HISTORY_MAX } from "@/lib/voice/limits";
import MoreTime from "./MoreTime";
import type { Msg } from "./useChat";

type Props = {
  persona: PersonaView;
  /** The conversation on this page so far, so the character still knows it. */
  earlier: Msg[];
  /** Runs once, with what was said and, if the call failed, why. */
  onEnd: (transcript: Msg[], reason?: string) => void;
};

type Grant = { token: string; ticket: string; seconds: number };
type Stage = "ringing" | "live" | "more-time";

const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** A call that starts when this mounts and ends when it unmounts. */
export default function VoiceCall({ persona, earlier, onEnd }: Props) {
  const [stage, setStage] = useState<Stage>("ringing");
  const [mode, setMode] = useState<"speaking" | "listening">("listening");
  const [lines, setLines] = useState<Msg[]>([]);
  const [left, setLeft] = useState(0);
  const [muted, setMuted] = useState(false);
  const [typed, setTyped] = useState("");
  const call = useRef<VoiceConversation | null>(null);
  const grant = useRef<Grant | null>(null);
  const answeredAt = useRef(0);
  const extended = useRef(false);
  const mounted = useRef(false);
  const begun = useRef(false);
  const over = useRef(false);
  const first = firstName(persona.name);

  const add = (role: Msg["role"], content: string) => {
    if (content.trim()) setLines((ls) => [...ls, { role, content }]);
  };
  const lastBy = (role: Msg["role"]) => lines.findLast((l) => l.role === role)?.content;

  /** What was said on this call, in the shape and size the server takes. */
  const spoken = () => lines.slice(-HISTORY_MAX).map((l) => ({ role: l.role, content: l.content.slice(0, HISTORY_CHARS) }));

  /** Close the current ElevenLabs conversation and report its length. */
  const hangUp = () => {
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

  const finish = (reason?: string) => {
    if (over.current) return;
    over.current = true;
    hangUp();
    onEnd(lines, reason);
  };

  const timeUp = () => {
    hangUp();
    if (extended.current) finish(`Your time with ${first} is up. You can keep chatting here.`);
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
      else finish(failed ? `The call with ${first} was cut off. You can keep typing here.` : undefined);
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
    return body;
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
    const c = await Conversation.startSession({
      conversationToken: g.token,
      connectionType: "webrtc",
      customLlmExtraBody: { history },
      ...(resume && { overrides: { agent: { firstMessage: persona.appearance.resume ?? "I'm back! Now, where were we?" } } }),
      onModeChange: ({ mode: m }) => setMode(m),
      onMessage: ({ role, message }) => add(role === "user" ? "user" : "assistant", message),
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
    setMuted(false);
    setLeft(g.seconds);
    setStage("live");
  };

  const start = useEffectEvent(async () => {
    try {
      // Ask for the microphone first: the character greets as soon as the call
      // connects, so a caller still reading the prompt would miss it.
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch {
      return finish(`${first} can't hear you. Allow the microphone for this site and call again, or type instead.`);
    }
    if (!mounted.current || over.current) return; // left while the prompt was open
    try {
      await connect(await requestGrant(), false);
    } catch (e) {
      console.warn("Voice call:", e);
      finish(`${first}'s line is busy or not working right now. Try again in a minute, or type instead.`);
    }
  });

  const moreTime = async (email: string) => {
    const g = await requestGrant({ ticket: grant.current!.ticket, email, transcript: spoken() }); // errors show in the popup
    extended.current = true;
    setStage("ringing");
    try {
      await connect(g, true);
    } catch (e) {
      console.warn("Voice call:", e);
      finish(`The call with ${first} didn't reconnect. You can keep typing here.`);
    }
  };

  const leave = useEffectEvent(() => {
    over.current = true;
    hangUp();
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
    const rest = grant.current.seconds - (Date.now() - answeredAt.current) / 1000;
    setLeft(Math.max(0, rest));
    if (rest <= 0) timeUp();
  });
  useEffect(() => {
    if (stage !== "live") return;
    const t = setInterval(() => tick(), 250);
    return () => clearInterval(t);
  }, [stage]);

  const live = stage === "live";
  const label = live ? { listening: "Listening", speaking: "Speaking" }[mode] : stage === "ringing" ? "Ringing" : "Paused";

  return (
    <main className="call" data-live={live ? mode : stage === "ringing" ? "ringing" : "paused"} aria-label={`Call with ${persona.name}`}>
      <div className="call-stage">
        <div className="portrait-ring">
          <Portrait
            name={persona.name}
            media={persona.appearance.media}
            mode="live"
            talking={live && mode === "speaking"}
            className="portrait-large"
          />
        </div>
        <p className="call-meta">
          <span className="state" role="status">
            {label}
          </span>
          {live && (
            <span className="timer" data-low={left <= 20} aria-label="Time left">
              {minutes(Math.ceil(left))} left
            </span>
          )}
        </p>
      </div>

      <div className="captions" aria-live="polite">
        <div>
          <p className="caption-them" dir="auto">{lastBy("assistant")}</p>
          <p className="caption-you" dir="auto">{lastBy("user")}</p>
        </div>
      </div>

      <div className="controls">
        <button
          type="button"
          className="btn-mic"
          aria-pressed={live && muted}
          disabled={!live}
          onClick={() => {
            call.current?.setMicMuted(!muted);
            setMuted(!muted);
          }}
        >
          <Icon name={live && muted ? "micOff" : "mic"} />
          {live && muted ? "Unmute" : "Mute"}
        </button>
        <form
          className="type-form"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            const text = typed.trim();
            if (!text || !live || !call.current) return;
            setTyped("");
            add("user", text);
            call.current.sendUserMessage(text);
          }}
        >
          <label className="sr-only" htmlFor="say">
            Type to {first}
          </label>
          <input id="say" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={500} placeholder={`Or type to ${first}`} />
          <button className="btn-send" type="submit" aria-label="Send" disabled={!live || !typed.trim()}>
            <Icon name="send" />
          </button>
        </form>
        <button type="button" className="btn-end" onClick={() => finish()}>
          End call
        </button>
      </div>
      <p className="voice-note">
        {live
          ? `Just talk${persona.multilingual ? " in any language" : ""}, and interrupt whenever you like. The call ends after 30 seconds of silence.`
          : stage === "ringing" && `Calling ${first}. Allow the microphone if your browser asks.`}
      </p>

      {stage === "more-time" && <MoreTime name={first} onSubmit={moreTime} onClose={() => finish()} />}
    </main>
  );
}
