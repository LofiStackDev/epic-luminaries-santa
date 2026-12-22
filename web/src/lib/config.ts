// Central config. Every value comes from env vars; see .env.example.
import type { Pricing } from "./llm/cost";

export type ProviderConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
  extraBody: Record<string, unknown>;
  pricing: Pricing;
  timeoutMs: number;
  // OpenAI reasoning models want max_completion_tokens; some compatible
  // providers only know the older max_tokens.
  maxTokensParam: string;
};

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

function json<T>(name: string, fallback: T): T {
  const v = process.env[name];
  if (!v) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    throw new Error(`Env var ${name} is not valid JSON`);
  }
}

function num(name: string, fallback: number): number {
  const v = process.env[name];
  return v ? Number(v) : fallback;
}

function trimSlash(u: string) {
  return u.replace(/\/+$/, "");
}

export const llmConfig = (): ProviderConfig => ({
  baseUrl: trimSlash(req("LLM_PRIMARY_BASE_URL")),
  apiKey: req("LLM_PRIMARY_API_KEY"),
  model: req("LLM_PRIMARY_MODEL"),
  extraBody: json("LLM_PRIMARY_EXTRA_BODY", {}),
  pricing: json("LLM_PRIMARY_PRICING", { input: 0, cached_input: 0, output: 0 }),
  timeoutMs: num("LLM_PRIMARY_TIMEOUT_MS", 15000),
  maxTokensParam: process.env.LLM_PRIMARY_MAX_TOKENS_PARAM || "max_completion_tokens",
});

export const embedConfig = () => ({
  baseUrl: trimSlash(req("EMBED_BASE_URL")),
  apiKey: req("EMBED_API_KEY"),
  model: process.env.EMBED_MODEL || "text-embedding-3-small",
  dim: num("EMBED_DIM", 768),
  pricePerMTokens: num("EMBED_PRICE_PER_MTOK", 0.02),
  // {title} and {text} are replaced at runtime. Some embedding models want a
  // task prefix here; text-embedding-3-small does not.
  queryTemplate: process.env.EMBED_QUERY_TEMPLATE ?? "{text}",
  docTemplate: process.env.EMBED_DOC_TEMPLATE ?? "{title}: {text}",
});

export const brainConfig = () => ({
  apiKey: req("BRAIN_API_KEY"),
  textMaxTokens: num("TEXT_MAX_TOKENS", 300),
  voiceMaxTokens: num("VOICE_MAX_TOKENS", 150),
  topK: num("RETRIEVAL_TOP_K", 3),
  keepTurns: num("HISTORY_KEEP_TURNS", 8),
  foldTurns: num("HISTORY_FOLD_BLOCK", 4),
  summaryMaxTokens: num("SUMMARY_MAX_TOKENS", 200),
});
