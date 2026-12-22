import { db, toVector } from "../db";
import { embed, embedQueryText } from "../llm/gateway";

export type GateDecision = { retrieve: boolean; reason: string };

// Cheap, deterministic retrieval gate. Skipping retrieval for small talk saves
// an embedding call, a DB round trip and ~1k prompt tokens per turn.
const SMALL_TALK = [
  /^(hi|hii+|hello|hey|heya|hiya|howdy|yo|greetings|good (morning|afternoon|evening|night)|merry christmas|happy holidays|ho+ ho+ ho+)\b/,
  /^(thanks|thank you|thx|ty|cheers|much appreciated|appreciate it)\b/,
  /^(bye|goodbye|see you|see ya|good ?night|later|farewell)\b/,
  /^(ok|okay|k|cool|nice|great|awesome|wow|yay|lol|haha+|hehe+|yes|yeah|yep|no|nope|sure|alright|got it|i see|oh)\b/,
  /^how are (you|u)\b/,
  /^(what'?s up|sup|wassup)\b/,
];
// Words that make a short message a real question.
const QUESTION_WORD = /\b(who|what|when|where|why|how|which|tell|explain|describe|story|name|names)\b/;

export function retrievalGate(message: string): GateDecision {
  const m = message.toLowerCase().replace(/[?？؟]/g, "?").replace(/[^\p{L}\p{M}\p{N}\s'?]/gu, " ").replace(/\s+/g, " ").trim();
  if (!m) return { retrieve: false, reason: "empty" };
  const words = m.split(" ").length;
  const smallTalk = SMALL_TALK.find((re) => re.test(m));
  // "hi santa!" or "thanks so much!" with no real question attached
  if (smallTalk && words <= 6 && !QUESTION_WORD.test(m.replace(smallTalk, ""))) {
    return { retrieve: false, reason: "small_talk" };
  }
  // Chinese, Japanese and Thai don't put spaces between words, so go by length.
  const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(m) && m.length > 6;
  if (words <= 2 && !unspaced && !m.includes("?") && !QUESTION_WORD.test(m)) {
    return { retrieve: false, reason: "too_short" };
  }
  return { retrieve: true, reason: "content_question" };
}

export type RetrievedChunk = {
  id: number;
  source_title: string;
  chunk_index: number;
  content: string;
  score: number;
  vec_rank: number | null;
  kw_rank: number | null;
  vec_distance: number | null;
};

/**
 * Hybrid retrieval: vector (cosine, HNSW) + keyword (Postgres full text),
 * both filtered by persona_id on the one shared table, merged with
 * Reciprocal Rank Fusion (k = 60).
 */
export async function hybridSearch(personaId: string, query: string, topK: number) {
  const { vectors, tokens, costUsd } = await embed([embedQueryText(query)]);
  const qvec = toVector(vectors[0]);
  const { rows } = await db().query<RetrievedChunk>(
    `
    WITH q AS (
      -- OR together the query's lexemes; websearch_to_tsquery would AND them,
      -- which almost never matches a natural-language question.
      SELECT coalesce(
               nullif(string_agg(quote_literal(lexeme), ' | '), '')::text,
               ''
             ) AS expr
        FROM unnest(to_tsvector('english', $3)) AS t(lexeme, positions, weights)
    ),
    kwq AS (
      SELECT CASE WHEN expr = '' THEN NULL ELSE to_tsquery('english', expr) END AS tsq FROM q
    ),
    vec AS (
      SELECT id, embedding <=> $2::vector AS dist,
             row_number() OVER (ORDER BY embedding <=> $2::vector) AS rnk
        FROM knowledge_chunks
       WHERE persona_id = $1
       ORDER BY embedding <=> $2::vector
       LIMIT 20
    ),
    kw AS (
      SELECT k.id, row_number() OVER (ORDER BY ts_rank_cd(k.tsv, kwq.tsq) DESC) AS rnk
        FROM knowledge_chunks k, kwq
       WHERE k.persona_id = $1 AND kwq.tsq IS NOT NULL AND k.tsv @@ kwq.tsq
       ORDER BY ts_rank_cd(k.tsv, kwq.tsq) DESC
       LIMIT 20
    )
    SELECT c.id, c.source_title, c.chunk_index, c.content,
           (coalesce(1.0 / (60 + vec.rnk), 0) + coalesce(1.0 / (60 + kw.rnk), 0))::float AS score,
           vec.rnk::int AS vec_rank, kw.rnk::int AS kw_rank, vec.dist::float AS vec_distance
      FROM vec
      FULL OUTER JOIN kw ON kw.id = vec.id
      JOIN knowledge_chunks c ON c.id = coalesce(vec.id, kw.id)
     ORDER BY score DESC
     LIMIT $4
    `,
    [personaId, qvec, query, topK],
  );
  return { chunks: rows, embedTokens: tokens, embedCostUsd: costUsd };
}
