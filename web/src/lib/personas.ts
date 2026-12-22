import type { Appearance } from "./appearance";
import { db } from "./db";

export type Persona = {
  id: string;
  slug: string;
  name: string;
  era: string | null;
  language: string;
  system_prompt: string;
  greeting: string;
  suggested_questions: string[];
  voice_id: string | null;
  tts_model: string | null;
  voice_agent_id: string | null;
  appearance: Appearance;
};

// Small in-process cache: persona rows change rarely and the brain reads one
// on every request. 60 s keeps edits visible quickly.
const cache = new Map<string, { at: number; p: Persona | null }>();
const TTL_MS = 60_000;

export async function getPersona(slug: string): Promise<Persona | null> {
  const hit = cache.get(slug);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.p;
  const { rows } = await db().query<Persona>(
    `SELECT id, slug, name, era, language, system_prompt, greeting,
            suggested_questions, voice_id, tts_model, voice_agent_id, appearance
       FROM personas WHERE slug = $1`,
    [slug],
  );
  const p = rows[0] ?? null;
  cache.set(slug, { at: Date.now(), p });
  return p;
}

export async function listPersonas(): Promise<Pick<Persona, "slug" | "name" | "era" | "appearance">[]> {
  const { rows } = await db().query(`SELECT slug, name, era, appearance FROM personas ORDER BY name`);
  return rows;
}
