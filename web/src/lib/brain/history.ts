// History windowing + rolling summaries.
//
// The brain is stateless (clients send the whole conversation), so summaries
// are cached in Postgres keyed by a hash of the turns they cover. Older turns
// are folded in fixed blocks (HISTORY_FOLD_BLOCK turns at a time) instead of
// one turn at a time: the summary, and therefore the prompt prefix, then stays
// the same for several turns in a row, which keeps provider caching effective
// and means a summary LLM call happens at most once per block.
//
// Example with keep=8, block=4: 8-11 turns are kept verbatim; at 12 prior
// turns the oldest 4 are folded into the summary, at 16 the next 4, and so on.

import { createHash } from "node:crypto";
import { db } from "../db";
import { HISTORY_CHARS, HISTORY_MAX } from "../voice/limits";
import { completeChat, type ChatMessage, type ChatResult } from "../llm/gateway";

export type Turn = ChatMessage[]; // a user message plus the assistant reply(ies) that follow it

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeContent(content: any): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => (typeof p === "string" ? p : p?.type === "text" ? p.text : ""))
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

/** Keep only user/assistant text; drop client system prompts, tool calls and empties. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function cleanMessages(raw: any[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of raw ?? []) {
    if (m?.role !== "user" && m?.role !== "assistant") continue;
    const content = normalizeContent(m.content).trim();
    if (!content) continue;
    out.push({ role: m.role, content });
  }
  return out;
}

/** What was said on the page before this call. It comes from the browser, so cap it. */
export function earlierMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return cleanMessages(raw.slice(-HISTORY_MAX)).map((m) => ({ ...m, content: m.content.slice(0, HISTORY_CHARS) }));
}

export function toTurns(msgs: ChatMessage[]): Turn[] {
  const turns: Turn[] = [];
  for (const m of msgs) {
    if (m.role === "user" || !turns.length) turns.push([m]);
    else turns[turns.length - 1].push(m);
  }
  return turns;
}

export function foldCount(priorTurns: number, keep: number, block: number) {
  if (priorTurns < keep + block) return 0;
  return Math.floor((priorTurns - keep) / block) * block;
}

const key = (personaId: string, turns: Turn[]) =>
  createHash("sha256").update(personaId).update(JSON.stringify(turns)).digest("hex");

function transcript(turns: Turn[]) {
  return turns
    .flat()
    .map((m) => `${m.role === "user" ? "User" : "Character"}: ${m.content}`)
    .join("\n");
}

async function summarize(previous: string | null, turns: Turn[], maxTokens: number) {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "You maintain a running summary of a conversation between a user and an AI character. " +
        "Write at most 120 words, third person, plain prose. Keep: topics discussed, questions asked, " +
        "facts the user shared about themselves that matter for the chat (first names and preferences only; " +
        "drop any addresses, schools, phone numbers or other personal details), and any promises or open threads. " +
        "Output only the summary.",
    },
    {
      role: "user",
      content: `${previous ? `Existing summary:\n${previous}\n\n` : ""}New conversation to fold in:\n${transcript(turns)}`,
    },
  ];
  return completeChat(messages, maxTokens);
}

export type WindowResult = {
  summary: string | null;
  verbatim: ChatMessage[];
  foldedTurns: number;
  summaryCall: ChatResult | null; // set when a new summary was generated this request
};

export async function windowHistory(
  personaId: string,
  prior: ChatMessage[],
  keep: number,
  block: number,
  summaryMaxTokens: number,
): Promise<WindowResult> {
  const turns = toTurns(prior);
  const fold = foldCount(turns.length, keep, block);
  if (fold === 0) return { summary: null, verbatim: prior, foldedTurns: 0, summaryCall: null };

  const folded = turns.slice(0, fold);
  const verbatim = turns.slice(fold).flat();
  const k = key(personaId, folded);
  const pool = db();

  const hit = await pool.query<{ summary: string }>(`SELECT summary FROM conversation_summaries WHERE key = $1`, [k]);
  if (hit.rows[0]) return { summary: hit.rows[0].summary, verbatim, foldedTurns: fold, summaryCall: null };

  // Incremental: reuse the previous block's summary if we have it.
  let previous: string | null = null;
  let newTurns = folded;
  if (fold - block > 0) {
    const prevKey = key(personaId, turns.slice(0, fold - block));
    const prev = await pool.query<{ summary: string }>(`SELECT summary FROM conversation_summaries WHERE key = $1`, [prevKey]);
    if (prev.rows[0]) {
      previous = prev.rows[0].summary;
      newTurns = turns.slice(fold - block, fold);
    }
  }
  const { text, result } = await summarize(previous, newTurns, summaryMaxTokens);
  const summary = text.trim();
  await pool.query(
    `INSERT INTO conversation_summaries (key, persona_id, summary) VALUES ($1,$2,$3) ON CONFLICT (key) DO NOTHING`,
    [k, personaId, summary],
  );
  return { summary, verbatim, foldedTurns: fold, summaryCall: result };
}
