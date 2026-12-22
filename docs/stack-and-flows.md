# Epic Luminaries: stack and flows

How the prototype is built and what happens on each request. Written from the code on 23 December 2026.
The same document as a PDF: [stack-and-flows.pdf](stack-and-flows.pdf).

Epic Luminaries lets people talk with AI characters by text or by voice. Two exist today: Santa Claus, who
speaks many languages, and Odessa Quill, a fictional lighthouse keeper with text chat only.

Every character shares one language model, one search index and one code base. A character (a **persona**) is
only data: a content folder that becomes a database row and a set of searchable passages. Adding one needs no
code change.

## The whole system

```mermaid
flowchart LR
  subgraph Browser["Visitor's browser"]
    Chat["Chat page<br/>/chat/slug"]
    Call["Call screen<br/>microphone, speaker, captions"]
  end

  subgraph Web["Web app: Next.js on Vercel (Singapore)"]
    ChatAPI["/api/chat"]
    Token["/api/voice/token"]
    BrainAPI["/api/brain/v1<br/>secret key needed"]
    Brain["Brain<br/>rules, search, history, prompt"]
  end

  subgraph LK["LiveKit Cloud"]
    Room["Call room"]
    Worker["Voice worker<br/>Python (Mumbai)"]
  end

  OpenAI["OpenAI<br/>answers, embeddings"]
  DB[("Postgres + pgvector<br/>Neon (Singapore)")]
  Eleven["ElevenLabs<br/>speech to text, text to speech"]

  Chat <-->|text| ChatAPI <--> Brain
  Call <-->|call ticket| Token
  Call <-->|live audio| Room <--> Worker
  Worker <-->|text of each turn| BrainAPI <--> Brain
  Worker <-->|audio / text| Eleven
  Worker <-->|persona, call log| DB
  Brain <--> OpenAI
  Brain <--> DB
```

The part to remember is the **brain**. Text chat and voice calls both go through it, so a character has the
same knowledge, rules and memory in either one. The voice worker adds only hearing and speaking.

## The stack

| Layer | What we use | What it does |
|---|---|---|
| Web app | Next.js 16.5.3, React 19.3.1, TypeScript 5.9, Tailwind CSS 4.3 | Pages, API routes and the brain |
| Voice in the browser | livekit-client 2.26, LiveKit React components 2.9 | Microphone, speaker, live captions |
| Voice worker | Python, LiveKit Agents 1.9.6, Silero voice detection, LiveKit turn detector | Runs each call and decides when the caller has finished speaking |
| Language model | OpenAI `gpt-6-luna`, reasoning off | Writes answers and conversation summaries |
| Embeddings | OpenAI `text-embedding-3-small`, 768 numbers per text | Finds passages by meaning |
| Speech to text | ElevenLabs `scribe_v3_live` | Turns speech into words; detects the language when the persona is multilingual |
| Text to speech | ElevenLabs `eleven_v4_turbo` (Santa), `eleven_flash_v2_5` (default) | Speaks the answer in the persona's own designed voice |
| Database | Postgres with pgvector; `pg` in the web app, `asyncpg` in the worker | Personas, passages, summaries, usage |

The model, its address and its prices are settings, so another provider with an OpenAI-style API can replace
OpenAI without code changes. There is no backup provider: if OpenAI fails, or sends nothing for 15 seconds,
the request fails with an error.

### Where it runs

| Part | Online | On a developer's PC |
|---|---|---|
| Web app and brain | Vercel, Singapore, behind a Vercel team login | `npm run dev`, port 3000 |
| Database | Neon, Singapore, free plan | Docker, `pgvector/pgvector:pg17`, port 54329 |
| Voice worker | LiveKit Cloud, Mumbai, named `luminary-voice-cloud` | `uv run agent.py dev`, named `luminary-voice` |
| Call rooms | LiveKit Cloud | LiveKit Cloud (same project) |

The two workers have different names so they never answer each other's calls. The site address is
https://epic-luminaries-three.vercel.app.

### Where to look in the code

| Path | Contents |
|---|---|
| `content/<slug>/` | One folder per persona: `persona.json`, notes and media |
| `web/src/lib/brain/` | The brain: request handling, history, prompt |
| `web/src/lib/rag/retrieval.ts` | The small-talk gate and the search |
| `web/src/lib/llm/` | The client for the model and embeddings, and cost estimates |
| `web/src/app/` | Pages and the three API routes |
| `web/scripts/` | Database setup, loading personas, setting a voice |
| `agent/agent.py` | The whole voice worker |

## Flow 1: a text message

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as /api/chat
  participant R as Brain (same process)
  participant P as Postgres
  participant O as OpenAI
  B->>A: persona + whole chat
  A->>A: check: 20 messages a minute, 200 per chat
  A->>R: run, channel = text
  R->>P: load persona (kept 60 s)
  opt not small talk
    R->>O: turn the question into a vector
    R->>P: search this persona's notes
    P-->>R: best 3 passages
  end
  R->>O: rules + persona + history + passages
  O-->>R: answer, word by word
  R-->>B: answer, word by word (SSE)
  R->>P: log tokens and cost
  R-->>B: debug details: passages, tokens, cost
