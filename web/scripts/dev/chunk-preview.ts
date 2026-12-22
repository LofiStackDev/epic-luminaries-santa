// Offline check of the chunker (no API calls). Usage: npx tsx scripts/dev/chunk-preview.ts [slug]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chunkMarkdown } from "../ingest";
const dir = join(__dirname, "..", "..", "..", "content", process.argv[2] || "santa");
let total = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
  const { title, chunks } = chunkMarkdown(readFileSync(join(dir, f), "utf8"), f);
  total += chunks.length;
  console.log(`${f} | ${title} | ~tokens per chunk: ${chunks.map((c) => Math.round(c.length / 4)).join(",")}`);
}
console.log("total chunks", total);
const c = chunkMarkdown(readFileSync(join(dir, readdirSync(dir).filter((f) => f.endsWith(".md"))[1]), "utf8"), "x").chunks[1];
console.log("---- sample chunk ----\n" + c);
