// A signed note that says which call this is. The page sends it back to ask for
// more time or to report the call's length, so neither can be made up.
import { createHmac, timingSafeEqual } from "node:crypto";

export type Ticket = { callId: string; slug: string; part: 1 | 2; at: number };

const TTL_MS = 30 * 60_000;

function sign(body: string) {
  const key = process.env.BRAIN_API_KEY;
  if (!key) throw new Error("Missing env var BRAIN_API_KEY");
  return createHmac("sha256", key).update(`call-ticket:${body}`).digest("base64url");
}

export function makeTicket(t: Ticket): string {
  const body = [t.callId, t.slug, t.part, t.at].join(".");
  return `${body}.${sign(body)}`;
}

export function readTicket(raw: unknown): Ticket | null {
  if (typeof raw !== "string" || raw.length > 300) return null;
  const cut = raw.lastIndexOf(".");
  const body = raw.slice(0, cut);
  const got = Buffer.from(raw.slice(cut + 1));
  const want = Buffer.from(sign(body));
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const [callId, slug, part, at] = body.split(".");
  if (Date.now() - Number(at) > TTL_MS) return null;
  return { callId, slug, part: part === "2" ? 2 : 1, at: Number(at) };
}