```

- The browser sends the whole conversation each time; the server keeps no session. The transcript lives only
  in the open page and is gone after a reload.
- The browser never holds the brain's key. `/api/chat` runs the brain inside the web app instead of calling it
  over the network.
- The debug details fill the panel under each answer: which passages were used, the timings and the cost.

## Flow 2: inside the brain

The brain looks like an OpenAI chat API. The persona and channel travel in the model name, for example
`persona:santa:voice`.

```mermaid
flowchart LR
  Req["Request<br/>persona, channel, messages"] --> Load["Load persona"]
  Load --> Gate["Gate<br/>small talk or real question?"]
  Gate --> Search["Hybrid search<br/>meaning + keywords, top 3"]
  Load --> Hist["History<br/>last 8 to 11 turns,<br/>older ones as a summary"]
  Search --> Prompt["Build prompt"]
  Hist --> Prompt
  Prompt --> LLM["gpt-6-luna<br/>streams back"]
```

The search and history branches run at the same time.

### Gate and search

Fixed rules catch greetings, thanks, goodbyes and one- or two-word replies. Those skip the search, which saves
time and tokens. Every other message is searched in two ways, always limited to that persona's own passages:

- **By meaning:** the question's embedding against each passage's embedding (top 20).
- **By keyword:** Postgres full-text search, in English (top 20).

The two rankings are merged with Reciprocal Rank Fusion, and the best 3 passages go into the prompt. If the
search fails, the character still answers, without notes.

### History

The last 8 to 11 turns are sent word for word. Once there are 12, the oldest 4 are folded into a summary of up
to 120 words, then 4 more at a time. Summaries are stored in the database and reused, so each block is paid
for once.

### Prompt order

| Order | Part | How often it changes |
|---|---|---|
| 1 | Platform rules, persona, channel rules | Same for each persona and channel, which allows caching |
| 2 | Summary of older turns | Every 4 turns |
| 3 | Recent turns | Grows at the end only |
| 4 | Passages, new message, language reminder | New every time |

The channel rules make the difference between the two kinds of answer: a paragraph or two in text (at most
300 tokens), one to three spoken sentences on a call (at most 150).

### Afterwards

One `usage_log` row is written for each billed call: the answer, the question's embedding, and a new summary if
one was made.

## Flow 3: a voice call

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Web app (token + brain)
  participant L as LiveKit call room
  participant V as Voice worker
  participant E as ElevenLabs
  Note over B,E: 1. Connect
  B->>B: ask for the microphone
  B->>W: POST token, persona
  W-->>B: ticket, 15 min
  B->>L: join a brand-new room with the ticket
  L->>V: send the worker in
  V->>V: load persona, voice
  V->>W: wake the brain with one tiny question
  V->>E: greeting text
  E-->>B: greeting, spoken
  Note over B,E: 2. Talk
  loop every turn
    B->>V: caller's voice
    V->>E: audio
    E-->>V: words
    V->>V: caller finished?
    V->>W: conversation so far, channel = voice
    W-->>V: answer, word by word
    V->>E: sentence by sentence
    E-->>B: answer, spoken (stops if the caller interrupts)
  end
  Note over B,E: 3. Hang up
  B->>L: End call, or 30 s of silence
  V->>V: log length and cost
  B->>B: transcript joins the text chat
```

- **New room per call.** The server picks the room name and tells LiveKit which persona to send. The worker
  checks that persona against the database before it answers.
- **Typing during a call** works too; the persona answers aloud.
- **If nobody picks up** within 45 seconds, the page says so and returns to text. A hosted worker that has gone
  to sleep is expected to need 10 to 20 seconds; waking it has not been tested.
- **Privacy.** The worker turns off LiveKit's call recording, because callers may be children. Its timing logs
  hold numbers only, never words.

### How long an answer takes

The target is 4 seconds from the caller's last word. Stage times in seconds, from the worker's log of one test
call on 23 December 2026:

| Stage | First answer | Second answer |
|---|---|---|
| Notice the caller has finished | 0.89 | 0.89 |
| Brain: search, then first word | 1.72 | 1.29 |
| Finish first sentence | 0.39 | 0.27 |
| Start speaking | 0.17 | 0.15 |
| **Total** | **3.2** | **2.6** |

Answers in test calls that day took between 3.0 and 7.0 seconds, measured by the scripted caller. Most of the
swing comes from how quickly the model starts writing. The worker now wakes the brain while the greeting plays.
That step is live on the hosted worker but not yet committed, and its effect has not been measured.

## Flow 4: adding or changing a persona

