"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import Portrait from "@/components/Portrait";
import { firstName, type PersonaView } from "@/lib/appearance";
import { clock, STATE_LABEL, type CallEnd } from "./callText";
import MoreTime from "./MoreTime";
import { useCall } from "./useCall";
import type { Msg } from "./useChat";

type Props = {
  persona: PersonaView;
  earlier: Msg[];
  onEnd: (transcript: Msg[], why: CallEnd) => void;
};

/** The call screen of the default look. */
export default function VoiceCall({ persona, earlier, onEnd }: Props) {
  const call = useCall({ persona, earlier, onEnd });
  const [typed, setTyped] = useState("");
  const first = firstName(persona.name);
  // The clips wait for the call to connect: while it rings they would only slow it down.
  const met = call.live || !!call.theirs;

  return (
    <main className="call" data-live={call.state} aria-label={`Call with ${persona.name}`}>
      <div className="call-stage">
        <div className="portrait-ring">
          <Portrait name={persona.name} media={persona.appearance.media} mode={met ? "live" : "still"} talking={call.talking} className="portrait-large" />
        </div>
        <p className="call-meta">
          <span className="state" role="status">
            {STATE_LABEL[call.state]}
          </span>
          {call.live && (
            <span className="timer" data-low={call.left <= 20} aria-label="Time left">
              {clock(Math.ceil(call.left))} left
            </span>
          )}
        </p>
      </div>

      <div className="captions" aria-live="polite">
        <div>
          <p className="caption-them" dir="auto">{call.theirs}</p>
          <p className="caption-you" dir="auto">{call.yours}</p>
        </div>
      </div>

      <div className="controls">
        <button type="button" className="btn-mic" aria-pressed={call.muted} disabled={!call.live} onClick={call.toggleMute}>
          <Icon name={call.muted ? "micOff" : "mic"} />
          {call.muted ? "Unmute" : "Mute"}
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
          <button className="btn-send" type="submit" aria-label="Send" disabled={!call.live || !typed.trim()}>
            <Icon name="send" />
          </button>
        </form>
        <button type="button" className="btn-end" onClick={call.hangUp}>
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
