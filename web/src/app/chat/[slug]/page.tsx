import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getPersona } from "@/lib/personas";
import PersonaPage from "./PersonaPage";

async function ChatLoader({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await connection(); // personas are DB rows: always render at request time
  const p = await getPersona(slug);
  if (!p) notFound();
  return (
    <PersonaPage
      persona={{
        slug: p.slug,
        name: p.name,
        era: p.era,
        greeting: p.greeting,
        suggestedQuestions: p.suggested_questions,
        hasVoice: !!p.voice_id,
        multilingual: p.language === "multi",
        appearance: p.appearance,
      }}
    />
  );
}

export default function ChatPage({ params }: PageProps<"/chat/[slug]">) {
  return (
    <Suspense fallback={<div className="lum lum-loading">Loading…</div>}>
      <ChatLoader params={params} />
    </Suspense>
  );
}
