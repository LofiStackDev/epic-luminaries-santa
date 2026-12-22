// List the ElevenLabs voices this account can see. Free: uses no credits.
//   npx tsx scripts/dev/list-voices.ts
import "../load-env";

type Voice = {
  voice_id: string;
  name: string;
  category: string;
  description?: string | null;
  labels?: Record<string, string>;
};

async function main() {
  const key = process.env.ELEVEN_API_KEY;
  if (!key) throw new Error("ELEVEN_API_KEY is empty in web/.env.local");
  const res = await fetch("https://api.elevenlabs.io/v2/voices?page_size=100", { headers: { "xi-api-key": key } });
  if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}: ${(await res.text()).slice(0, 400)}`);
  const { voices } = (await res.json()) as { voices: Voice[] };
  for (const v of voices) {
    const l = v.labels ?? {};
    console.log([v.voice_id, v.category, v.name, l.gender, l.age, l.accent, l.descriptive, l.use_case].join(" | "));
  }
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
