"use client";

import type { BrainDebug } from "@/lib/brain/brain";

const usd = (n: number) => `$${n.toFixed(6)}`;

export default function DebugPanel({ d }: { d: BrainDebug }) {
  const r = d.retrieval;
  const l = d.llm;
  return (
    <div className="paper w-full rounded-xl border border-border bg-stone-50 p-3 text-xs font-mono text-stone-700 space-y-3">
      <section>
        <div className="font-semibold text-stone-900">Retrieval</div>
        <div>
          decision: <b>{r.decision}</b> ({r.reason}) · {r.ms} ms
        </div>
        {r.chunks.length > 0 && (
          <ol className="mt-1 space-y-1.5">
            {r.chunks.map((c, i) => (
              <li key={i} className="rounded border border-border bg-white p-2">
                <div className="text-stone-900">
                  [{i + 1}] {c.source_title} #{c.chunk_index}
                </div>
                <div className="text-stone-500">
                  rrf {c.score} · vec rank {c.vec_rank ?? "-"} (dist {c.vec_distance ?? "-"}) · kw rank {c.kw_rank ?? "-"}
                </div>
                <div className="mt-1 font-sans text-stone-600">{c.preview}…</div>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section>
        <div className="font-semibold text-stone-900">History</div>
        <div>
          prior turns {d.history.prior_turns} · folded into summary {d.history.folded_turns}
          {d.history.summary_used ? (d.history.summary_generated ? " · summary generated now" : " · cached summary") : ""}
        </div>
      </section>
      <section>
        <div className="font-semibold text-stone-900">LLM</div>
        <div>
          {l.model} · {l.price_tier} pricing
        </div>
        <div>
          tokens: uncached in {l.input_tokens} (cache write {l.cache_write_tokens}) · cached in {l.cached_input_tokens} · out {l.output_tokens}
        </div>
        <div>
          latency: first token {l.first_token_ms} ms · total {l.total_ms} ms
        </div>
      </section>
      <section>
        <div className="font-semibold text-stone-900">Cost (estimate)</div>
        <div>
          chat {usd(l.cost_usd)} · query embedding {usd(d.extra_cost_usd.query_embedding)} · summary{" "}
          {usd(d.extra_cost_usd.summary)}
        </div>
        <div>
          total <b>{usd(d.total_cost_usd)}</b>
        </div>
      </section>
    </div>
  );
}
