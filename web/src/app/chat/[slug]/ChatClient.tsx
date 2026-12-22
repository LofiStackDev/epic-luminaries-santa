"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import Topbar from "@/components/Topbar";
import { firstName, type PersonaView } from "@/lib/appearance";
import { getTheme, type Phase } from "@/themes";
import Conversation from "./Conversation";
import Intro from "./Intro";
import { useChat, type Msg } from "./useChat";

// The call code touches browser APIs; load the voice UI on the client only.
const VoiceCall = dynamic(() => import("./VoiceCall"), { ssr: false });

export default function ChatClient({ persona }: { persona: PersonaView }) {
  const look = persona.appearance;
  const theme = getTheme(look.theme);
  const chat = useChat(persona);
  const [phase, setPhase] = useState<Phase>("intro");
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
  const callEnded = (transcript: Msg[], reason?: string) => {
    if (transcript.length) chat.addTranscript(transcript);
    // Nothing was said (blocked microphone, no answer): go back to where the
    // visitor was, and say why.
    setPhase(transcript.length || chat.started ? "chat" : "intro");
    setNotice(reason ?? `Your call with ${firstName(persona.name)} has ended. You can keep chatting here.`);
  };

  return (
    <div className="lum" data-theme={look.theme ?? "default"} data-phase={phase}>
      {theme && <theme.Backdrop phase={phase} />}
      <Topbar tag={look.tag}>{phase === "intro" && theme?.Music && <theme.Music />}</Topbar>
      {phase === "intro" && <Intro persona={persona} notice={notice} onAsk={ask} onCall={call} />}
      {phase === "chat" && <Conversation persona={persona} chat={chat} notice={notice} onAsk={ask} onCall={call} />}
      {phase === "call" && <VoiceCall persona={persona} earlier={chat.messages} onEnd={callEnded} />}
    </div>
  );
}