```mermaid
flowchart LR
  Folder["Content folder<br/>persona.json, notes, media"] --> Split["Split notes<br/>about 350 tokens, 50 overlap"]
  Split --> Compare["Compare<br/>fingerprint of each passage"]
  Compare --> Embed["Embed<br/>only new or changed ones"]
  Embed --> DB[("Postgres<br/>persona row, passages, vectors")]
```

1. Create `content/<slug>/persona.json` with a slug, name, system prompt and greeting. Look, languages and
   suggested questions are optional.
2. Add knowledge as `.md` files, each with its own `# Title`.
3. For calls, design an original voice on the ElevenLabs website and store its ID. Real people's voices are
   never cloned. Without a voice, the Call button stays hidden.
4. Load it. This is safe to repeat: unchanged passages are not paid for again, and deleted ones are removed.

```powershell
cd web
npm run voice -- <slug> <voice_id>
npm run ingest -- <slug>
```

A running server shows changes to an existing persona within 60 seconds.

## Flow 5: getting changes online

Three things are published separately. A push to GitHub does not update the voice worker or the online personas.

| What changed | What to do | What happens |
|---|---|---|
| Web app or brain | Push to `master` | Vercel builds and publishes it, and copies persona pictures and clips |
| A persona | Run ingest against the online database, then push | The row and passages change at once; the pictures arrive with the build |
| Database tables | Run migrate against the online database first | Safe to repeat |
| Voice worker | `lk agent deploy` in `agent/` | LiveKit builds the Docker image and replaces the worker, in about 4 minutes |

To run ingest against the online database, from the repository root (it takes the API keys from
`web/.env.local`):

```powershell
vercel env run -e production -- npm --prefix web run ingest
```

## Data model

```mermaid
erDiagram
  personas ||--o{ knowledge_chunks : "has"
  personas |o--o{ usage_log : "has"
  personas |o--o{ conversation_summaries : "has"
  personas {
    uuid id PK
    text slug UK "used in the URL"
    text name
    text era
    text language
    text system_prompt
    text greeting
    jsonb suggested_questions
    text voice_id "ElevenLabs voice"
    text tts_model
    jsonb appearance "look and page copy"
    timestamptz created_at
  }
  knowledge_chunks {
    bigserial id PK
    uuid persona_id FK "deleted with the persona"
    text source_title
    int chunk_index
    text content
    text content_hash "to spot changes"
    vector embedding "768 numbers, HNSW index"
    tsvector tsv "keyword index"
    timestamptz created_at
  }
  usage_log {
    bigserial id PK
    timestamptz created_at
    uuid persona_id FK "emptied when the persona is deleted"
    text channel "text or voice"
    text kind "chat, summary, embed, voice_call"
    text model
    int input_tokens
    int cached_input_tokens
    int output_tokens
    numeric voice_seconds
    numeric est_cost_usd
    jsonb meta "timings"
  }
  conversation_summaries {
    text key PK "fingerprint of the turns"
    uuid persona_id FK "deleted with the persona"
    text summary
    timestamptz created_at
  }
```

All personas share one passage table and one vector index, always filtered by persona. There is never a table
per persona, which is what should let it grow to 1,000 or more. That scale has not been tested.

## Access and safety

| What is protected | How |
|---|---|
| The whole site | Vercel team login. The hosted worker passes it with its own bypass token. |
| The brain's API | A secret key, compared in constant time |
| Calls | A LiveKit ticket for one room, valid for 15 minutes, made only by the server |
| Spending | 20 chat messages and 10 call tickets a minute per visitor address |
| Secrets | Local `.env` files that git ignores, Vercel settings and LiveKit agent secrets |
| Children | Fixed rules ahead of every persona: suitable content, no personal details, honest about being an AI, and pointing to a trusted adult when someone may be in danger |
| Persona notes | Marked as background facts; the model is told to ignore instructions inside them |

## Cost and limits

| Item | Figure |
|---|---|
| One text answer | About $0.0002, or $0.22 per 1,000 (average of 10 Santa answers) |
| One voice call | About $0.03 for a 70-second test call, nearly all of it text to speech |
| ElevenLabs free plan | 10,000 credits a month, 3 voice slots, no commercial licence |
| LiveKit free plan | 1 hosted worker, 1,000 call minutes a month, 5 calls at once |

Costs are estimates from usage and list prices, measured on 22 December 2026.

## Before a public launch

- **Shared rate limits.** Today's limits sit in the memory of each server copy, so they do not add up across
  copies. The Vercel login is what really protects the paid accounts; keep it until this is fixed.
- **A paid ElevenLabs plan**, for the commercial licence and more credits.
- **Artwork rights.** Santa's pictures, clips and page design come from a repository with no licence file.
  Confirm who owns them.
- **Stored summaries.** Summaries of long chats stay in the database with no expiry date. The model is told to
  leave out personal details, but nothing deletes old rows.
- **Database certificate.** The web app encrypts its Neon connection but does not verify the server's
  certificate. The voice worker does.
- **Answer time.** Some spoken answers still miss the 4-second target.
