// Copies callers' email addresses and call summaries to a Google Sheet, through
// the small script inside that sheet (scripts/google-sheet/Code.gs). One way: the
// database is the original, and changes made in the sheet are not read back.
import { db } from "../db";

const BATCH = 100;

export type SheetReply = { ok: boolean; saved?: number; sheet?: string; error?: string };

export async function postToSheet(url: string, rows: object[]): Promise<SheetReply> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rows }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.text();
  // Google answers with an HTML page when the script is not reachable, often as 200.
  if (!res.ok || !body.startsWith("{")) throw new Error(`the sheet's script did not answer (HTTP ${res.status})`);
  const reply: SheetReply = JSON.parse(body);
  if (!reply.ok) throw new Error(`the sheet refused the rows: ${reply.error}`);
  return reply;
}

/**
 * Send every row the sheet doesn't have yet, or has in an older version. A failed
 * copy is therefore sent again with the next one. Returns how many were sent.
 */
export async function syncSheet(): Promise<number> {
  const url = process.env.SHEET_WEBHOOK_URL;
  if (!url) return 0;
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
    await postToSheet(
      url,
      rows.map((r) => ({ callId: r.call_id, date: r.created, email: r.email, character: r.name, summary: r.summary, updated: r.updated })),
    );
    await db().query(
      `UPDATE call_extensions x SET sheet_synced_at = s.updated
         FROM unnest($1::uuid[], $2::timestamptz[]) AS s(id, updated) WHERE x.call_id = s.id`,
      [rows.map((r) => r.call_id), rows.map((r) => r.updated)],
    );
    sent += rows.length;
  }
}

/** For use after a reply: a sheet problem must never disturb a call. */
export const syncSheetQuietly = () =>
  syncSheet().then(
    () => {},
    (e: Error) => console.error("[voice] copy to the Google Sheet failed, will retry with the next one:", e.message),
  );
