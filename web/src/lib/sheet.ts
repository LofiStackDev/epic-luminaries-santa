// Copies callers' email addresses with their call summaries, and wishlist signups,
// to a Google Sheet, through the small script inside that sheet
// (scripts/google-sheet/Code.gs). One way: the database is the original, and
// changes made in the sheet are not read back.
import { db } from "./db";

const BATCH = 100;
const FEATURES: Record<string, string> = {
  talk: "Talk with great minds",
  books: "Read the holy books",
  memorial: "Memorial Corner",
  all: "All three",
};

/** `saved` and `wishlist` say how many rows of each kind the script took. */
export type SheetReply = { ok: boolean; saved?: number; wishlist?: number; sheet?: string; error?: string };

export async function postToSheet(url: string, data: { rows?: object[]; wishlist?: object[] }): Promise<SheetReply> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.text();
  // Google answers with an HTML page when the script is not reachable, often as 200.
  if (!res.ok || !body.startsWith("{")) throw new Error(`the sheet's script did not answer (HTTP ${res.status})`);
  const reply: SheetReply = JSON.parse(body);
  if (!reply.ok) throw new Error(`the sheet refused the rows: ${reply.error}`);
  return reply;
}

async function syncCalls(url: string): Promise<number> {
  let sent = 0;
  for (;;) {
    // Times travel as text: a JS Date would drop the microseconds and never match.
    const { rows } = await db().query(
      `SELECT x.call_id, x.email, x.summary, p.name, to_json(x.created_at) AS created, to_json(x.updated_at) AS updated
         FROM call_extensions x LEFT JOIN personas p ON p.id = x.persona_id
        WHERE x.sheet_synced_at IS NULL OR x.sheet_synced_at < x.updated_at
        ORDER BY x.created_at LIMIT ${BATCH}`,
    );
    if (!rows.length) return sent;
    await postToSheet(url, {
      rows: rows.map((r) => ({ callId: r.call_id, date: r.created, email: r.email, character: r.name, summary: r.summary, updated: r.updated })),
    });
    await db().query(
      `UPDATE call_extensions x SET sheet_synced_at = s.updated
         FROM unnest($1::uuid[], $2::timestamptz[]) AS s(id, updated) WHERE x.call_id = s.id`,
      [rows.map((r) => r.call_id), rows.map((r) => r.updated)],
    );
    sent += rows.length;
  }
}

async function syncWishlist(url: string): Promise<number> {
  let sent = 0;
  for (;;) {
    const { rows } = await db().query(
      `SELECT w.email, w.feature, COALESCE(p.name, w.source) AS source, to_json(w.created_at) AS created, to_json(w.updated_at) AS updated
         FROM wishlist_signups w LEFT JOIN personas p ON p.slug = w.source
        WHERE w.sheet_synced_at IS NULL OR w.sheet_synced_at < w.updated_at
        ORDER BY w.created_at LIMIT ${BATCH}`,
    );
    if (!rows.length) return sent;
    const reply = await postToSheet(url, {
      wishlist: rows.map((r) => ({ email: r.email, date: r.created, feature: FEATURES[r.feature] ?? "", source: r.source, updated: r.updated })),
    });
    if (reply.wishlist !== rows.length) throw new Error("the sheet's script is an older version without the wishlist");
    await db().query(
      `UPDATE wishlist_signups w SET sheet_synced_at = s.updated
         FROM unnest($1::text[], $2::timestamptz[]) AS s(email, updated) WHERE w.email = s.email`,
      [rows.map((r) => r.email), rows.map((r) => r.updated)],
    );
    sent += rows.length;
  }
}

/**
 * Send every row the sheet doesn't have yet, or has in an older version. A failed
 * copy is therefore sent again with the next one. Trouble with one kind of row
 * doesn't hold up the other. Returns how many were sent.
 */
export async function syncSheet(): Promise<number> {
  const url = process.env.SHEET_WEBHOOK_URL;
  if (!url) return 0;
  const [calls, wishlist] = await Promise.allSettled([syncCalls(url), syncWishlist(url)]);
  if (calls.status === "rejected") throw calls.reason;
  if (wishlist.status === "rejected") throw wishlist.reason;
  return calls.value + wishlist.value;
}

/** For use after a reply: a sheet problem must never disturb a call or a signup. */
export const syncSheetQuietly = () =>
  syncSheet().then(
    () => {},
    (e: Error) => console.error("[sheet] copy to the Google Sheet failed, will retry with the next one:", e.message),
  );
