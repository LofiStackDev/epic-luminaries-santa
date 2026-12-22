// Design an original ElevenLabs voice for a persona from the `voice_design`
// block in its persona.json. Never clones a real person.
//
//   npm run voice -- santa <voice_id>   uses a voice you already have
//
// Creating voices over the API needs a paid ElevenLabs plan:
//
//   npm run voice -- santa      makes 3 previews to listen to
//   npm run voice -- santa 2    saves preview 2 and writes its voice_id to persona.json
//
// Then run `npm run ingest` to copy the voice_id into the database.
// Cost: the first command uses about 1 credit per character of sample_text.
import "./load-env";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const API = "https://api.elevenlabs.io/v1/text-to-voice";
const CONTENT_DIR = resolve(process.env.CONTENT_DIR || join(__dirname, "..", "..", "content"));

type Preview = { generated_voice_id: string; audio_base_64: string; media_type: string };

async function post<T>(url: string, body: object): Promise<T> {
  const key = process.env.ELEVEN_API_KEY;
  if (!key) throw new Error("ELEVEN_API_KEY is empty in web/.env.local");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "xi-api-key": key },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 400);
    if (detail.includes("feature_not_available")) {
      throw new Error(
        "This ElevenLabs plan cannot create voices over the API. Design the voice on elevenlabs.io " +
          "with the voice_design text from persona.json, then run: npm run voice -- <slug> <voice_id>",
      );
    }
    throw new Error(`ElevenLabs HTTP ${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

async function main() {
  const [slug, pick] = process.argv.slice(2);
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error("Usage: npm run voice -- <slug> [preview number or voice_id]");
  const file = join(CONTENT_DIR, slug, "persona.json");
  if (!existsSync(file)) throw new Error(`No such file: ${file}`);
  const persona = JSON.parse(readFileSync(file, "utf8"));
  const design: { description: string; sample_text: string } | undefined = persona.voice_design;
  if (!design?.description || !design.sample_text) {
    throw new Error(`${file} needs voice_design: { description, sample_text }`);
  }
  const save = (voiceId: string) => {
    persona.voice_id = voiceId;
    writeFileSync(file, JSON.stringify(persona, null, 2) + "\n");
    console.log(`Saved voice ${voiceId} to ${file}. Now run: npm run ingest -- ${slug}`);
  };
  if (pick && /^[A-Za-z0-9]{20}$/.test(pick)) return save(pick);

  const outDir = join(__dirname, "..", ".voice-previews", slug);
  const idsFile = join(outDir, "previews.json");

  if (!pick) {
    const n = design.sample_text.length;
    if (n < 100 || n > 1000) throw new Error(`sample_text must be 100-1000 characters, got ${n}`);
    const { previews } = await post<{ previews: Preview[] }>(`${API}/design`, {
      voice_description: design.description,
      text: design.sample_text,
    });
    mkdirSync(outDir, { recursive: true });
    previews.forEach((p, i) => {
      const ext = p.media_type.includes("wav") ? "wav" : "mp3";
      const audio = join(outDir, `${i + 1}.${ext}`);
      writeFileSync(audio, Buffer.from(p.audio_base_64, "base64"));
      console.log(`${i + 1}: ${audio}`);
    });
    writeFileSync(idsFile, JSON.stringify(previews.map((p) => p.generated_voice_id)));
    console.log(`\nListen, then save one: npm run voice -- ${slug} <number>`);
    return;
  }

  if (!existsSync(idsFile)) throw new Error(`No previews yet. Run: npm run voice -- ${slug}`);
  const id = (JSON.parse(readFileSync(idsFile, "utf8")) as string[])[Number(pick) - 1];
  if (!id) throw new Error(`No preview ${pick}`);
  const { voice_id } = await post<{ voice_id: string }>(API, {
    voice_name: `${persona.name} (Epic Luminaries)`,
    voice_description: design.description,
    generated_voice_id: id,
  });
  save(voice_id);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
