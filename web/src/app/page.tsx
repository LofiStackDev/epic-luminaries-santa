import Link from "next/link";
import { Suspense } from "react";
import Portrait from "@/components/Portrait";
import Topbar from "@/components/Topbar";
import { listPersonas } from "@/lib/personas";

async function PersonaList() {
  const personas = await listPersonas();
  if (!personas.length) {
    return (
      <p className="lede">
        No personas yet. Run <code>npm run ingest</code>.
      </p>
    );
  }
  return (
    <ul className="lum-grid">
      {personas.map(({ slug, name, era, appearance: look }) => (
        <li key={slug} className="lum-tile" data-theme={look.theme ?? "default"}>
          <Link href={`/chat/${slug}`} className="lum-card">
            <Portrait name={name} media={look.media} mode="still" />
            <div className="lum-caption">
              <p className="lum-meta">{look.role ?? "Luminary"}</p>
              <p className="lum-name">{name}</p>
              <p className="lum-epithet">{look.epithet ?? era}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  return (
    <div className="lum" data-theme="default">
      <Topbar />
      <main className="home">
        <h1>
          Talk with a <em>luminary</em>
        </h1>
        <p className="lede">Pick someone to chat with, by text or voice.</p>
        <Suspense fallback={<p className="lede">Loading…</p>}>
          <PersonaList />
        </Suspense>
      </main>
    </div>
  );
}
