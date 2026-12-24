// Give every persona that has a voice its own ElevenLabs agent, or update the one
// it has. Personas are data: a new one needs this command, not code.
//
// Usage:  npm run voice-agents            (all personas in the database)
//         npm run voice-agents santa      (one persona)
//
// Run `npm run voice-secrets` once first: the agents use those stored keys to
// reach the brain.
import "./load-env";
import { db } from "../src/lib/db";
import { CALL_SECONDS, SILENCE_SECONDS } from "../src/lib/voice/limits";
import { eleven, findAgent, findSecrets, hasAgent } from "./elevenlabs";

type Row = { id: string; slug: string; language: string; greeting: string; voice_id: string; tts_model: string | null; voice_agent_id: string | null };

function agentConfig(p: Row, brainUrl: string, secrets: { brain: string; bypass: string | null }) {
  return {
    name: `Epic Luminaries: ${p.slug}`,
    conversation_config: {
      agent: {
        first_message: p.greeting,
        // The recognizer still follows other languages when the persona speaks many.
        language: p.language === "multi" ? "en" : p.language.split("-")[0],
        prompt: {
          // Not used by the brain, which has its own persona prompt.
          prompt: "The brain endpoint supplies the persona.",
          llm: "custom-llm",
          temperature: null,
          custom_llm: {
            url: brainUrl,
            model_id: `persona:${p.slug}:voice`,
            api_key: { secret_id: secrets.brain },
            request_headers: secrets.bypass ? { "x-vercel-protection-bypass": { secret_id: secrets.bypass } } : {},
            api_type: "chat_completions",
          },
          // Another model would answer without the persona or its safety rules.
          backup_llm_config: { preference: "disabled" },
          cascade_timeout_seconds: 15,
        },
      },
      asr: { provider: "scribe_v3_live", quality: "high" },
      tts: { voice_id: p.voice_id, model_id: p.tts_model ?? "eleven_flash_v2_5", expressive_mode: false },
      // -1: never speak up during a silence, just hang up at the end of it.
      turn: { turn_timeout: -1, silence_end_call_timeout: SILENCE_SECONDS },
      conversation: {
        max_duration_seconds: CALL_SECONDS,
        client_events: ["audio", "interruption", "user_transcript", "agent_response", "agent_response_correction"],
      },
    },
    platform_settings: {
      // Private: a call needs a token from our server.
      auth: { enable_auth: true },
      overrides: {
        custom_llm_extra_body: true, // the page's earlier conversation
        conversation_config_override: { agent: { first_message: true } }, // "Where were we?"
      },
      // Callers may be children: keep no recording and no transcript.
      privacy: { record_voice: false, retention_days: 0, delete_transcript_and_pii: true, delete_audio: true },
    },
  };
}

async function main() {
  const only = process.argv[2];
  const brainUrl = process.env.VOICE_BRAIN_URL;
  if (!brainUrl) throw new Error("Missing env var VOICE_BRAIN_URL (the public address of the brain)");
  const secrets = await findSecrets();
  if (!secrets.brain) throw new Error("The brain key is not stored at ElevenLabs yet. Run `npm run voice-secrets` first.");

  const pool = db();
  const { rows } = await pool.query<Row>(
    `SELECT id, slug, language, greeting, voice_id, tts_model, voice_agent_id FROM personas
      WHERE voice_id IS NOT NULL AND ($1::text IS NULL OR slug = $1) ORDER BY slug`,
    [only ?? null],
  );
  if (!rows.length) throw new Error(only ? `No persona "${only}" with a voice` : "No persona has a voice");

  for (const p of rows) {
    const config = agentConfig(p, brainUrl, { brain: secrets.brain, bypass: secrets.bypass });
    let id = p.voice_agent_id;
    if (!id || !(await hasAgent(id))) {
      // Another database (local or online) may have made it already, or the key is
      // now for another ElevenLabs workspace.
      id = await findAgent(config.name);
    }
    if (id) await eleven("PATCH", `/v1/convai/agents/${id}`, config);
    else id = (await eleven("POST", "/v1/convai/agents/create", config)).agent_id;
    await pool.query(`UPDATE personas SET voice_agent_id = $1 WHERE id = $2`, [id, p.id]);
    console.log(`${p.slug}: agent ${id}`);
  }
  await pool.end();
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
