// Ingest personas from content/<slug>/: seed the persona row from
// persona.json, chunk every .md file, embed, and upsert chunks.
// Safe to re-run: unchanged chunks are not re-embedded, removed ones are deleted.
//
// Usage:  npm run ingest            (all personas in content/)
//         npm run ingest -- santa   (one persona)
import "./load-env";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Appearance } from "../src/lib/appearance";
import { db, toVector } from "../src/lib/db";
import { embedConfig } from "../src/lib/config";
import { embed, embedDocText } from "../src/lib/llm/gateway";
import { CONTENT_DIR, mediaUrls, syncMedia } from "./sync-media";

const TARGET_CHARS = 1400; // ~350 tokens at ~4 chars/token
const OVERLAP_CHARS = 200; // ~50 tokens
const EMBED_BATCH = 32;

type PersonaJson = {
  slug: string;
  name: string;
  era?: string;
  language?: string;
  system_prompt: string;
  greeting: string;
  suggested_questions?: string[];
  voice_id?: string;
  tts_model?: string;
  appearance?: Appearance;
};

type Chunk = { source_title: string; chunk_index: number; content: string; hash: string };

export function chunkMarkdown(md: string, fallbackTitle: string): { title: string; chunks: string[] } {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const h1 = lines.find((l) => /^#\s+/.test(l));
  const title = h1 ? h1.replace(/^#\s+/, "").trim() : fallbackTitle;

  // Paragraph blocks, each tagged with the section heading it sits under.
  const blocks: { heading: string; text: string }[] = [];
  let heading = "";
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n").trim();
    if (text) blocks.push({ heading, text });
    buf = [];
  };
  for (const line of lines) {
    if (/^#\s+/.test(line)) { flush(); continue; }
    if (/^#{2,6}\s+/.test(line)) { flush(); heading = line.replace(/^#{2,6}\s+/, "").trim(); continue; }
    if (!line.trim()) { flush(); continue; }
    buf.push(line);
  }
  flush();

  const chunks: string[] = [];
  let cur = "";
  let curHeading = "";
  const emit = () => {
    if (cur.trim()) chunks.push(cur.trim());
  };
  for (const b of blocks) {
    const piece = b.heading && b.heading !== curHeading ? `## ${b.heading}\n${b.text}` : b.text;
    if (cur && cur.length + piece.length + 2 > TARGET_CHARS) {
      emit();
      // Overlap: carry the tail of the previous chunk, cut at a sentence start.
      const tail = cur.slice(-OVERLAP_CHARS);
      const cut = tail.search(/(?<=[.!?])\s+[A-Z]/);
      const overlap = cut >= 0 ? tail.slice(cut).trim() : "";
      cur = overlap ? `${overlap}\n\n` : "";
      // Re-state the heading so the chunk stands alone.
      cur += b.heading ? `## ${b.heading}\n${b.text}` : b.text;
    } else {
      cur = cur ? `${cur}\n\n${piece}` : piece;
    }
    curHeading = b.heading;
  }
  emit();
  return { title, chunks };
}

async function ingestPersona(dir: string) {
  const pool = db();
  const p: PersonaJson = JSON.parse(readFileSync(join(dir, "persona.json"), "utf8"));
  if (!p.slug || !p.name || !p.system_prompt || !p.greeting) {
    throw new Error(`${dir}/persona.json needs slug, name, system_prompt, greeting`);
  }

  syncMedia(p.slug);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO personas (slug, name, era, language, system_prompt, greeting, suggested_questions, voice_id, tts_model, appearance)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (slug) DO UPDATE SET
       name = EXCLUDED.name, era = EXCLUDED.era, language = EXCLUDED.language,
       system_prompt = EXCLUDED.system_prompt, greeting = EXCLUDED.greeting,
       suggested_questions = EXCLUDED.suggested_questions,
       voice_id = EXCLUDED.voice_id, tts_model = EXCLUDED.tts_model,
       appearance = EXCLUDED.appearance
     RETURNING id`,
    [
      p.slug, p.name, p.era ?? null, p.language ?? "en", p.system_prompt, p.greeting,
      JSON.stringify(p.suggested_questions ?? []), p.voice_id ?? null, p.tts_model ?? null,
      JSON.stringify(mediaUrls(p.slug, p.appearance ?? {})),
    ],
  );
  const personaId = rows[0].id;

  // Build all chunks.
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".md")).sort();
  const all: Chunk[] = [];
  for (const f of files) {
    const { title, chunks } = chunkMarkdown(readFileSync(join(dir, f), "utf8"), f.replace(/\.md$/i, ""));
    chunks.forEach((content, i) =>
      all.push({
        source_title: title,
        chunk_index: i,
        content,
        hash: createHash("sha256").update(`${embedConfig().model}\n${title}\n${content}`).digest("hex"),
      }),
    );
  }

  // Skip chunks whose content (and therefore embedding) is unchanged.
  const existing = await pool.query<{ source_title: string; chunk_index: number; content_hash: string }>(
    `SELECT source_title, chunk_index, content_hash FROM knowledge_chunks WHERE persona_id = $1`,
    [personaId],
  );
  const have = new Map(existing.rows.map((r) => [`${r.source_title}#${r.chunk_index}`, r.content_hash]));
  const todo = all.filter((c) => have.get(`${c.source_title}#${c.chunk_index}`) !== c.hash);

  let embedTokens = 0;
  let embedCost = 0;
  for (let i = 0; i < todo.length; i += EMBED_BATCH) {
    const batch = todo.slice(i, i + EMBED_BATCH);
    const { vectors, tokens, costUsd } = await embed(batch.map((c) => embedDocText(c.source_title, c.content)));
    embedTokens += tokens;
    embedCost += costUsd;
    for (let j = 0; j < batch.length; j++) {
      const c = batch[j];
      await pool.query(
        `INSERT INTO knowledge_chunks (persona_id, source_title, chunk_index, content, content_hash, embedding)
         VALUES ($1,$2,$3,$4,$5,$6::vector)
         ON CONFLICT (persona_id, source_title, chunk_index) DO UPDATE SET
           content = EXCLUDED.content, content_hash = EXCLUDED.content_hash, embedding = EXCLUDED.embedding`,
        [personaId, c.source_title, c.chunk_index, c.content, c.hash, toVector(vectors[j])],
      );
    }
  }

  // Delete chunks that no longer exist in the content folder.
  const keep = all.map((c) => `${c.source_title}#${c.chunk_index}`);
  const del = await pool.query(
    `DELETE FROM knowledge_chunks
      WHERE persona_id = $1 AND NOT ((source_title || '#' || chunk_index) = ANY($2::text[]))`,
    [personaId, keep],
  );

  if (embedTokens) {
    await pool.query(
      `INSERT INTO usage_log (persona_id, channel, kind, model, input_tokens, est_cost_usd, meta)
       VALUES ($1, 'text', 'embed', $2, $3, $4, $5)`,
      [personaId, embedConfig().model, embedTokens, embedCost, JSON.stringify({ source: "ingest" })],
    );
  }

  console.log(
    `[${p.slug}] ${files.length} docs, ${all.length} chunks: ${todo.length} embedded, ` +
      `${all.length - todo.length} unchanged, ${del.rowCount} deleted. ` +
      `Embed tokens ${embedTokens}, est $${embedCost.toFixed(6)}`,
  );
}

async function main() {
  const only = process.argv[2];
  const slugs = only
    ? [only]
    : readdirSync(CONTENT_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(join(CONTENT_DIR, d.name, "persona.json")))
        .map((d) => d.name);
  if (!slugs.length) throw new Error(`No persona folders with persona.json in ${CONTENT_DIR}`);
  for (const s of slugs) await ingestPersona(join(CONTENT_DIR, s));
  await db().end();
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
