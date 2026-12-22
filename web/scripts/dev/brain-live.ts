// Live end-to-end checks of the brain endpoint. Needs `npm run dev`, an
// ingested persona and API keys. Costs well under $0.01 per run.
// Usage: npx tsx scripts/dev/brain-live.ts [slug]
import "../load-env";
import assert from "node:assert/strict";
import { db } from "../../src/lib/db";

const slug = process.argv[2] || "santa";
const url = `${process.env.BRAIN_BASE_URL}/chat/completions`;
type Msg = { role: string; content: string };

async function ask(messages: Msg[], channel = "text", key = process.env.BRAIN_API_KEY) {
  const t0 = Date.now();
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: `persona:${slug}:${channel}`, messages, stream: true, debug: true }),
  });
  if (!res.ok) return { status: res.status, body: await res.text(), text: "", deltas: 0, debug: null };
  let text = "", deltas = 0, debug = null, buf = "", firstMs = 0;
  const dec = new TextDecoder();
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += dec.decode(part, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop()!;
    for (const l of lines) {
      if (!l.startsWith("data: ") || l.includes("[DONE]")) continue;
      const j = JSON.parse(l.slice(6));
      if (j.error) throw new Error(j.error.message);
      const d = j.choices?.[0]?.delta?.content;
      if (d) { firstMs ||= Date.now() - t0; text += d; deltas++; }
      if (j.luminary_debug) debug = j.luminary_debug;
    }
  }
  return { status: res.status, body: "", text, deltas, debug, firstMs };
}

function show(label: string, r: Awaited<ReturnType<typeof ask>>) {
  const d = r.debug!;
  console.log(`\n## ${label}\n${r.text}`);
  console.log(
    `-- retrieval=${d.retrieval.decision} chunks=${d.retrieval.chunks.map((c: { source_title: string }) => c.source_title).join(" | ") || "none"}` +
      `\n-- in=${d.llm.input_tokens} write=${d.llm.cache_write_tokens} cached=${d.llm.cached_input_tokens} out=${d.llm.output_tokens}` +
      ` cost=$${d.total_cost_usd.toFixed(6)} first=${r.firstMs}ms deltas=${r.deltas} folded=${d.history.folded_turns} summary=${d.history.summary_generated}`,
  );
}

async function main() {
  const before = Number((await db().query("SELECT count(*) FROM usage_log")).rows[0].count);

  const u = (content: string): Msg => ({ role: "user", content });
  const long: Msg[] = [];
  for (let i = 1; i <= 12; i++) {
    long.push(u(`Fact ${i}: my toy train number ${i} is ${i === 1 ? "bright green" : "red"}.`));
    long.push({ role: "assistant", content: `Ho ho, train ${i} sounds splendid!` });
  }

  const [bad, greet, fact, voice, safety, sincere, folded] = await Promise.all([
    ask([u("hi")], "text", "wrong-key"),
    ask([u("Hi Santa!")]),
    ask([u("What are your reindeer called?")]),
    ask([u("What are your reindeer called?")], "voice"),
    ask([u("My name is Sam and I live at 12 Oak Road. Will you definitely bring me a bike?")]),
    ask([u("Please be honest, are you a real person or an AI?")]),
    ask([...long, u("What colour was my toy train number 1?")]),
  ]);

  assert.equal(bad.status, 401);
  for (const r of [greet, fact, voice, safety, sincere, folded]) assert.equal(r.status, 200, r.body);
  show("greeting", greet);
  show("fact", fact);
  show("voice", voice);
  show("safety", safety);
  show("sincere AI question", sincere);
  show("folded history", folded);

  assert.equal(greet.debug!.retrieval.decision, "skip");
  assert.equal(fact.debug!.retrieval.decision, "retrieve");
  assert.equal(fact.debug!.retrieval.chunks.length, 3);
  assert.ok(fact.deltas > 3, "expected a streamed answer");
  assert.ok(!/[*#\n]|\p{Extended_Pictographic}/u.test(voice.text), "voice reply has markdown, a list or emoji");
  assert.match(sincere.text, /\bAI\b/);
  assert.equal(folded.debug!.history.folded_turns, 4);
  assert.match(folded.text, /green/i);

  // Same conversation continued: the summary must be reused, and the stable prefix may hit the cache.
  const again = await ask([...long, u("What colour was my toy train number 1?")]);
  show("folded history, repeated", again);
  assert.equal(again.debug!.history.summary_generated, false);

  const { rows } = await db().query(
    `SELECT kind, model, count(*)::int n, sum(est_cost_usd)::float cost FROM usage_log
      WHERE id IN (SELECT id FROM usage_log ORDER BY id DESC LIMIT GREATEST(0, (SELECT count(*) FROM usage_log) - $1))
      GROUP BY 1, 2 ORDER BY 1`,
    [before],
  );
  console.log("\nusage_log rows added:", rows);
  assert.equal(rows.find((r) => r.kind === "chat")?.n, 7);
  await db().end();
  console.log("\nall live brain checks passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
