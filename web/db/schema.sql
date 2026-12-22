-- Epic Luminaries schema. Idempotent: safe to run on every migrate.
-- __EMBED_DIM__ is replaced by the migrate script with EMBED_DIM (default 768).

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- One row per persona. Personas are data: adding one never needs code.
CREATE TABLE IF NOT EXISTS personas (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                text NOT NULL UNIQUE,
  name                text NOT NULL,
  era                 text,
  language            text NOT NULL DEFAULT 'en',
  system_prompt       text NOT NULL,
  greeting            text NOT NULL,
  suggested_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  voice_id            text,
  tts_model           text,
  appearance          jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at          timestamptz NOT NULL DEFAULT now()
);

-- Look and page copy, all optional: see src/lib/appearance.ts.
ALTER TABLE personas ADD COLUMN IF NOT EXISTS appearance jsonb NOT NULL DEFAULT '{}'::jsonb;

-- The persona's private ElevenLabs agent, filled in by `npm run voice-agents`.
ALTER TABLE personas ADD COLUMN IF NOT EXISTS voice_agent_id text;

-- One row per call that was extended by leaving an email address.
CREATE TABLE IF NOT EXISTS call_extensions (
  call_id    uuid PRIMARY KEY,                        -- one extension per call
  persona_id uuid REFERENCES personas(id) ON DELETE SET NULL,
  email      text NOT NULL,
  summary    text,                                    -- of the call: its first part at sign-up, all of it at the end
  created_at timestamptz NOT NULL DEFAULT now()
);

-- For the copy in the Google Sheet: a row is sent when it is newer than its last copy.
ALTER TABLE call_extensions ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE call_extensions ADD COLUMN IF NOT EXISTS sheet_synced_at timestamptz;

-- Signups from the wishlist page. Everyone here ticked the consent box: aged 13
-- or older, or a parent, and happy to get emails from Epic Luminaries about it.
CREATE TABLE IF NOT EXISTS wishlist_signups (
  email      text PRIMARY KEY,                        -- lower case
  feature    text,                                    -- talk | books | memorial | all: what they would use first
  source     text,                                    -- the persona they came from
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE wishlist_signups ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE wishlist_signups ADD COLUMN IF NOT EXISTS sheet_synced_at timestamptz;

-- ONE shared chunk table and ONE shared vector index for every persona,
-- always filtered by persona_id. Never a table or collection per persona.
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id           bigserial PRIMARY KEY,
  persona_id   uuid NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
  source_title text NOT NULL,
  chunk_index  int  NOT NULL,
  content      text NOT NULL,
  content_hash text NOT NULL,
  embedding    vector(__EMBED_DIM__) NOT NULL,
  tsv          tsvector GENERATED ALWAYS AS (
                 setweight(to_tsvector('english', coalesce(source_title, '')), 'A') ||
                 setweight(to_tsvector('english', content), 'B')
               ) STORED,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (persona_id, source_title, chunk_index)
);

CREATE INDEX IF NOT EXISTS knowledge_chunks_persona_idx ON knowledge_chunks (persona_id);
CREATE INDEX IF NOT EXISTS knowledge_chunks_tsv_idx ON knowledge_chunks USING gin (tsv);
CREATE INDEX IF NOT EXISTS knowledge_chunks_embedding_idx
  ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);

-- Every LLM call and every voice call writes one row.
CREATE TABLE IF NOT EXISTS usage_log (
  id                  bigserial PRIMARY KEY,
  created_at          timestamptz NOT NULL DEFAULT now(),
  persona_id          uuid REFERENCES personas(id) ON DELETE SET NULL,
  channel             text NOT NULL CHECK (channel IN ('text', 'voice')),
  kind                text NOT NULL DEFAULT 'chat',   -- chat | summary | embed | voice_call
  model               text,
  input_tokens        int NOT NULL DEFAULT 0,          -- uncached input tokens
  cached_input_tokens int NOT NULL DEFAULT 0,
  output_tokens       int NOT NULL DEFAULT 0,
  voice_seconds       numeric(10,2) NOT NULL DEFAULT 0,
  est_cost_usd        numeric(14,9) NOT NULL DEFAULT 0,
  meta                jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- Older databases had 6 decimals, which rounds a single query embedding to 0.
ALTER TABLE usage_log ALTER COLUMN est_cost_usd TYPE numeric(14,9);

CREATE INDEX IF NOT EXISTS usage_log_persona_created_idx ON usage_log (persona_id, created_at);

-- Rolling conversation summaries, keyed by a hash of the folded turns, so a
-- stateless brain can reuse a summary instead of paying for it every turn.
CREATE TABLE IF NOT EXISTS conversation_summaries (
  key        text PRIMARY KEY,
  persona_id uuid REFERENCES personas(id) ON DELETE CASCADE,
  summary    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
