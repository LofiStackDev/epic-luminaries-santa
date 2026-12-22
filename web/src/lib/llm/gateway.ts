// LLM gateway: one client for any OpenAI-compatible chat and embeddings API.
// The provider, model and prices all come from env.

import { llmConfig, embedConfig, type ProviderConfig } from "../config";
import { estimateCost, parseUsage, type Usage } from "./cost";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type ChatResult = {
  model: string;
  usage: Usage;
  costUsd: number;
  priceTier: string;
  latencyMs: { firstToken: number; total: number };
};

export type StreamEvent =
  | { type: "delta"; text: string }
  | { type: "done"; result: ChatResult; finishReason: string };

function rough(text: string) {
  return Math.ceil(text.length / 4);
}

async function openStream(
  p: ProviderConfig,
  messages: ChatMessage[],
  maxTokens: number,
  signal: AbortSignal,
): Promise<Response> {
  const res = await fetch(`${p.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.apiKey}` },
    body: JSON.stringify({
      ...p.extraBody,
      model: p.model,
      messages,
      [p.maxTokensParam]: maxTokens,
      stream: true,
      stream_options: { include_usage: true },
    }),
    signal,
  });
  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => "");
    throw new Error(`LLM HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  return res;
}

// Parse an SSE body into JSON payloads.
async function* sse(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        yield JSON.parse(data);
      } catch {
        /* ignore keep-alives / partial junk */
      }
    }
  }
}

/**
 * Stream a chat completion. Throws if the provider errors or sends no first
 * token within its timeout.
 */
export async function* streamChat(messages: ChatMessage[], maxTokens: number): AsyncGenerator<StreamEvent> {
  const p = llmConfig();
  const promptChars = messages.reduce((n, m) => n + m.content.length, 0);
  const t0 = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error(`LLM timeout after ${p.timeoutMs}ms`)), p.timeoutMs);
  let firstTokenMs = 0;
  let text = "";
  let rawUsage: unknown = null;
  let finishReason = "stop";

  try {
    const res = await openStream(p, messages, maxTokens, ctrl.signal);
    for await (const chunk of sse(res.body!)) {
      if (chunk.usage) rawUsage = chunk.usage;
      const choice = chunk.choices?.[0];
      if (choice?.finish_reason) finishReason = choice.finish_reason;
      const delta: string | undefined = choice?.delta?.content;
      if (delta) {
        if (!text) {
          firstTokenMs = Date.now() - t0;
          clearTimeout(timer); // the timeout guards time-to-first-token only
        }
        text += delta;
        yield { type: "delta", text: delta };
      }
    }
  } finally {
    clearTimeout(timer);
  }

  const usage = parseUsage(rawUsage) ?? {
    inputTokens: Math.ceil(promptChars / 4),
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: rough(text),
  };
  const { usd, tier } = estimateCost(p.pricing, usage);
  yield {
    type: "done",
    finishReason,
    result: {
      model: p.model,
      usage,
      costUsd: usd,
      priceTier: tier,
      latencyMs: { firstToken: firstTokenMs, total: Date.now() - t0 },
    },
  };
}

/** Non-streaming completion (used for conversation summaries). */
export async function completeChat(messages: ChatMessage[], maxTokens: number) {
  let text = "";
  let result: ChatResult | null = null;
  for await (const ev of streamChat(messages, maxTokens)) {
    if (ev.type === "delta") text += ev.text;
    else result = ev.result;
  }
  return { text, result: result! };
}

/** Embed texts with the configured OpenAI-compatible embeddings endpoint. */
export async function embed(texts: string[]): Promise<{ vectors: number[][]; tokens: number; costUsd: number }> {
  const c = embedConfig();
  const res = await fetch(`${c.baseUrl}/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.apiKey}` },
    body: JSON.stringify({ model: c.model, input: texts, dimensions: c.dim }),
  });
  if (!res.ok) throw new Error(`embeddings HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  const vectors: number[][] = json.data
    .sort((a: { index: number }, b: { index: number }) => a.index - b.index)
    .map((d: { embedding: number[] }) => normalize(d.embedding));
  for (const v of vectors) {
    if (v.length !== c.dim) {
      throw new Error(`Embedding dim ${v.length} != EMBED_DIM ${c.dim}. Fix EMBED_DIM or the model.`);
    }
  }
  const tokens = Number(json.usage?.prompt_tokens ?? json.usage?.total_tokens ?? rough(texts.join(" ")));
  return { vectors, tokens, costUsd: (tokens * c.pricePerMTokens) / 1_000_000 };
}

// Unit-normalize, so cosine distance behaves even if the provider doesn't
// normalize truncated (Matryoshka) embeddings.
function normalize(v: number[]) {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

export function embedQueryText(text: string) {
  return embedConfig().queryTemplate.replace("{text}", text);
}

export function embedDocText(title: string, text: string) {
  return embedConfig().docTemplate.replace("{title}", title).replace("{text}", text);
}
