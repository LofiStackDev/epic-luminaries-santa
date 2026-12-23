// POST /api/voice/token?slug=santa                          -> a new call
// POST /api/voice/token?slug=santa  { ticket, email, transcript } -> 2 more minutes
//
// Returns a one-call token for the persona's private ElevenLabs agent. The agent
// itself ends every conversation after CALL_SECONDS, so more time needs a second
// token, and that is only given once per call, for an email address. The address
// is stored with a short summary of the call.
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { rateLimited } from "@/lib/auth";
import { runBrain } from "@/lib/brain/brain";
import { db } from "@/lib/db";
import { getPersona } from "@/lib/personas";
import { CALL_SECONDS, EMAIL_RE } from "@/lib/voice/limits";
import { syncSheetQuietly } from "@/lib/sheet";
import { saveCallSummary } from "@/lib/voice/summary";
import { makeTicket, readTicket } from "@/lib/voice/ticket";

export const maxDuration = 30;

const fail = (status: number, error: string) => Response.json({ error }, { status });

async function agentToken(agentId: string): Promise<string | null> {
  const res = await fetch(
    `https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`,
    { headers: { "xi-api-key": process.env.ELEVEN_API_KEY! }, signal: AbortSignal.timeout(10_000) },
  );
  if (res.ok) return (await res.json()).token;
  console.error("[voice] ElevenLabs gave no token:", res.status, (await res.text()).slice(0, 200));
  return null;
}

export async function POST(req: Request) {
  if (!process.env.ELEVEN_API_KEY) return fail(500, "Voice calls are not configured");
  if (rateLimited(req, "call", 10)) return fail(429, "Too many calls. Wait a minute and try again.");

  const slug = new URL(req.url).searchParams.get("slug") || "";
  const persona = /^[a-z0-9-]{1,63}$/.test(slug) ? await getPersona(slug) : null;
  if (!persona) return fail(404, "Unknown persona");
  if (!persona.voice_agent_id) return fail(400, "This persona can't take calls yet");

  const body = await req.json().catch(() => null);
  if (body?.ticket === undefined) {
    const token = await agentToken(persona.voice_agent_id).catch(() => null);
    if (!token) return fail(502, "The voice service didn't answer");
    // Wake the brain, the database and the prompt cache while the greeting plays,
    // so the first answer isn't slowed. Costs one tiny reply.
    after(async () => {
      await runBrain({
        model: `persona:${slug}:voice`,
        messages: [{ role: "user", content: "What stories can you tell me?" }],
        max_tokens: 16,
      }).catch((e: Error) => console.warn("[voice] warm-up failed:", e.message));
    });
    after(syncSheetQuietly); // sends anything an earlier copy missed
    const ticket = makeTicket({ callId: randomUUID(), slug, part: 1, at: Date.now() });
    return Response.json({ token, ticket, seconds: CALL_SECONDS, now: Date.now() }, { status: 201 });
  }

  const call = readTicket(body.ticket);
  if (!call || call.slug !== slug || call.part !== 1) return fail(403, "This call can't be extended");
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_RE.test(email)) return fail(400, "That email address doesn't look right");

  const token = await agentToken(persona.voice_agent_id).catch(() => null);
  if (!token) return fail(502, "The voice service didn't answer");
  const saved = await db().query(
    `INSERT INTO call_extensions (call_id, persona_id, email) VALUES ($1,$2,$3) ON CONFLICT (call_id) DO NOTHING`,
    [call.callId, persona.id, email],
  );
  if (!saved.rowCount) return fail(409, "This call was already extended");
  // Written after the reply, so the caller doesn't wait for it.
  after(async () => {
    await saveCallSummary(call.callId, persona.id, body.transcript, false).catch((e: Error) =>
      console.error("[voice] call summary failed:", e.message),
    );
    await syncSheetQuietly();
  });
  const ticket = makeTicket({ ...call, part: 2, at: Date.now() });
  return Response.json({ token, ticket, seconds: CALL_SECONDS, now: Date.now() }, { status: 201 });
}
