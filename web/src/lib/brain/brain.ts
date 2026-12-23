// The brain: one OpenAI-compatible chat completion pipeline shared by the text
// chat UI and the voice agent.
//
//   load persona -> retrieval gate -> hybrid retrieval (persona-filtered) +
//   history window/summary -> assemble prompt -> stream LLM ->
//   log usage -> stream back as OpenAI SSE.

import { randomUUID } from "node:crypto";
import { brainConfig } from "../config";
import { db } from "../db";
import { streamChat, type ChatResult, type StreamEvent } from "../llm/gateway";
import { getPersona, type Persona } from "../personas";
import { hybridSearch, retrievalGate, type RetrievedChunk } from "../rag/retrieval";
import { TIME_CUE } from "../voice/limits";
import { cleanMessages, earlierMessages, windowHistory, type WindowResult } from "./history";
import { assemble, type Channel } from "./prompt";

export class BrainError extends Error {
  constructor(public status: number, message: string, public code = "invalid_request_error") {
    super(message);
  }
}

/** "persona:santa:voice" -> { slug: "santa", channel: "voice" } */
export function parseModel(model: unknown): { slug: string; channel: Channel } {
  const m = typeof model === "string" ? /^persona:([a-z0-9][a-z0-9-]{0,62}):(text|voice)$/.exec(model) : null;
  if (!m) throw new BrainError(400, `model must look like "persona:<slug>:text" or "persona:<slug>:voice"`);
  return { slug: m[1], channel: m[2] as Channel };
}

export type BrainDebug = {
  persona: string;
  channel: Channel;
  retrieval: {
    decision: "retrieve" | "skip" | "error";
    reason: string;
    ms: number;
    chunks: {
      source_title: string;
      chunk_index: number;
      score: number;
      vec_rank: number | null;
      kw_rank: number | null;
      vec_distance: number | null;
      preview: string;
    }[];
  };
  history: { prior_turns: number; folded_turns: number; summary_used: boolean; summary_generated: boolean };
  llm: {
    model: string;
    input_tokens: number;
    cached_input_tokens: number;
    cache_write_tokens: number;
    output_tokens: number;
    cost_usd: number;
    price_tier: string;
    first_token_ms: number;
    total_ms: number;
  };
  extra_cost_usd: { query_embedding: number; summary: number };
  total_cost_usd: number;
};

