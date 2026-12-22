// POST /api/wishlist  { email, feature, consent: true, source, website }
// Saves a wishlist signup. The answer is the same for an address that is already
// on the list, so nobody can use this to find out who signed up.
import { after } from "next/server";
import { rateLimited } from "@/lib/auth";
import { db } from "@/lib/db";
import { syncSheetQuietly } from "@/lib/sheet";
import { EMAIL_RE } from "@/lib/voice/limits";

const FEATURES = ["talk", "books", "memorial", "all"];
const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(req: Request) {
  if (rateLimited(req, "wishlist", 6)) return fail(429, "That was a lot of letters. Please wait a minute and try again.");
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Please enter a valid email address.");
  if (body.website) return Response.json({ ok: true }); // the hidden field: a bot

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_RE.test(email)) return fail(400, "Please enter a valid email address.");
  if (body.consent !== true) return fail(400, "Please tick the box to join.");
  const feature = FEATURES.includes(body.feature) ? body.feature : null;
  const source = typeof body.source === "string" && /^[a-z0-9-]{1,63}$/.test(body.source) ? body.source : null;

  try {
    await db().query(
      `INSERT INTO wishlist_signups (email, feature, source) VALUES ($1,$2,$3)
       ON CONFLICT (email) DO UPDATE SET feature = EXCLUDED.feature, updated_at = now()
         WHERE EXCLUDED.feature IS NOT NULL AND EXCLUDED.feature IS DISTINCT FROM wishlist_signups.feature`,
      [email, feature, source],
    );
  } catch (e) {
    console.error("[wishlist] not saved:", (e as Error).message);
    return fail(503, "Sorry, we couldn't save that just now. Please try again in a moment.");
  }
  after(syncSheetQuietly);
  return Response.json({ ok: true }, { status: 201 });
}
