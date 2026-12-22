# Epic Luminaries prototype

Chat with AI personas by text or voice. Every persona shares one LLM and one
vector index. A persona is only data: a folder in `content/` that becomes a
database row plus knowledge chunks. Adding one needs no code change.

Included personas: **Santa Claus** (`santa`) and **Odessa Quill** (`odessa-quill`),
a fictional lighthouse keeper.

See [PROGRESS.md](PROGRESS.md) for what has been tested, decisions and open risks.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Chat page /chat/slug"]
    Call["Call button"]
  end

  subgraph Web["web/ (Next.js)"]
    ChatAPI["/api/chat"]
    Token["/api/voice/token"]
    BrainAPI["/api/brain/v1/chat/completions"]
    Brain["Brain: gate, retrieval, history, prompt"]
  end

  subgraph Agent["agent/ (Python worker)"]
    Worker["LiveKit Agents: VAD, turn detector"]
  end

  DB[("Postgres + pgvector")]
  OpenAI["OpenAI: gpt-6-luna, embeddings"]
  LiveKit["LiveKit Cloud"]
  Eleven["ElevenLabs: Scribe STT, Flash TTS"]
  Content["content/slug/"]

  UI --> ChatAPI --> Brain
  Call --> Token
  Call <-->|audio| LiveKit <-->|audio| Worker
  Worker <--> Eleven
  Worker -->|"persona:slug:voice"| BrainAPI --> Brain
  Brain <--> DB
  Brain <--> OpenAI
  Content -->|npm run ingest| DB
```

One brain request:

1. Load the persona named in `model` (`persona:<slug>:text` or `persona:<slug>:voice`).
2. The retrieval gate skips small talk such as "hi" or "thanks".
3. Hybrid search (vector + keyword) returns the top 3 chunks, filtered by `persona_id`.
4. Build the prompt: fixed rules and persona prompt, then the summary of older turns, then recent turns, then the new message with its notes.
5. Stream the answer and write tokens and cost to `usage_log`.

## Run it locally

You need Docker, Node.js, Python 3.10 to 3.14 and [uv](https://docs.astral.sh/uv/).

1. Copy `web/.env.example` to `web/.env.local` and fill in the keys.
2. Start the database, load the personas and start the web app:

   ```powershell
   docker compose up -d
   cd web
   npm install
   npm run migrate
   npm run ingest
   npm run dev
   ```

3. Open http://localhost:3000.
4. For voice, give the persona a voice (next section), then start the worker in a second terminal:

   ```powershell
   cd agent
   uv sync
   uv run agent.py download-files
   uv run agent.py dev
   ```

The Call button only appears for personas that have a `voice_id`.

## Give a persona a voice

Each persona gets an original voice designed from the `voice_design` text in its
`persona.json`. Never clone a real person.

**Free plan.** The API cannot create voices or use Voice Library voices, but it
can use a voice you designed on the website:

1. On elevenlabs.io, open Voices and design a new voice.
2. Paste in `description` and `sample_text` from `voice_design`, then save the
   one you like. It takes one of your voice slots.
3. Copy its voice ID, then run:

```powershell
cd web
npm run voice -- santa <voice_id>
npm run ingest -- santa
```

**Paid plan.** The script can design the voice for you (not tested here):

```powershell
npm run voice -- santa
npm run voice -- santa 2
npm run ingest -- santa
```

The first command saves previews in `web/.voice-previews/santa/`. The second
saves the one you like, here number 2.

## Add a persona

1. Create `content/<slug>/persona.json`:

   | Field | Required | Meaning |
   |---|---|---|
   | `slug` | yes | Lowercase letters, digits and hyphens. Used in the URL. |
   | `name` | yes | Display name |
   | `system_prompt` | yes | Who they are, how they talk, and their safety rules |
   | `greeting` | yes | First message, also spoken at the start of a call |
   | `era` | no | Short line under the name |
   | `language` | no | Language code, default `en`. `multi` understands and speaks any supported language |
   | `suggested_questions` | no | Question chips |
   | `voice_design` | no | `description` and `sample_text` (100 to 1,000 characters) |
   | `voice_id` | no | ElevenLabs voice. `npm run voice` fills it in. |
   | `tts_model` | no | For example `eleven_v4_turbo` (90+ languages) or `eleven_flash_v2_5` (32 languages, no Bengali) |
   | `appearance` | no | Page look and copy, see below |

2. Add knowledge as `.md` files in the same folder. Start each with a `# Title`, and give each file a different title.
3. Run `npm run ingest -- <slug>` from `web/`.
4. Open `/chat/<slug>`. A running server picks up changes to an existing persona within 60 seconds.

