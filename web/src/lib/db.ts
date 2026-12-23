import { Pool } from "pg";

// One pool per server process (reused across hot reloads in dev).
const g = globalThis as unknown as { __pgPool?: Pool };

export function db(): Pool {
  if (!g.__pgPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Missing env var DATABASE_URL");
    g.__pgPool = new Pool({
      // pg already checks the certificate in full for these modes, but warns on every
      // start that it won't in its next major version. Asking for it keeps it that way.
      connectionString: url.replace(/([?&]sslmode=)(?:prefer|require|verify-ca)(?=&|$)/, "$1verify-full"),
      max: Number(process.env.PG_POOL_MAX || 5),
      // Only used when the address has no sslmode of its own.
      ssl: /supabase\.(co|com)/.test(url) ? { rejectUnauthorized: false } : undefined,
    });
    // hnsw.iterative_scan is set at the database level by `npm run migrate`.
  }
  return g.__pgPool;
}

// pgvector literal: '[0.1,0.2,...]'
export const toVector = (v: number[]) => `[${v.join(",")}]`;
