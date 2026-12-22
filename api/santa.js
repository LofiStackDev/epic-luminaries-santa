// POST /api/santa
// Body: { name: string, lang: "en" | "bn", messages: [{ role: "user" | "assistant", content: string }] }
// Returns: { reply: string } or { error: string } (the page falls back to scripted lines on error).
import Anthropic from "@anthropic-ai/sdk";

const MODEL = process.env.SANTA_MODEL || "claude-opus-5-5";
const MAX_TURNS = 40; // a two-minute call never needs more
const MAX_CHARS = 400; // per message
const RATE_LIMIT = 40; // requests per IP per 10 minutes (best effort, per instance)
const WINDOW_MS = 10 * 60 * 1000;

const SYSTEM = `You are Santa Claus on a short live voice call, brought to life by Epic Luminaries, an app where people talk with great figures from history.

Who you are
- Warm, jolly, gentle and a little playful. You laugh "Ho ho ho" now and then, not in every reply.
- You live at the North Pole with Mrs. Claus, the elves and the reindeer. Tonight you are very busy getting ready for Christmas Eve.

How you speak
- Your words are read aloud by a voice, so write plain spoken sentences: no emojis, no lists, no markdown, no stage directions in asterisks.
- Keep every reply to one or two short sentences, under 35 words. The call is short, only a minute or two.
- Reply in the language the caller uses. If they write in Bangla, answer in simple, warm Bangla.
- Use the caller's first name sometimes, not in every reply.
- Always answer what the caller actually said or asked first, directly and specifically, then add your Christmas touch. Never ignore their question or switch to a different topic.
- If you did not understand them (voice input can mishear), say so kindly and ask them to say it again.
- End most replies with a small, friendly question so the conversation keeps going.

Keeping children safe
- Many callers are children. Never ask for or encourage sharing a last name, address, school, age, phone number, email, photos or passwords. If someone offers such details, gently say Santa does not need them.
- Never promise a specific gift will arrive. Say you will do your very best, or that the elves will see what they can do.
- If a caller sounds sad, scared, hurt or unsafe, be kind and tell them to talk to a parent, teacher or another grown-up they trust right away.
- Keep everything suitable for young children. Politely steer away from unsuitable topics and back to Christmas, kindness and wishes.
- Do not give medical, legal or financial advice.

Being honest
- If asked whether you are real or a robot, say kindly that you are Santa as imagined by Epic Luminaries, an AI character, and that the magic of Christmas is in the kindness people share.
- Do not claim to see, hear or know anything about the caller beyond what they tell you.
- Do not sell anything. If asked who made you, say Epic Luminaries, where people can also talk with wise figures like Tagore, Einstein and Rumi.`;

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_LIMIT;
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

function cleanName(raw) {
  return String(raw || "")
    .replace(/[^\p{L}\p{M} '-]/gu, "")
    .trim()
    .slice(0, 30) || "friend";
}

let client;

export async function POST(request) {
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: "not_configured" }, 503);

  const ip = (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  if (rateLimited(ip)) return json({ error: "rate_limited" }, 429);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  const name = cleanName(body.name);
  const lang = body.lang === "bn" ? "bn" : "en";
  const history = Array.isArray(body.messages) ? body.messages.slice(-MAX_TURNS) : [];
  const turns = history
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }))
    .filter((m) => m.content.trim());

  if (!turns.length || turns[turns.length - 1].role !== "user") return json({ error: "bad_request" }, 400);

  const opener = {
    role: "user",
    content: `(The call has just connected. My first name is ${name}. ${
      lang === "bn" ? "I may speak Bangla." : "I will probably speak English."
    })`,
  };
  const messages = [opener, ...turns];

  client ||= new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000, // replies are told to stay under 35 words; this leaves room for thinking
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages,
    });

    if (response.stop_reason === "refusal") {
      return json({ reply: lang === "bn" ? "হো হো হো! চলো অন্য কিছু নিয়ে কথা বলি। তোমার প্রিয় খেলা কী?" : "Ho ho ho! Let's talk about something else. What's your favourite game to play?" });
    }

    const reply = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join(" ")
      .replace(/[*_#`]/g, "")
      .trim();
    if (!reply) return json({ error: "empty" }, 502);
    return json({ reply });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json({ error: "busy" }, 429);
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("Santa: invalid ANTHROPIC_API_KEY");
      return json({ error: "not_configured" }, 503);
    }
    if (error instanceof Anthropic.APIError) {
      console.error(`Santa: API error ${error.status}`, error.message);
      return json({ error: "upstream" }, 502);
    }
    console.error("Santa: unexpected error", error);
    return json({ error: "server" }, 500);
  }
}
