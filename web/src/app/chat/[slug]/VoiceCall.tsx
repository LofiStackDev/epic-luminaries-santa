"use client";

import { RoomAudioRenderer, SessionProvider, useAgent, useSession, useSessionMessages, useTrackToggle } from "@livekit/components-react";
import { TokenSource, Track } from "livekit-client";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Icon from "@/components/Icon";
import Portrait from "@/components/Portrait";
import { firstName, type PersonaView } from "@/lib/appearance";
import type { Msg } from "./useChat";

// The voice worker listens on this topic (HISTORY_TOPIC in agent/agent.py).
const HISTORY_TOPIC = "luminary.history";
const HISTORY_MAX = 60; // messages
const HISTORY_CHARS = 1000; // per message; longer replies are rare

type Props = {
  persona: PersonaView;
  /** The conversation on this page so far, so the character still knows it. */
  earlier: Msg[];
  /** Runs once, with what was said and, if the call failed, why. */
  onEnd: (transcript: Msg[], reason?: string) => void;
};

/** A call that starts when this mounts and ends when it unmounts. */
export default function VoiceCall({ persona, earlier, onEnd }: Props) {
  // A new token source per call => a new room => a fresh agent dispatch.
  const tokenSource = useMemo(
    () => TokenSource.endpoint(`/api/voice/token?slug=${encodeURIComponent(persona.slug)}`, { method: "POST" }),
    [persona.slug],
  );
  // A hosted worker that has gone to sleep needs 10 to 20 seconds to wake up.
  const session = useSession(tokenSource, { agentConnectTimeoutMilliseconds: 45_000 });
  const agent = useAgent(session);
  const { messages, send } = useSessionMessages(session);
  const mic = useTrackToggle({ source: Track.Source.Microphone, room: session.room });
  const [typed, setTyped] = useState("");
  const mounted = useRef(false);
  const begun = useRef(false);
  const joined = useRef(false);
  const over = useRef(false);
  const briefed = useRef(false);
  const first = firstName(persona.name);

  const lines = messages.map((m): Msg => ({
    role: m.type === "userTranscript" || (m.type === "chatMessage" && m.from?.isLocal) ? "user" : "assistant",
    content: m.message,
  }));
  const lastBy = (role: Msg["role"]) => lines.findLast((l) => l.role === role)?.content;

  const finish = async (reason?: string) => {
    if (over.current) return;
    over.current = true;
    const said = lines.filter((l) => l.content.trim());
    await session.end().catch(() => {});
    onEnd(said, reason);
  };

  const start = useEffectEvent(async () => {
    try {
      // Get microphone permission before joining: the agent greets as soon as
      // the room opens, so a caller still reading the prompt would miss it.
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch {
      return finish(`${first} can't hear you. Allow the microphone for this site and call again, or type instead.`);
    }
    if (!mounted.current || over.current) return; // left while the prompt was open
    try {
      await session.start({ tracks: { microphone: { enabled: true } } });
    } catch (e) {
      finish(`The call didn't connect: ${(e as Error).message}`);
    }
  });
  const leave = useEffectEvent(() => {
    over.current = true;
    session.end().catch(() => {});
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

  // The agent closes the room after a long silence.
  const onConnection = useEffectEvent((state: string) => {
    if (state === "connected") joined.current = true;
    else if (state === "disconnected" && joined.current) finish();
  });
  useEffect(() => onConnection(session.connectionState), [session.connectionState]);
  const onAgentFailed = useEffectEvent(() => {
    finish(`${first} didn't pick up. The voice service may be offline; you can still type.`);
  });
  useEffect(() => {
    if (agent.state === "failed") onAgentFailed();
  }, [agent.state]);

  const live = agent.state === "listening" || agent.state === "thinking" || agent.state === "speaking";

  // Hand over the earlier conversation once, while the greeting plays. It goes
  // straight to the agent in this call and is not stored.
  const brief = useEffectEvent(() => {
    if (briefed.current) return;
    briefed.current = true;
    if (!earlier.some((m) => m.role === "user")) return;
    const history = earlier
      .filter((m) => !m.error && !m.pending && m.content.trim())
      .slice(-HISTORY_MAX)
      .map((m) => ({ role: m.role, content: m.content.slice(0, HISTORY_CHARS) }));
    session.room.localParticipant
      .sendText(JSON.stringify(history), { topic: HISTORY_TOPIC })
      .catch((e: Error) => console.warn("Could not pass on the earlier conversation:", e.message));
  });
  useEffect(() => {
    if (live) brief();
  }, [live]);

  const label = live ? { listening: "Listening", thinking: "Thinking", speaking: "Speaking" }[agent.state as "listening"] : "Ringing";

  return (
    <SessionProvider session={session}>
      <RoomAudioRenderer />
      <main className="call" data-live={live ? agent.state : "ringing"} aria-label={`Call with ${persona.name}`}>
        <div className="call-stage">
          <div className="portrait-ring">
            <Portrait
              name={persona.name}
              media={persona.appearance.media}
              mode="live"
              talking={agent.state === "speaking"}
              className="portrait-large"
            />
          </div>
          <p className="call-meta">
            <span className="state" role="status">
              {label}
            </span>
            {live && <Clock />}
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
            aria-pressed={live && !mic.enabled}
            disabled={!live || mic.pending}
            onClick={() => mic.toggle()}
          >
            <Icon name={live && !mic.enabled ? "micOff" : "mic"} />
            {live && !mic.enabled ? "Unmute" : "Mute"}
          </button>
          <form
            className="type-form"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              const text = typed.trim();
              if (!text || !live) return;
              setTyped("");
              send(text).catch(() => setTyped(text));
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
          {live ? `Just talk${persona.multilingual ? " in any language" : ""}, and interrupt whenever you like. The call ends after 30 seconds of silence.` : `Calling ${first}. This can take up to 30 seconds. Allow the microphone if your browser asks.`}
        </p>
      </main>
    </SessionProvider>
  );
}

function Clock() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const t = setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="timer" aria-label="Call length">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </span>
  );
}
