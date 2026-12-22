// POST /api/wishlist
// Body: { email, feature, consent: true, source, website (honeypot) }
// Sends each entry to WISHLIST_WEBHOOK_URL (a Google Apps Script web app that writes to a Sheet; see README).
// Locally, without that variable, entries are written to data/wishlist.jsonl so the preview works.
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  // Bots fill the hidden "website" field; pretend success and drop it.
  if (body.website) return json({ ok: true });

  const email = String(body.email || "").trim().toLowerCase();
  if (!EMAIL.test(email)) return json({ error: "invalid_email" }, 400);
  if (body.consent !== true) return json({ error: "consent_required" }, 400);

  const entry = {
    time: new Date().toISOString(),
    email,
    feature: ["talk", "books", "memorial", "all"].includes(body.feature) ? body.feature : "",
    source: String(body.source || "santa").replace(/[^a-z0-9_-]/gi, "").slice(0, 30),
  };

  const webhook = process.env.WISHLIST_WEBHOOK_URL;
  if (webhook) {
    try {
      const res = await fetch(webhook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // the Apps Script expects the same shape the page sends it on static hosting
        body: JSON.stringify({ action: "wishlist", consent: true, ...entry, secret: process.env.WISHLIST_SECRET || "" }),
        redirect: "follow",
      });
      const out = await res.json().catch(() => null);
      if (!res.ok || !out?.ok) throw new Error(`webhook ${res.status}`);
      return json({ ok: true });
    } catch (err) {
      console.error("Wishlist: webhook failed", err.message);
      return json({ error: "save_failed" }, 502);
    }
  }

  if (process.env.VERCEL) {
    console.error("Wishlist: WISHLIST_WEBHOOK_URL is not set");
    return json({ error: "not_configured" }, 503);
  }

  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
  await mkdir(dir, { recursive: true });
  await appendFile(path.join(dir, "wishlist.jsonl"), JSON.stringify(entry) + "\n");
  return json({ ok: true, local: true });
}
