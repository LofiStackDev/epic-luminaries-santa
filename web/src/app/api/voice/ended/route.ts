// POST /api/voice/ended  { ticket, seconds, transcript? }
// The page reports how long a call lasted, for usage_log. The length is the
// browser's word, so it is capped; ElevenLabs' own usage page has the exact bill.
// After an extended call it also sends the transcript, to complete the summary
// stored with the caller's email address.
import { after } from "next/server";
import { rateLimited } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPersona } from "@/lib/personas";
import { CALL_SECONDS, USD_PER_MINUTE } from "@/lib/voice/limits";
import { syncSheetQuietly } from "@/lib/voice/sheet";
import { saveCallSummary } from "@/lib/voice/summary";
import { readTicket } from "@/lib/voice/ticket";

export async function POST(req: Request) {
  if (rateLimited(req, "ended", 20)) return new Response(null, { status: 429 });
  const body = await req.json().catch(() => null);
  const call = readTicket(body?.ticket);
  const persona = call && (await getPersona(call.slug));
  if (!call || !persona) return new Response(null, { status: 403 });
  const seconds = Math.min(CALL_SECONDS, Math.max(0, Number(body.seconds) || 0));
  const logged = await db().query(
    `INSERT INTO usage_log (persona_id, channel, kind, model, voice_seconds, est_cost_usd, meta)
     SELECT $1, 'voice', 'voice_call', $2, $3, $4, $5::jsonb
      WHERE NOT EXISTS (SELECT 1 FROM usage_log WHERE kind = 'voice_call' AND meta @> $6::jsonb)`,
    [
      persona.id,
      `elevenlabs-agent+${persona.tts_model ?? "default"}`,
      seconds,
      (seconds / 60) * USD_PER_MINUTE,
      JSON.stringify({ call: call.callId, part: call.part, note: "LLM tokens are logged per turn by the brain" }),
      JSON.stringify({ call: call.callId, part: call.part }),
    ],
  );
  // Only for the first report of a call, so a repeat can't start more LLM calls.
  if (logged.rowCount && call.part === 2) {
    after(async () => {
      await saveCallSummary(call.callId, persona.id, body.transcript, true).catch((e: Error) =>
        console.error("[voice] call summary failed:", e.message),
      );
      await syncSheetQuietly();
    });
  }
  return new Response(null, { status: 204 });
}
