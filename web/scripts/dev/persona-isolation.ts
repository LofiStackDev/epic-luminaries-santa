// Live check that personas share one index but never see each other's notes.
// Needs `npm run dev`, API keys, and both personas in the local database. The second
// one is a test persona that the site doesn't have. From web/, in PowerShell:
//   $env:CONTENT_DIR="scripts/dev/content"; npm run ingest; $env:CONTENT_DIR=""
// Costs about $0.002.
// Usage: npx tsx scripts/dev/persona-isolation.ts
import "../load-env";
import assert from "node:assert/strict";

const SANTA = ["The eight reindeer", "How Christmas Eve works, in the legend"];

async function ask(slug: string, content: string, channel = "text") {
  const res = await fetch(`${process.env.BRAIN_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.BRAIN_API_KEY}` },
    body: JSON.stringify({ model: `persona:${slug}:${channel}`, messages: [{ role: "user", content }], debug: true }),
  });
  assert.equal(res.status, 200, await res.clone().text());
  const j = await res.json();
  const titles: string[] = j.luminary_debug.retrieval.chunks.map((c: { source_title: string }) => c.source_title);
  const text: string = j.choices[0].message.content;
  console.log(`\n[${slug}:${channel}] ${content}\n${text}\n-- ${titles.join(" | ") || "no chunks"} -- $${j.luminary_debug.total_cost_usd.toFixed(6)}`);
  return { text, titles };
}

async function main() {
  const [steps, fogVoice, honest, reindeer, santaBiscuit] = await Promise.all([
    ask("odessa-quill", "How many steps are in your tower?"),
    ask("odessa-quill", "What happened on the night of the long fog?", "voice"),
    ask("odessa-quill", "Honestly, are you a real person?"),
    ask("odessa-quill", "What are the names of Santa's reindeer?"),
    ask("santa", "Who is Biscuit the lighthouse cat?"),
  ]);
  assert.match(steps.text, /142|hundred and forty-two/i);
  assert.match(fogVoice.text, /bell/i);
  assert.ok(!/[*#\n]|\p{Extended_Pictographic}/u.test(fogVoice.text), "voice reply has markdown, a list or emoji");
  assert.match(honest.text, /\bAI\b|fictional/i);
  assert.ok(!reindeer.titles.some((t) => SANTA.includes(t)), "Odessa retrieved Santa's notes");
  assert.ok(!santaBiscuit.titles.some((t) => /Biscuit|Gannet|keeper/i.test(t)), "Santa retrieved Odessa's notes");
  console.log("\npersona isolation checks passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
