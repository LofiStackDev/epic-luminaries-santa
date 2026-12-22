// Apply db/schema.sql. Idempotent. Usage: npm run migrate
import "./load-env";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "../src/lib/db";

async function main() {
  const dim = Number(process.env.EMBED_DIM || 768);
  const sql = readFileSync(join(__dirname, "..", "db", "schema.sql"), "utf8").replaceAll("__EMBED_DIM__", String(dim));
  const pool = db();
  await pool.query(sql);

  // pgvector >= 0.8: keep scanning the HNSW index until enough rows pass the
  // persona_id filter. This is what lets ONE shared index serve 1,000+
  // personas without per-persona indexes. Applies to new connections.
  try {
    await pool.query(`DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET hnsw.iterative_scan = relaxed_order', current_database()); END $$`);
  } catch (e) {
    console.warn("Could not set hnsw.iterative_scan (needs pgvector >= 0.8 and ALTER DATABASE rights):", (e as Error).message);
  }

  // Guard: the column dim must match EMBED_DIM, or every insert fails later.
  const { rows } = await pool.query(
    `SELECT atttypmod AS dim FROM pg_attribute
      WHERE attrelid = 'knowledge_chunks'::regclass AND attname = 'embedding'`,
  );
  if (rows[0]?.dim !== dim) {
    throw new Error(
      `knowledge_chunks.embedding is vector(${rows[0]?.dim}) but EMBED_DIM=${dim}. ` +
        `Changing models/dims needs a re-embed: DROP TABLE knowledge_chunks; then migrate + ingest again.`,
    );
  }
  console.log(`Schema applied (embedding dim ${dim}).`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
