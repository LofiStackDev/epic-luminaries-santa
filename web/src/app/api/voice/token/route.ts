// POST /api/voice/token?slug=santa
// Issues a LiveKit access token for a fresh, server-named room and dispatches
// the voice agent into it with the persona in the dispatch metadata.
// Response shape matches livekit-client's TokenSource.endpoint: 201 { server_url, participant_token }.
import { randomUUID } from "node:crypto";
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";
import { rateLimited } from "@/lib/auth";
import { getPersona } from "@/lib/personas";

export async function POST(req: Request) {
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  const agentName = process.env.LIVEKIT_AGENT_NAME || "luminary-voice";
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    return Response.json({ error: "LiveKit is not configured" }, { status: 500 });
  }
  if (rateLimited(req, 10)) return Response.json({ error: "Too many calls" }, { status: 429 });

  // Persona comes from the query string; everything else (room, identity,
  // dispatch) is decided here, never copied from the client's request body.
  const slug = new URL(req.url).searchParams.get("slug") || "";
  const persona = /^[a-z0-9-]{1,63}$/.test(slug) ? await getPersona(slug) : null;
  if (!persona) return Response.json({ error: "Unknown persona" }, { status: 404 });
  if (!persona.voice_id) return Response.json({ error: "This persona has no voice" }, { status: 400 });

  const callId = randomUUID();
  const roomName = `call-${persona.slug}-${callId.slice(0, 8)}`;
  const identity = `user-${callId.slice(0, 12)}`;
  const personaMeta = JSON.stringify({ persona_id: persona.id, slug: persona.slug });

  const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
    identity,
    name: "Guest",
    metadata: personaMeta,
    attributes: { persona_id: persona.id, persona_slug: persona.slug },
    ttl: "15m",
  });
  at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true, canPublishData: true });
  // Dispatch fires when the room is first created, so every call gets a new room.
  at.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName, metadata: personaMeta })],
  });

  return Response.json(
    { server_url: LIVEKIT_URL, participant_token: await at.toJwt(), room_name: roomName },
    { status: 201 },
  );
}