Ingest is safe to repeat. It only embeds chunks that changed.

### Appearance

Every field in `appearance` is optional. Without it the page uses the default cream look, copy built from
the name, and a monogram of the initials as the portrait.

| Field | Meaning |
|---|---|
| `theme` | A theme name. `christmas` is the only one so far. |
| `tag` | Label beside the logo |
| `status` | Line above the headline |
| `headline` | Two parts, for example `["Santa is", "on the line"]`. The second is in the accent style. |
| `lede` | Paragraph under the headline |
| `role`, `epithet`, `quote` | Text on the portrait card |
| `note` | Small print under the form |
| `media` | `poster` (image), `wave` (intro clip), `idle` and `talk` (call clips). File names in `content/<slug>/media/`, or `https://` URLs. |

Clips play muted and loop. Keep them short, without sound, and under about 1 MB. Ingest and
`npm run build` copy the media folder to `web/public/personas/<slug>/`, which git ignores.

A new persona needs no code. A new *theme* does: add its colours as `.lum[data-theme="<name>"]` in a CSS
file imported by `src/app/layout.tsx`, and its optional decoration to the list in `src/themes/index.tsx`.

## Environment variables

All of them are listed in [web/.env.example](web/.env.example). The agent reads
`agent/.env` if it exists, then `web/.env.local`.

| Variable | Used for |
|---|---|
| `DATABASE_URL` | Any Postgres with pgvector |
| `PG_POOL_MAX` | Database connections per web process |
| `BRAIN_API_KEY` | Bearer token for the brain endpoint |
| `BRAIN_BASE_URL` | Where the agent finds the brain |
| `LLM_PRIMARY_BASE_URL`, `LLM_PRIMARY_API_KEY`, `LLM_PRIMARY_MODEL` | Chat model (any OpenAI-compatible provider) |
| `LLM_PRIMARY_EXTRA_BODY` | Extra request fields as JSON; turns reasoning off |
| `LLM_PRIMARY_MAX_TOKENS_PARAM` | Name of the output limit field |
| `LLM_PRIMARY_PRICING` | USD per 1M tokens as JSON, for cost estimates |
| `LLM_PRIMARY_TIMEOUT_MS` | Longest wait for the first token |
| `EMBED_BASE_URL`, `EMBED_API_KEY`, `EMBED_MODEL` | Embeddings |
| `EMBED_DIM` | Vector size; must match the database column |
| `EMBED_PRICE_PER_MTOK` | Embedding price, for cost estimates |
| `EMBED_QUERY_TEMPLATE`, `EMBED_DOC_TEMPLATE` | Text sent for embedding |
| `TEXT_MAX_TOKENS`, `VOICE_MAX_TOKENS` | Reply length limits |
| `RETRIEVAL_TOP_K` | Chunks per answer |
| `HISTORY_KEEP_TURNS`, `HISTORY_FOLD_BLOCK`, `SUMMARY_MAX_TOKENS` | Recent turns kept, and how older ones are summarised |
| `CHAT_RATE_LIMIT_PER_MIN` | Per-IP limit on `/api/chat` |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | LiveKit Cloud project |
| `LIVEKIT_AGENT_NAME` | Must be the same for the web app and the worker |
| `ELEVEN_API_KEY` | ElevenLabs speech-to-text, text-to-speech and voice design |
| `STT_MODEL` | Speech-to-text model |
| `VOICE_IDLE_TIMEOUT_S` | Silence before the call ends |
| `VOICE_PREEMPTIVE_GENERATION` | `1` lowers latency but makes extra billed LLM calls |
| `STT_PRICE_PER_HOUR`, `TTS_PRICE_PER_1K_CHARS` | Voice prices, for cost estimates |

