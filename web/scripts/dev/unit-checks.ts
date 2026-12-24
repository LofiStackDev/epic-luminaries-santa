// Offline unit checks for the retrieval gate, history folding, model parsing
// and cost math. No network or DB. Usage: npx tsx scripts/dev/unit-checks.ts
import assert from "node:assert/strict";
import { retrievalGate } from "../../src/lib/rag/retrieval";
import { foldCount, toTurns, cleanMessages } from "../../src/lib/brain/history";
import { parseModel } from "../../src/lib/brain/brain";
import { assemble, timeNote } from "../../src/lib/brain/prompt";
import type { Persona } from "../../src/lib/personas";
import { estimateCost, parseUsage } from "../../src/lib/llm/cost";

const skip = ["hi", "Hi Santa!", "hello there santa", "thank you so much!", "thanks santa", "ok", "lol", "bye!", "Merry Christmas!", "how are you?", "Ho ho ho!", "cool"];
const keep = ["What are your reindeer called?", "hi santa, what are your reindeer called?", "Who was St Nicholas?", "tell me a story", "cookies?", "How do you visit every home in one night?", "reindeer names", "thanks! how do elves make toys?",
  "তোমার হরিণদের নাম কী?", "¿Cómo se llaman tus renos?", "你的驯鹿叫什么名字？", "ما أسماء غزلانك؟"];
for (const s of skip) assert.equal(retrievalGate(s).retrieve, false, `should skip: ${s} (${retrievalGate(s).reason})`);
for (const s of keep) assert.equal(retrievalGate(s).retrieve, true, `should retrieve: ${s} (${retrievalGate(s).reason})`);

assert.deepEqual([0, 7, 8, 11, 12, 15, 16, 20].map((n) => foldCount(n, 8, 4)), [0, 0, 0, 0, 4, 4, 8, 12]);
const msgs = cleanMessages([
  { role: "system", content: "x" },
  { role: "user", content: "a" },
  { role: "assistant", content: [{ type: "text", text: "b" }] },
  { role: "user", content: "c" },
]);
assert.equal(msgs.length, 3);
assert.equal(toTurns(msgs).length, 2);

assert.deepEqual(parseModel("persona:santa:voice"), { slug: "santa", channel: "voice" });
assert.throws(() => parseModel("gpt-4o"));
assert.throws(() => parseModel("persona:../x:text"));

// Usage shapes: DeepSeek-style, then OpenAI-style
assert.deepEqual(
  parseUsage({ prompt_tokens: 1000, completion_tokens: 50, prompt_cache_hit_tokens: 800, prompt_cache_miss_tokens: 200 }),
  { inputTokens: 200, cachedInputTokens: 800, cacheWriteTokens: 0, outputTokens: 50 },
);
assert.deepEqual(
  parseUsage({ prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 600, cache_write_tokens: 300 } }),
  { inputTokens: 400, cachedInputTokens: 600, cacheWriteTokens: 300, outputTokens: 50 },
);
const pricing = {
  input: 0.3, cached_input: 0.006, output: 1.2,
  offpeak: { input: 0.15, cached_input: 0.003, output: 0.6 },
  peak_hours_utc: [[1, 4], [6, 10]] as [number, number][],
  peak_weekdays_only: true,
};
const u = { inputTokens: 1_000_000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };
assert.equal(estimateCost(pricing, u, new Date("2026-12-21T07:00:00Z")).usd, 0.3); // Monday 07:00 UTC = peak
assert.equal(estimateCost(pricing, u, new Date("2026-12-21T12:00:00Z")).usd, 0.15); // off-peak
assert.equal(estimateCost(pricing, u, new Date("2026-12-20T07:00:00Z")).usd, 0.15); // Sunday = off-peak
// Cache writes replace the input rate for those tokens; they are not added on top.
assert.equal(
  estimateCost({ input: 0.1, cached_input: 0.01, cache_write: 0.125, output: 0.5 }, { ...u, cacheWriteTokens: 1_000_000 }).usd,
  0.125,
);

// The end of a call: nothing while there is time, then the warning, then only goodbye.
assert.equal(timeNote({ seconds: 90, more: true }), "");
assert.match(timeNote({ seconds: 35, more: true }), /nearly up.*note on their screen/);
assert.match(timeNote({ seconds: 35, more: false }), /nearly up.*say goodbye/);
assert.match(timeNote({ seconds: 12, more: true }), /at most eight words/);
const ask = (userMessage: string | null, seconds?: number) =>
  assemble({
    persona: { system_prompt: "p" } as Persona, channel: "voice", summary: null, history: [{ role: "user", content: "¿Qué tal?" }], chunks: [],
    userMessage, timeLeft: seconds === undefined ? null : { seconds, more: true },
  }).at(-1)!.content;
assert.doesNotMatch(ask("hi"), /call ends/);
assert.match(ask("hi", 30), /<user_message>\nhi\n[^]*call ends/);
assert.match(ask("Hola"), /these words: "Hola"/);
assert.match(ask("Ok, ok!"), /these words: "¿Qué tal\?"/);
assert.match(ask("Hohoho hahaha hmm"), /these words: "¿Qué tal\?"/);
const started = Date.now();
for (const w of ["ho", "ha", "hm", "h", "ok"]) ask(w.repeat(2000) + "x"); // must not take forever
assert.ok(Date.now() - started < 200);
assert.match(ask(null, 28), /caller is quiet[^]*note on their screen[^]*last words were: "¿Qué tal\?"/);
console.log("all unit checks passed");
