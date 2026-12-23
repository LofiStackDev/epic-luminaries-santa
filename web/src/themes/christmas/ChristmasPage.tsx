"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { callFailed, endNote, type CallEnd } from "@/app/chat/[slug]/callText";
import Conversation from "@/app/chat/[slug]/Conversation";
import { useChat, type Msg } from "@/app/chat/[slug]/useChat";
import { firstName, type PersonaView } from "@/lib/appearance";
import Bar from "./Bar";
import { CALLER_KEY } from "./caller";
import Farewell from "./Farewell";
import type { Film } from "./film";
import { christmasFonts } from "./fonts";
import Intro from "./Intro";
import "./base.css";
import "./film.css";

const loadCall = () => import("./Call");
const Call = dynamic(loadCall, { ssr: false });
const Music = dynamic(() => import("./Music"), { ssr: false });

type Phase = "intro" | "entering" | "call" | "chat" | "leaving";

/** A walk through the forest to a cabin, a call by the fire, then off to the wishlist. */
export default function ChristmasPage({ persona }: { persona: PersonaView }) {
  const look = persona.appearance;
  const first = firstName(persona.name);
  const router = useRouter();
  const chat = useChat(persona);
  const [phase, setPhase] = useState<Phase>("intro");
  const [inside, setInside] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [greeting, setGreeting] = useState<string>();
  const video = useRef<HTMLVideoElement>(null);
  const story = useRef<HTMLDivElement>(null);
  const door = useRef<HTMLElement>(null);
  const film = useRef<Film | null>(null);

  useEffect(() => {
    let left = false;
    import("./film")
      .then(({ createFilm }) => {
        if (left) return;
        film.current = createFilm(video.current!, { story: story.current!, end: door.current!, onInside: setInside });
      })
      .catch((e) => console.warn("Film:", e)); // the first picture stays
    return () => {
      left = true;
      film.current?.dispose();
      film.current = null;
    };
  }, [persona.hasVoice]);

  // Most visitors call: the code (0.7 MB) comes as they reach the door, so it is here by the time they
  // knock, but it doesn't take the connection or the page from the film on the way (its start-up
  // stalled the film for about 90 ms on a phone).
  useEffect(() => {
    if (inside && persona.hasVoice) loadCall().catch(() => {}); // tried again with the call
  }, [inside, persona.hasVoice]);

  // Only the walk scrolls. The call and the chat fill the screen.
  useEffect(() => {
    const walking = phase === "intro";
    film.current?.setScrolling(walking);
    document.documentElement.classList.toggle("xmas-locked", !walking);
    return () => document.documentElement.classList.remove("xmas-locked");
  }, [phase]);

  const meet = (name: string) => {
    const hello = name && look.hello ? look.hello.replaceAll("{name}", name) : undefined;
    setGreeting(hello);
    if (hello) chat.greet(name, hello);
    try {
      if (name) sessionStorage.setItem(CALLER_KEY, name);
    } catch {} // private mode
  };

  const call = async () => {
    setNotice(null);
    setPhase("entering");
    // Until the call connects it has the connection to itself.
    film.current?.holdDownload(true);
    await Promise.all([film.current?.playTo(1, 900), new Promise((r) => setTimeout(r, 650))]);
    setPhase("call");
  };
  const write = () => {
    setNotice(null);
    void film.current?.playTo(1, 900);
    setPhase("chat");
  };

  const callEnded = (transcript: Msg[], why: CallEnd) => {
    film.current?.holdDownload(false); // it may never have connected
    if (transcript.length) chat.addTranscript(transcript);
    if (callFailed(why)) {
      // Back to where the visitor was, with the reason. What was said is kept.
      setNotice(endNote(why, first));
      setPhase(transcript.length || chat.started ? "chat" : "intro");
      return;
    }
    setNotice(null);
    setPhase("leaving");
    void film.current?.playTo(0, 2800);
  };

  return (
    <div className={`xmas xmas-film ${christmasFonts}`} data-phase={phase} data-inside={inside}>
      <video ref={video} className="film-video" muted playsInline preload="auto" aria-hidden="true" tabIndex={-1} />
      <div className="veil" aria-hidden="true" />
      <Bar tag={look.tag} link="Meet all 45 luminaries">
        {phase === "intro" && <Music />}
      </Bar>

      <main className="walk" inert={phase !== "intro"}>
        <Intro
          persona={persona}
          notice={notice}
          story={story}
          door={door}
          away={phase !== "intro"}
          onCall={(name) => {
            meet(name);
            void call();
          }}
          onWrite={(name) => {
            meet(name);
            write();
          }}
        />
      </main>

      {phase === "call" && (
        <Call
          persona={persona}
          earlier={chat.earlier}
          greeting={chat.started ? undefined : greeting}
          onConnected={() => film.current?.holdDownload(false)}
          onEnd={callEnded}
        />
      )}
      {phase === "chat" && (
        // data-lenis-prevent: Lenis is stopped while the walk is hidden, and would otherwise swallow the
        // wheel here too, so the conversation couldn't be scrolled back
        <div className="lum chat-room" data-lenis-prevent>
          <Conversation
            persona={persona}
            chat={chat}
            notice={notice}
            onCall={call}
            onAsk={(text) => {
              setNotice(null);
              chat.send(text);
            }}
          />
        </div>
      )}
      {phase === "leaving" && (
        <Farewell first={first} line={look.farewell} onDone={() => router.push(`/wishlist?from=${persona.slug}`)} onStay={write} />
      )}
    </div>
  );
}