type BrainRequest = {
  model: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  messages: any[];
  stream?: boolean;
  stream_options?: { include_usage?: boolean };
  max_tokens?: number;
  max_completion_tokens?: number;
  debug?: boolean;
  /** Sent with every voice request: the page's conversation before this call, when
   *  the call ends (our clock, in ms), and whether more time can follow. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  elevenlabs_extra_body?: { history?: any; endsAt?: unknown; more?: unknown };
};

async function logUsage(rows: {
  persona_id: string;
  channel: Channel;
  kind: string;
  model: string;
  input: number;
  cached: number;
  output: number;
  cost: number;
  meta: object;
}[]) {
  if (!rows.length) return;
  const values: unknown[] = [];
  const tuples = rows.map((r, i) => {
    values.push(r.persona_id, r.channel, r.kind, r.model, r.input, r.cached, r.output, r.cost, JSON.stringify(r.meta));
    const b = i * 9;
    return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9})`;
  });
  await db().query(
    `INSERT INTO usage_log (persona_id, channel, kind, model, input_tokens, cached_input_tokens, output_tokens, est_cost_usd, meta)
     VALUES ${tuples.join(",")}`,
    values,
  );
}

/**
 * Run one brain request. Returns an OpenAI-compatible Response (SSE when
 * stream is true, JSON otherwise). Throws BrainError for client errors.
 */
export async function runBrain(body: BrainRequest): Promise<Response> {
  const cfg = brainConfig();
  const { slug, channel } = parseModel(body.model);
  const persona: Persona | null = await getPersona(slug);
  if (!persona) throw new BrainError(404, `Unknown persona "${slug}"`, "model_not_found");

  const earlier = channel === "voice" ? earlierMessages(body.elevenlabs_extra_body?.history) : [];
  const said = [...earlier, ...cleanMessages(body.messages)];
  const last = said[said.length - 1];
  if (!last || last.role !== "user") throw new BrainError(400, "The last message must be a non-empty user message");
  const quiet = channel === "voice" && last.content === TIME_CUE;
  const prior = said.slice(0, -1).filter((m) => m.content !== TIME_CUE);
  const endsAt = channel === "voice" ? Number(body.elevenlabs_extra_body?.endsAt) : NaN;
  const timeLeft = endsAt > 0 ? { seconds: (endsAt - Date.now()) / 1000, more: body.elevenlabs_extra_body?.more === true } : null;
  const userMessage = last.content.slice(0, 4000);

  // Retrieval gate + retrieval and history windowing run in parallel.
  const gate = quiet ? { retrieve: false, reason: "time_check" } : retrievalGate(userMessage);
  const t0 = Date.now();
  const retrievalP: Promise<{ chunks: RetrievedChunk[]; embedCostUsd: number; embedTokens: number; error?: string }> =
    gate.retrieve
      ? hybridSearch(persona.id, userMessage, cfg.topK).catch((e: Error) => {
          console.error("[brain] retrieval failed, continuing without context:", e.message);
          return { chunks: [], embedCostUsd: 0, embedTokens: 0, error: e.message };
        })
      : Promise.resolve({ chunks: [], embedCostUsd: 0, embedTokens: 0 });
  const historyP: Promise<WindowResult> = windowHistory(
    persona.id,
    prior,
    cfg.keepTurns,
    cfg.foldTurns,
    cfg.summaryMaxTokens,
  ).catch((e: Error) => {
    // Summary failure must not kill the reply: fall back to the recent window.
    console.error("[brain] summary failed, using recent turns only:", e.message);
    const keepMsgs = prior.slice(-cfg.keepTurns * 2);
    return { summary: null, verbatim: keepMsgs, foldedTurns: 0, summaryCall: null };
  });
  const [retrieval, history] = await Promise.all([retrievalP, historyP]);
  const retrievalMs = Date.now() - t0;
  const decision = !gate.retrieve ? "skip" : retrieval.error ? "error" : "retrieve";
  console.log(
    `[brain] ${slug}:${channel} retrieval=${decision} reason=${gate.reason} chunks=${retrieval.chunks.length} ${retrievalMs}ms`,
  );

  const messages = assemble({
    persona,
    channel,
    summary: history.summary,
    history: history.verbatim,
    userMessage: quiet ? null : userMessage,
    timeLeft,
    chunks: retrieval.chunks,
  });

  const channelCap = channel === "voice" ? cfg.voiceMaxTokens : cfg.textMaxTokens;
  const clientCap = Number(body.max_completion_tokens ?? body.max_tokens ?? 0);
  const maxTokens = clientCap > 0 ? Math.min(clientCap, channelCap) : channelCap;

  // Pull the first event before answering, so a provider failure
  // becomes a clean HTTP error, not a broken stream.
  const gen = streamChat(messages, maxTokens);
  let first: IteratorResult<StreamEvent>;
  try {
    first = await gen.next();
  } catch (e) {
    throw new BrainError(502, (e as Error).message, "upstream_error");
  }

  const id = `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const includeUsage = body.stream_options?.include_usage ?? false;

  const finish = async (result: ChatResult) => {
    const s = history.summaryCall;
    const debug: BrainDebug = {
      persona: slug,
      channel,
      retrieval: {
        decision,
        reason: retrieval.error ? `error: ${retrieval.error.slice(0, 120)}` : gate.reason,
        ms: retrievalMs,
        chunks: retrieval.chunks.map((c) => ({
          source_title: c.source_title,
          chunk_index: c.chunk_index,
          score: Number(c.score.toFixed(5)),
          vec_rank: c.vec_rank,
          kw_rank: c.kw_rank,
          vec_distance: c.vec_distance == null ? null : Number(c.vec_distance.toFixed(4)),
          preview: c.content.slice(0, 220),
        })),
      },
      history: {
        prior_turns: Math.ceil(prior.length / 2),
        folded_turns: history.foldedTurns,
        summary_used: !!history.summary,
        summary_generated: !!s,
      },
      llm: {
        model: result.model,
        input_tokens: result.usage.inputTokens,
        cached_input_tokens: result.usage.cachedInputTokens,
        cache_write_tokens: result.usage.cacheWriteTokens,
        output_tokens: result.usage.outputTokens,
        cost_usd: result.costUsd,
        price_tier: result.priceTier,
        first_token_ms: result.latencyMs.firstToken,
        total_ms: result.latencyMs.total,
      },
      extra_cost_usd: { query_embedding: retrieval.embedCostUsd, summary: s?.costUsd ?? 0 },
      total_cost_usd: result.costUsd + retrieval.embedCostUsd + (s?.costUsd ?? 0),
    };
    const meta = { retrieval: decision, reason: debug.retrieval.reason, chunks: retrieval.chunks.map((c) => c.id), cache_write_tokens: result.usage.cacheWriteTokens, latency_ms: result.latencyMs };
    const rows = [
      { persona_id: persona.id, channel, kind: "chat", model: result.model, input: result.usage.inputTokens, cached: result.usage.cachedInputTokens, output: result.usage.outputTokens, cost: result.costUsd, meta },
    ];
    if (s) rows.push({ persona_id: persona.id, channel, kind: "summary", model: s.model, input: s.usage.inputTokens, cached: s.usage.cachedInputTokens, output: s.usage.outputTokens, cost: s.costUsd, meta: { cache_write_tokens: s.usage.cacheWriteTokens } as typeof meta });
    if (retrieval.embedTokens) rows.push({ persona_id: persona.id, channel, kind: "embed", model: process.env.EMBED_MODEL || "embedding", input: retrieval.embedTokens, cached: 0, output: 0, cost: retrieval.embedCostUsd, meta: { source: "query" } as unknown as typeof meta });
    await logUsage(rows).catch((e) => console.error("[brain] usage log failed:", e.message));
    return debug;
  };

  const usageObj = (r: ChatResult) => ({
    prompt_tokens: r.usage.inputTokens + r.usage.cachedInputTokens,
    completion_tokens: r.usage.outputTokens,
    total_tokens: r.usage.inputTokens + r.usage.cachedInputTokens + r.usage.outputTokens,
    prompt_tokens_details: { cached_tokens: r.usage.cachedInputTokens },
  });

  // ---- Non-streaming ----
  if (!body.stream) {
    let text = "";
    let result: ChatResult | null = null;
    let finishReason = "stop";
    for (let ev = first; !ev.done; ev = await gen.next()) {
      if (ev.value.type === "delta") text += ev.value.text;
      else { result = ev.value.result; finishReason = ev.value.finishReason; }
    }
    const debug = await finish(result!);
    return Response.json({
      id, object: "chat.completion", created, model: body.model,
      choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: finishReason }],
      usage: usageObj(result!),
      ...(body.debug ? { luminary_debug: debug } : {}),
    });
  }

  // ---- Streaming (SSE) ----
  const enc = new TextEncoder();
  const chunk = (delta: object, finishReason: string | null = null) => ({
    id, object: "chat.completion.chunk", created, model: body.model,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: object) => controller.enqueue(enc.encode(`data: ${JSON.stringify(obj)}\n\n`));
      send(chunk({ role: "assistant", content: "" }));
      try {
        for (let ev = first; !ev.done; ev = await gen.next()) {
          const e = ev.value;
          if (e.type === "delta") {
            send(chunk({ content: e.text }));
          } else {
            send(chunk({}, e.finishReason));
            const debug = await finish(e.result);
            if (includeUsage || body.debug) {
              send({
                id, object: "chat.completion.chunk", created, model: body.model, choices: [],
                usage: usageObj(e.result),
                ...(body.debug ? { luminary_debug: debug } : {}),
              });
            }
          }
        }
      } catch (err) {
        console.error("[brain] stream error:", (err as Error).message);
        send({ error: { message: (err as Error).message, type: "upstream_error" } });
      }
      controller.enqueue(enc.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export function errorResponse(e: unknown) {
  if (e instanceof BrainError) {
    return Response.json({ error: { message: e.message, type: e.code } }, { status: e.status });
  }
  console.error("[brain] unexpected error:", e);
  return Response.json({ error: { message: "Internal error", type: "server_error" } }, { status: 500 });
}
