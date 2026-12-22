import { Pool } from "pg";

// One pool per server process (reused across hot reloads in dev).
const g = globalThis as unknown as { __pgPool?: Pool };

export function db(): Pool {
  if (!g.__pgPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Missing env var DATABASE_URL");
    const needsSsl = /sslmode=require/.test(url) || /supabase\.(co|com)/.test(url);
    g.__pgPool = new Pool({
      connectionString: url,
      max: Number(process.env.PG_POOL_MAX || 5),
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
    // hnsw.iterative_scan is set at the database level by `npm run migrate`.
  }
  return g.__pgPool;
}

// pgvector literal: '[0.1,0.2,...]'
export const toVector = (v: number[]) => `[${v.join(",")}]`;
