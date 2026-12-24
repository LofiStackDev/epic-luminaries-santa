# Epic Luminaries prototype

Chat with AI personas by text or voice. Every persona shares one LLM and one
vector index. A persona is only data: a folder in `content/` that becomes a
database row plus knowledge chunks. Adding one needs no code change.

Included persona: **Santa Claus** (`santa`).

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

  DB[("Postgres + pgvector")]
  OpenAI["OpenAI: gpt-6-luna, embeddings"]
  Eleven["ElevenLabs agent: hears, speaks, takes turns"]
  Content["content/slug/"]

  UI --> ChatAPI --> Brain
  Call --> Token
  Call <-->|audio| Eleven
  Eleven -->|"persona:slug:voice"| BrainAPI --> Brain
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

You need Docker and Node.js.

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

3. Open http://localhost:3000. The page after a call is http://localhost:3000/wishlist. There is no home page: `/` shows Santa and
   `/chat/santa` redirects to `/` (both set in `web/next.config.ts`), and every other persona is at `/chat/<slug>`.
4. For calls, give the persona a voice and an agent (next two sections).

The Call button appears for personas that have a voice, but calls fail until the agent exists too.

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

## Set up calls

Calls run on ElevenLabs agents: one private agent per persona, made from the persona's database row. The agent
hears and speaks; every answer comes from our own brain at `VOICE_BRAIN_URL`.

Once, and again after a key changes, store the keys the two services need. This needs a signed-in Vercel CLI
and prints no values:

```powershell
npm --prefix web run voice-secrets
```

Then create or update the agents. Repeat this after you add a persona or change its voice, greeting or language:

```powershell
npm --prefix web run voice-agents
```

ElevenLabs can't reach `localhost`, so a call made on your PC still gets its answers from the online brain.

To use another ElevenLabs workspace or key, copy the key and run `npm --prefix web run eleven-key`; how to run it is
at the top of `web/scripts/eleven-key.ts`. A voice belongs to one workspace, so design it there again, then run
`ingest` and `voice-agents` and redeploy.

**Call limits.** ElevenLabs ends every call after 2 minutes. The page then asks for an email address, which gives
2 more minutes, once per call. The numbers are in `web/src/lib/voice/limits.ts`; run `voice-agents` again after
changing them. To see the addresses and call summaries:

```sql
SELECT created_at, email, summary FROM call_extensions ORDER BY created_at DESC;
```

## Copy emails to a Google Sheet

Optional. Each address and call summary is copied to a Google Sheet a few seconds after it is saved, one row per
call, and so is each wishlist signup. If the sheet can't be reached, the rows go with the next call. It is one way: changes or deletions in the
sheet don't reach the database, and a row deleted from the database stays in the sheet.

1. In the sheet, set **Share > General access** to **Restricted**. The rows hold personal data.
2. Open **Extensions > Apps Script**, replace everything there with
   [Code.gs](web/scripts/google-sheet/Code.gs), and save.
3. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy, allow access,
   and copy the web app URL. The URL works like a password: it lets its holder add rows, not read them.
4. With the URL on the clipboard, run this. It refuses a sheet that anyone with the link can open:

   ```powershell
   Get-Clipboard | npm --prefix web run sheet-connect
   ```

5. After the next deployment the site copies by itself. To send the rows that already exist, from the repo root:

   ```powershell
   vercel env run -e production -- npm --prefix web run sheet-sync
   ```

The rows go to two tabs, "Call emails" and "Wishlist", each made with its first row. You can move their columns and
add your own, but keep the headings.

**When `Code.gs` changes**, replace the script in the sheet too, then use **Deploy > Manage deployments > Edit** and
pick **New version**. That keeps the same URL. Until then, new kinds of rows wait in the database.

## The wishlist page

After a call, Santa's page moves on to `/wishlist`, where visitors can leave an email address. To see the signups:

```sql
SELECT created_at, email, feature, source FROM wishlist_signups ORDER BY created_at DESC;
```

The buttons to the main site use the address in `web/src/lib/site.ts`. With a Google Sheet connected (section above),
each signup is also copied there.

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
| `hello` | Greeting for a visitor who gave a first name. `{name}` is replaced. |
| `farewell` | Two lines shown after a call, for example `["He's sending you to meet his friends,", "the luminaries"]` |
| `media` | `poster` (image), `wave` (intro clip), `idle` and `talk` (call clips). File names in `content/<slug>/media/`, or `https://` URLs. |

Clips play muted and loop. Keep them short, without sound, and under about 1 MB. Ingest and
`npm run build` copy the media folder to `web/public/personas/<slug>/`, which git ignores.

A new persona needs no code. A new *theme* does: a theme is a whole page component, listed in
`src/themes/index.tsx`. It gets the persona and builds on `useChat` and `useCall`, so it only decides how things
look. Keep its CSS inside its own wrapper class, as `.xmas-film` does.

## Environment variables

All of them are listed in [web/.env.example](web/.env.example).

| Variable | Used for |
|---|---|
| `DATABASE_URL` | Any Postgres with pgvector |
| `PG_POOL_MAX` | Database connections per web process |
| `BRAIN_API_KEY` | Bearer token for the brain endpoint |
| `BRAIN_BASE_URL` | Where the test scripts find the brain |
| `VOICE_BRAIN_URL` | Public address of the brain, for the ElevenLabs agents (used by `voice-agents`) |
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
| `ELEVEN_API_KEY` | ElevenLabs calls, agents and voice design |
| `SHEET_WEBHOOK_URL` | Google Sheet that gets a copy of callers' emails (optional, secret) |

## The Vercel site

https://santa.epicluminaries.online (every link needs a login to the Vercel team). The repo is
connected, so a push to `main` deploys. The root folder is `web`, and functions and the Neon database are
in Singapore.

New or changed personas also have to go into the online database. From the repo root, with the folder
linked (`vercel link`):

```powershell
vercel env run -e production -- npm --prefix web run ingest
```

Vercel does not hand out the API keys, so they come from `web/.env.local`. The database address comes from
Vercel.

Then push, so the site gets the persona's pictures and clips. After a schema change, run the same command
with `migrate` first. After a change to a persona's voice, greeting or language, run it with `voice-agents` too.

### Moving to another Vercel project

`npm run vercel-settings` copies the settings to a new project; how to run it is at the top of
`web/scripts/vercel-settings.ts`. In the new project, set the root folder to `web`. Then point the calls at it: put
its address in `VOICE_BRAIN_URL`, run `voice-secrets` with the same two arguments, and run `voice-agents`. The Neon database was created
through the first project (`epic-luminaries`, team Breach) and is still used, so don't delete that project before
the database has been moved.

### Changing the site's address

Calls stop working if the old address is removed first, because the ElevenLabs agents call the site by its address.
Add the new address, put it in `VOICE_BRAIN_URL`, run `voice-agents`, make a test call, and only then remove the old one.

### The old voice worker

`agent/` is the earlier voice worker for LiveKit Cloud. The hosted copy was deleted on 23 December 2026, and the
site no longer has the code to call it. The folder is kept for reference only.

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

**Voice calls.** ElevenLabs charges $0.08 a minute, with long silences nearly free, so a full 2-minute call is
about $0.16 and an extended one $0.32. The Starter plan includes 75 minutes a month and 6 calls at once. Up to 18
at once are accepted, and the extra ones cost double. The answers and the call summary add well under $0.01.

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
| `npx tsx scripts/dev/persona-isolation.ts` | dev server, OpenAI key and the test persona in the **local** database (command at the top of the file), about $0.002 |

