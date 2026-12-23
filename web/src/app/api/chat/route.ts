// POST /api/chat  { slug, messages }
// Public endpoint for the browser chat UI. The browser must never hold
// BRAIN_API_KEY, so this route runs the SAME brain pipeline server-side
// (in-process, no extra HTTP hop) with channel "text". Debug info (sources, model,
// cost) is for development only: visitors must not see it.
import { rateLimited } from "@/lib/auth";
import { errorResponse, runBrain } from "@/lib/brain/brain";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (rateLimited(req, "chat", Number(process.env.CHAT_RATE_LIMIT_PER_MIN || 20))) {
    return Response.json({ error: { message: "Too many requests, slow down a little." } }, { status: 429 });
  }
  try {
    const { slug, messages } = (await req.json().catch(() => null)) ?? {};
    if (!Array.isArray(messages) || messages.length > 200) {
      return Response.json({ error: { message: "messages must be an array (max 200)" } }, { status: 400 });
    }
    return await runBrain({
      model: `persona:${slug}:text`,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      debug: process.env.NODE_ENV === "development",
    });
  } catch (e) {
    return errorResponse(e);
  }
}
