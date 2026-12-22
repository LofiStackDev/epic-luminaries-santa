// GET /api/brain/v1/models: lists every persona x channel as an OpenAI "model".
import { connection } from "next/server";
import { checkBrainAuth } from "@/lib/auth";
import { listPersonas } from "@/lib/personas";

export async function GET(req: Request) {
  await connection();
  if (!checkBrainAuth(req)) {
    return Response.json({ error: { message: "Invalid API key", type: "invalid_api_key" } }, { status: 401 });
  }
  const personas = await listPersonas();
  const data = personas.flatMap((p) =>
    (["text", "voice"] as const).map((c) => ({ id: `persona:${p.slug}:${c}`, object: "model", owned_by: "epic-luminaries" })),
  );
  return Response.json({ object: "list", data });
}
