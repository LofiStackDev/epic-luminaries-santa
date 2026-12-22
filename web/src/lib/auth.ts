import { createHash, timingSafeEqual } from "node:crypto";

const h = (s: string) => createHash("sha256").update(s).digest();

/** Constant-time check of "Authorization: Bearer <BRAIN_API_KEY>". */
export function checkBrainAuth(req: Request): boolean {
  const expected = process.env.BRAIN_API_KEY;
  if (!expected || expected === "change-me") return false;
  const got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  return timingSafeEqual(h(got), h(expected));
}

// Tiny in-memory per-IP limiter for the public chat route. Per server instance
// only (fine for a prototype; use Upstash/Redis or Vercel Firewall in prod).
const hits = new Map<string, number[]>();
export function rateLimited(req: Request, perMinute: number): boolean {
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 10_000) hits.clear();
  return recent.length > perMinute;
}
