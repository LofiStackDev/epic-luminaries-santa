"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { clock, STATE_LABEL, type CallEnd } from "@/app/chat/[slug]/callText";
import MoreTime from "@/app/chat/[slug]/MoreTime";
import { useCall } from "@/app/chat/[slug]/useCall";
import type { Msg } from "@/app/chat/[slug]/useChat";
import Icon from "@/components/Icon";
import Portrait from "@/components/Portrait";
import { firstName, type PersonaView } from "@/lib/appearance";

type Props = {
  persona: PersonaView;
  earlier: Msg[];
  greeting?: string;
  onConnected: () => void;
  onEnd: (transcript: Msg[], why: CallEnd) => void;
};

export default function Call({ persona, earlier, greeting, onConnected, onEnd }: Props) {
  const call = useCall({ persona, earlier, greeting, onEnd });
  const [typed, setTyped] = useState("");
  const first = firstName(persona.name);
  const connected = useEffectEvent(onConnected);
  useEffect(() => {
    if (call.live) connected();
  }, [call.live]);
  // The clips wait for the call to connect: while it rings they would only slow it down.
  const met = call.live || !!call.theirs;
  const low = call.live && call.left <= 20;

  return (
    // data-lenis-prevent: the captions scroll; Lenis, stopped during the call, would swallow the wheel
    <main
      className={`call${low ? " low" : ""}`}
      data-live={call.state}
      aria-label={`Call with ${persona.name}`}
      data-lenis-prevent
    >
      <div className="orb-stage">
        <svg className="timer-ring" viewBox="0 0 100 100" aria-hidden="true">
          <circle className="ring-track" cx="50" cy="50" r="48" />
          <circle
            className="ring-fill"
            cx="50"
            cy="50"
            r="48"
            pathLength="100"
            style={{ strokeDashoffset: call.live ? 100 - (call.left / call.total) * 100 : 0 }}
          />
        </svg>
        <Portrait name={persona.name} media={persona.appearance.media} mode={met ? "live" : "still"} talking={call.talking} className="orb" />
        <svg className="bow" viewBox="0 0 120 60" aria-hidden="true">
          <path d="M60 30 C 40 6, 8 4, 6 22 C 4 38, 34 40, 60 30 Z" fill="#c8102e" />
          <path d="M60 30 C 80 6, 112 4, 114 22 C 116 38, 86 40, 60 30 Z" fill="#c8102e" />
          <path d="M60 30 C 48 34, 40 50, 34 58 L 46 56 L 52 46 Z" fill="#a10c24" />
          <path d="M60 30 C 72 34, 80 50, 86 58 L 74 56 L 68 46 Z" fill="#a10c24" />
          <circle cx="60" cy="30" r="9" fill="#e2223f" />
          <path d="M14 20 C 26 14, 42 18, 54 28" stroke="#ff8a96" strokeWidth="2" fill="none" opacity=".6" />
        </svg>
      </div>

      <p className="call-meta">
        <span className="state" role="status">
          {STATE_LABEL[call.state]}
        </span>
        {call.live && (
          <span className="timer" aria-label="Time left">
            {clock(Math.ceil(call.left))}
          </span>
        )}
      </p>

      <div className="captions" aria-live="polite">
        <p className="cap-santa" dir="auto" data-long={(call.theirs?.length ?? 0) > 150}>
          {call.theirs}
        </p>
        <p className="cap-you" dir="auto">{call.yours}</p>
      </div>

      <div className="controls">
        <button
          type="button"
          className={`btn btn-mic ${call.muted ? "btn-quiet" : "btn-primary"}`}
          disabled={!call.live}
          onClick={call.toggleMute}
        >
          <Icon name={call.muted ? "micOff" : "mic"} />
          <span>{call.muted ? "Unmute" : "Mute"}</span>
        </button>
        <form
          className="type-form"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            if (call.say(typed)) setTyped("");
          }}
        >
          <label className="sr-only" htmlFor="say">
            Type to {first}
          </label>
          <input id="say" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={500} placeholder={`Or type to ${first}`} />
          <button className="send" type="submit" aria-label="Send" disabled={!call.live || !typed.trim()}>
            <Icon name="send" />
          </button>
        </form>
        <button type="button" className="btn btn-quiet btn-end" onClick={call.hangUp}>
          End call
        </button>
      </div>
      <p className="voice-note">
        {call.live
          ? `Just talk${persona.multilingual ? " in any language" : ""}, and interrupt whenever you like. The call ends after 30 seconds of silence.`
          : call.stage === "ringing" && `Calling ${first}. Allow the microphone if your browser asks.`}
      </p>

      {call.stage === "more-time" && <MoreTime name={first} onSubmit={call.moreTime} onClose={call.hangUp} />}
    </main>
  );
}
