"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import Topbar from "@/components/Topbar";
import { firstName, type PersonaView } from "@/lib/appearance";
import { callFailed, endNote, type CallEnd } from "./callText";
import Conversation from "./Conversation";
import Intro from "./Intro";
import { useChat, type Msg } from "./useChat";

// The call code touches browser APIs; load the voice UI on the client only.
const VoiceCall = dynamic(() => import("./VoiceCall"), { ssr: false });

/** The default look, for every persona without a theme of its own. */
export default function ChatClient({ persona }: { persona: PersonaView }) {
  const chat = useChat(persona);
  const [phase, setPhase] = useState<"intro" | "chat" | "call">("intro");
  const [notice, setNotice] = useState<string | null>(null);

  const ask = (text: string) => {
    if (!text.trim()) return;
    setNotice(null);
    setPhase("chat");
    chat.send(text);
  };
  const call = () => {
    setNotice(null);
    setPhase("call");
  };
  const callEnded = (transcript: Msg[], why: CallEnd) => {
    if (transcript.length) chat.addTranscript(transcript);
    // Nothing was said (blocked microphone, no answer): go back to where the
    // visitor was, and say why.
    setPhase(transcript.length || chat.started || !callFailed(why) ? "chat" : "intro");
    setNotice(endNote(why, firstName(persona.name)));
  };

  return (
    <div className="lum" data-phase={phase}>
      <Topbar tag={persona.appearance.tag} />
      {phase === "intro" && <Intro persona={persona} notice={notice} onAsk={ask} onCall={call} />}
      {phase === "chat" && <Conversation persona={persona} chat={chat} notice={notice} onAsk={ask} onCall={call} />}
      {phase === "call" && <VoiceCall persona={persona} earlier={chat.messages} onEnd={callEnded} />}
    </div>
  );
}
