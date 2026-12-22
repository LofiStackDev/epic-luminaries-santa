// POST /api/brain/v1/chat/completions
// OpenAI-compatible, Bearer BRAIN_API_KEY. model = "persona:<slug>:<text|voice>".
import { checkBrainAuth } from "@/lib/auth";
import { errorResponse, runBrain } from "@/lib/brain/brain";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!checkBrainAuth(req)) {
    return Response.json({ error: { message: "Invalid API key", type: "invalid_api_key" } }, { status: 401 });
  }
  try {
    const body = await req.json();
    return await runBrain(body);
  } catch (e) {
    if (e instanceof SyntaxError) {
      return Response.json({ error: { message: "Body must be JSON", type: "invalid_request_error" } }, { status: 400 });
    }
    return errorResponse(e);
  }
}