## The Vercel site

https://epic-luminaries-three.vercel.app (every link needs a login to the Vercel team). The repo is
connected, so a push to `master` deploys. The root folder is `web`, and functions and the Neon database are
in Singapore.

New or changed personas also have to go into the online database. From the repo root, with the folder
linked (`vercel link`):

```powershell
vercel env run -e production -- npm --prefix web run ingest
```

Vercel does not hand out the API keys, so they come from `web/.env.local`. The database address comes from
Vercel.

Then push, so the site gets the persona's pictures and clips. After a schema change, run the same command
with `migrate` first.

### The hosted voice worker

Calls from the site are answered by `agent/`, hosted on LiveKit Cloud in Mumbai (agent id in
`agent/livekit.toml`). It is registered as `luminary-voice-cloud`; a worker on your PC uses `luminary-voice`,
so the two never take each other's calls. The site picks one through `LIVEKIT_AGENT_NAME`.

A push to GitHub does not update the worker. After changing `agent/`, run this in `agent/`:

```powershell
lk agent deploy
```

`lk agent status` and `lk agent logs` show how it is doing. Its secrets are `ELEVEN_API_KEY`, `BRAIN_API_KEY`,
`DATABASE_URL` (Neon), `BRAIN_BASE_URL`, `LIVEKIT_AGENT_NAME` and `VERCEL_PROTECTION_BYPASS`, the Vercel token
that lets it past the site's login. Change them with `lk agent update-secrets --secrets-file <file>`.

The free LiveKit plan allows one hosted worker, 1,000 call minutes a month and 5 calls at once. Past that,
calls fail instead of costing money. An idle worker goes to sleep, and the next call then waits 10 to 20
seconds longer.

## What it costs

From `usage_log` after the test conversations on 2026-12-22 (gpt-6-luna,
text-embedding-3-small). These are estimates from token counts and list prices.

| Item | Rows | Average |
|---|---|---|
| Santa, text reply | 10 | $0.00022 |
| Odessa, text reply | 3 | $0.00019 |
| Reply written for voice (LLM only) | 2 | $0.00023 |
| Summary of older turns | 1 | $0.00004 |
| Loading all of Santa's knowledge | once | $0.00009 |

That is about $0.22 per 1,000 text replies.

**Voice calls.** A 70-second test call (greeting, two answers, 30 seconds of
silence) cost about $0.03 at list prices, nearly all of it text-to-speech:
$0.04 per 1,000 characters spoken, against $0.22 per hour for speech-to-text. A
call with more talking and less silence costs more per minute. On the ElevenLabs
free plan, four test calls plus the voice samples used about 1,040 of the 10,000
monthly credits.

Current totals:

```powershell
docker exec epic-luminaries-db psql -U epic -d epic -c "SELECT p.slug, u.channel, u.kind, count(*), round(sum(u.est_cost_usd), 6) AS usd FROM usage_log u JOIN personas p ON p.id = u.persona_id GROUP BY 1, 2, 3 ORDER BY 1, 2, 3"
```

## Tests

From `web/`:

| Command | Needs |
|---|---|
| `npm run typecheck`, `npm run lint` | nothing |
| `npx tsx scripts/dev/unit-checks.ts` | nothing |
| `npx tsx scripts/dev/brain-live.ts` | dev server and OpenAI key, about $0.002 |
| `npx tsx scripts/dev/persona-isolation.ts` | dev server and OpenAI key, about $0.001 |

From `agent/`, with the web app and the worker running:

| Command | Needs |
|---|---|
| `uv run python tests/live_call.py` | all keys, about $0.03. A scripted caller checks the greeting, an answer, interruption and the silence hang-up. |
