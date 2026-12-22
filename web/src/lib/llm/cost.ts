// Cost estimation. Prices are USD per 1M tokens and come from env (JSON), so a
// provider price change is a config change, not a code change.

// cache_write: rate for uncached input that the provider also writes to its
// prompt cache (OpenAI bills this above the plain input rate). Default: input.
export type PriceSet = { input: number; cached_input: number; cache_write?: number; output: number };

export type Pricing = PriceSet & {
  // Optional time-of-day pricing (DeepSeek charges a peak rate in some UTC
  // windows). When present, `input/cached_input/output` are the PEAK prices and
  // `offpeak` applies outside the windows.
  offpeak?: PriceSet;
  peak_hours_utc?: [number, number][]; // e.g. [[1,4],[6,10]] = 01:00-04:00, 06:00-10:00
  peak_weekdays_only?: boolean;
};

export type Usage = {
  inputTokens: number; // uncached input tokens, cache writes included
  cachedInputTokens: number;
  cacheWriteTokens: number; // the part of inputTokens written to the prompt cache
  outputTokens: number;
};

export function activePrices(p: Pricing, at = new Date()): PriceSet & { tier: "peak" | "offpeak" | "flat" } {
  if (!p.offpeak || !p.peak_hours_utc?.length) return { ...p, tier: "flat" };
  const day = at.getUTCDay(); // 0 = Sunday
  const isWeekday = day >= 1 && day <= 5;
  const h = at.getUTCHours() + at.getUTCMinutes() / 60;
  const inWindow = p.peak_hours_utc.some(([a, b]) => h >= a && h < b);
  const peak = inWindow && (!p.peak_weekdays_only || isWeekday);
  return peak ? { ...p, tier: "peak" } : { ...p.offpeak, tier: "offpeak" };
}

export function estimateCost(p: Pricing, u: Usage, at = new Date()) {
  const r = activePrices(p, at);
  const usd =
    ((u.inputTokens - u.cacheWriteTokens) * r.input +
      u.cacheWriteTokens * (r.cache_write ?? r.input) +
      u.cachedInputTokens * r.cached_input +
      u.outputTokens * r.output) /
    1_000_000;
  return { usd, tier: r.tier };
}

// Providers report cached tokens in different places. Read them all.
// OpenAI: prompt_tokens_details.cached_tokens and .cache_write_tokens.
// DeepSeek: usage.prompt_cache_hit_tokens (top level or nested).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseUsage(raw: any): Usage | null {
  if (!raw) return null;
  const prompt = Number(raw.prompt_tokens ?? 0);
  const details = raw.prompt_tokens_details ?? {};
  const cached = Number(
    raw.prompt_cache_hit_tokens ?? details.prompt_cache_hit_tokens ?? details.cached_tokens ?? 0,
  );
  const output = Number(raw.completion_tokens ?? 0);
  const input = Math.max(0, prompt - cached);
  return {
    inputTokens: input,
    cachedInputTokens: cached,
    cacheWriteTokens: Math.min(input, Number(details.cache_write_tokens ?? 0)),
    outputTokens: output,
  };
}
