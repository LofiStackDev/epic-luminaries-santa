# Epic Luminaries: stack and flows

How the prototype is built and what happens on each request. Checked against the code on 23 December 2026
(the version with the forest film and the wishlist page).
The same document as a PDF: [stack-and-flows.pdf](stack-and-flows.pdf).

Epic Luminaries lets people talk with AI characters by text or by voice. One exists today: Santa Claus, who
speaks many languages. The site's address opens his page.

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
    Token["/api/voice/token<br/>/api/voice/ended"]
    BrainAPI["/api/brain/v1<br/>secret key needed"]
    Brain["Brain<br/>rules, search, history, prompt"]
  end

  OpenAI["OpenAI<br/>answers, embeddings"]
  DB[("Postgres + pgvector<br/>Neon (Singapore)")]
  Eleven["ElevenLabs agent<br/>one per persona: hears, speaks, takes turns"]

  Chat <-->|text| ChatAPI <--> Brain
  Call <-->|call ticket| Token
  Call <-->|live audio| Eleven
  Eleven <-->|text of each turn| BrainAPI <--> Brain
  Token <-->|email, call summary, call log| DB
  Brain <--> OpenAI
  Brain <--> DB
```

The part to remember is the **brain**. Text chat and voice calls both go through it, so a character has the
same knowledge, rules and memory in either one. The ElevenLabs agent adds only hearing and speaking.

### What a visitor sees

There is one page per persona, `/chat/<slug>`. Moving between its screens does not reload the page, so the
conversation carries over. Santa's page ends at a second page, `/wishlist`.

```mermaid
flowchart LR
  Home["/"] -->|redirect| Intro["Intro<br/>walk to the cabin, first name"]
  Intro -->|write| Chat["Text chat<br/>suggested questions"]
  Intro -->|knock and call| Phone["Voice call<br/>2 minutes"]
  Chat -->|Call| Phone
  Phone -->|time is up| Popup["Popup<br/>email for 2 more minutes"]
  Popup -->|valid address, once| Phone
  Popup -->|End call| Bye["Farewell<br/>5 seconds"]
  Phone -->|call ends| Bye
  Bye -->|by itself| Wish["Wishlist page<br/>email signup"]
  Bye -->|stay and write, transcript added| Chat
```

If a call can't start or is cut off, for example because the microphone is blocked, the visitor goes back to the
screen they called from, with a short message, and there is no farewell. The first name is used
in the greeting and goes along to the model with the conversation. The page keeps it in the browser until the
tab is closed.

This look is the `christmas` **theme**. A theme is a complete page that a persona picks by name. A persona without
one gets the plain cream page: intro with suggested questions, chat and call, and back to the chat after a call.

## The stack

| Layer | What we use | What it does |
|---|---|---|
| Web app | Next.js 16.5.3, React 19.3.1, TypeScript 5.9, Tailwind CSS 4.3 | Pages, API routes and the brain |
| Motion | GSAP 3.15, Lenis 1.3, Three.js 0.188 | The scroll film, the wishlist page's movement and its portrait of dots |
| Voice in the browser | `@elevenlabs/client` 1.44 | Microphone, speaker, live captions |
| Voice calls | ElevenLabs agents, one private agent per persona | Runs each call and decides when the caller has finished speaking |
| Language model | OpenAI `gpt-6-luna`, reasoning off | Writes answers and conversation summaries |
| Embeddings | OpenAI `text-embedding-3-small`, 768 numbers per text | Finds passages by meaning |
| Speech to text | ElevenLabs `scribe_v3_live` | Turns speech into words; follows the caller's language |
| Text to speech | ElevenLabs `eleven_v4_turbo` (Santa), `eleven_flash_v2_5` (default) | Speaks the answer in the persona's own designed voice |
| Database | Postgres with pgvector | Personas, passages, summaries, callers' email addresses, usage |

The model, its address and its prices are settings, so another provider with an OpenAI-style API can replace
OpenAI without code changes. There is no backup provider: if OpenAI fails, or sends nothing for 15 seconds,
the request fails with an error.

### Where it runs

| Part | Online | On a developer's PC |
|---|---|---|
| Web app and brain | Vercel, Singapore, behind a Vercel team login | `npm run dev`, port 3000 |
| Database | Neon, Singapore, free plan | Docker, `pgvector/pgvector:pg17`, port 54329 |
| Voice agents | ElevenLabs | The same agents; they always use the online brain |

The site address is https://santa.epicluminaries.online. The earlier voice worker on LiveKit
Cloud was deleted on 23 December 2026.

### The API

| Route | Who calls it | What it does |
|---|---|---|
| `POST /api/chat` | The page | Answers a typed message |
| `POST /api/voice/token` | The page | Starts a call, or adds 2 minutes for an email address |
| `POST /api/voice/ended` | The page | Logs the length of a call and completes its summary |
| `POST /api/wishlist` | The wishlist page | Saves an email address for the wishlist |
| `POST /api/brain/v1/chat/completions` | The ElevenLabs agent, with the secret key | Answers a spoken turn |
| `GET /api/brain/v1/models` | Anyone with the secret key | Lists the personas |

### Where to look in the code

| Path | Contents |
|---|---|
| `content/<slug>/` | One folder per persona: `persona.json`, notes and media |
| `web/src/lib/brain/` | The brain: request handling, history, prompt |
| `web/src/lib/rag/retrieval.ts` | The small-talk gate and the search |
| `web/src/lib/llm/` | The client for the model and embeddings, and cost estimates |
| `web/src/app/` | The chat page, the wishlist page and the API routes |
| `web/src/app/chat/[slug]/useCall.ts`, `useChat.ts` | The call and the chat without any look; every theme uses them |
| `web/src/themes/` | Page designs that personas can share, such as the Christmas one |
| `web/src/lib/voice/` | Call limits, call tickets, call summaries |
| `web/src/lib/sheet.ts` | The copy to the Google Sheet |
| `web/scripts/` | Database setup, loading personas, setting a voice, creating the voice agents |
| `agent/agent.py` | The earlier LiveKit voice worker, not in use |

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
  R-->>B: debug details in development: passages, tokens, cost
```

- The browser sends the whole conversation each time; the server keeps no session. The transcript lives only
  in the open page and is gone after a reload.
- The browser never holds the brain's key. `/api/chat` runs the brain inside the web app instead of calling it
  over the network.
- In development only, a panel under each answer shows which passages were used, the timings and the cost.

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
  participant E as ElevenLabs agent
  participant P as Postgres
  Note over B,P: 1. Connect
  B->>B: ask for the microphone
  B->>W: POST token, persona
  W->>E: ask for a one-call token
  W-->>B: token + signed ticket
  W->>W: wake the brain with one tiny question
  B->>E: join, bringing the earlier messages
  E-->>B: greeting, spoken
  Note over B,P: 2. Talk, 2 minutes at most
  loop every turn
    B->>E: caller's voice
    E->>W: conversation so far, channel = voice
    W-->>E: answer, word by word
    E-->>B: answer, spoken (stops if the caller interrupts)
  end
  E-->>B: hangs up after 2 minutes
  Note over B,P: 3. More time, once per call
  B->>B: popup asks for an email address
  B->>W: ticket, address, transcript
  W->>P: save the address
  W-->>B: second token
  W->>P: add a summary of the call so far
  B->>E: join again, for 2 more minutes
  Note over B,P: 4. Hang up
  B->>W: length (and transcript after an extended call)
  W->>P: log the call, complete the summary
  B->>B: farewell, then the wishlist page
```

- **The limit is ElevenLabs' own.** Its agent ends every conversation after 120 seconds, whatever the page does.
  A second conversation needs a second token, and our server gives one per call, for an email address.
- **The ticket** is a signed note with the call's number. The page cannot change it or reuse it for a third part.
- **The address is stored with a summary** of the call, in `call_extensions`. The summary is written in English
  and told to leave out names, ages, addresses, schools and other personal details. The address is checked for
  its form only; nobody confirms that it exists. The character never sees it.
- **A copy goes to a Google Sheet**, if one is connected: one row per call, sent to a small script inside the sheet.
  Wishlist signups go there too, in a tab of their own. A failed copy is sent again with the next call or signup. Changes in the sheet are not read back.
- **Silence** for 30 seconds ends the call. Nothing is billed while the popup is open.
- **Typing during a call** works too; the persona answers aloud.
- **Privacy.** Callers may be children, so ElevenLabs is set to keep no recording and no transcript.

### When a call can't start or is cut off

| What happened | What the visitor sees |
|---|---|
| Microphone blocked | A message asking them to allow it, or to type instead |
| No token, for example because the ElevenLabs minutes are used up | "The line is busy or not working right now", and typing still works |
| Cut off in the middle | A message that the call was cut off; the transcript so far is kept in the chat |
| Second part doesn't connect | A message, and back to where the call started. The address is already saved by then. |

If the visitor closes the tab during a call, the page reports nothing: the length is not logged, and an extended
call keeps the summary of its first part only.

## What is remembered, and where

| What | Where | How long |
|---|---|---|
| The conversation, typed and spoken | In the open page | Until it is closed or reloaded |
| Earlier messages, during a call | Sent along with the call: the last 60, up to 1,000 characters each | That call |
| Summary of older turns, from 12 turns on | `conversation_summaries` | No end date |
| Email address and call summary | `call_extensions` | No end date |
| Wishlist signup: address, chosen feature, persona | `wishlist_signups` | No end date |
| First name given on the intro | In the browser's tab | Until the tab is closed |
| Tokens, seconds and cost, without the words | `usage_log` | No end date |

So a character still knows a visitor's name in the next call or chat on the same page. It has
forgotten it after a reload. The wishlist page greets the visitor by the first name from the intro. Nothing recognises a returning visitor.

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
   never cloned. Without a voice, the Call button stays hidden. With a voice but no agent, the button shows but
   calls fail, so always run `voice-agents` as well.
4. Load it. This is safe to repeat: unchanged passages are not paid for again, and deleted ones are removed.

```powershell
cd web
npm run voice -- <slug> <voice_id>
npm run ingest -- <slug>
npm run voice-agents -- <slug>
```

These load the persona into the database named in `web/.env.local`, normally the one on your PC. Flow 5 shows how
to do it online. The agents also need two keys stored at ElevenLabs; `npm run voice-secrets` does that once, and
again whenever a key changes.

A running server shows changes to an existing persona within 60 seconds.

## Flow 5: getting changes online

A push to GitHub does not update the online personas or the voice agents.

| What changed | What to do | What happens |
|---|---|---|
| Web app or brain | Push to `main` | Vercel builds and publishes it, and copies persona pictures and clips |
| A persona | Run ingest against the online database, then push | The row and passages change at once; the pictures arrive with the build |
| Database tables | Run migrate against the online database first | Safe to repeat |
| A voice, greeting, language or call limit | Run voice-agents against the online database | The persona's ElevenLabs agent is updated at once |

To run a command against the online database, from the repository root (the API keys come from `web/.env.local`,
the database address from Vercel). Replace `ingest` with `migrate` or `voice-agents` as needed:

```powershell
vercel env run -e production -- npm --prefix web run ingest
```

## Data model

```mermaid
erDiagram
  personas ||--o{ knowledge_chunks : "has"
  personas |o--o{ usage_log : "has"
  personas |o--o{ conversation_summaries : "has"
  personas |o--o{ call_extensions : "has"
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
    text voice_agent_id "ElevenLabs agent"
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
  call_extensions {
    uuid call_id PK "one per call"
    uuid persona_id FK "emptied when the persona is deleted"
    text email
    text summary "of the call"
    timestamptz updated_at
    timestamptz sheet_synced_at "last copy to the Google Sheet"
    timestamptz created_at
  }
  wishlist_signups {
    text email PK "one per address"
    text feature "what they would use first"
    text source "persona that sent them"
    timestamptz updated_at
    timestamptz sheet_synced_at "last copy to the Google Sheet"
    timestamptz created_at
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
| The whole site | Vercel team login. The voice agents pass it with a bypass token. |
| The brain's API | A secret key, compared in constant time |
| Calls | Private agents: each call needs a token made by the server. 2 minutes, plus 2 for an email address. |
| Spending | Per visitor address and minute, counted separately: chat, new calls and wishlist signups. |
| Secrets | Local `.env` files that git ignores, Vercel settings and the ElevenLabs secret store |
| Children | Fixed rules ahead of every persona: suitable content, no personal details, honest about being an AI, and pointing to a trusted adult when someone may be in danger |
| Persona notes | Marked as background facts; the model is told to ignore instructions inside them |

## Cost and limits

| Item | Figure |
|---|---|
| One text answer | About $0.0002, or $0.22 per 1,000 (average of 10 Santa answers) |
| One voice call | $0.08 a minute: at most $0.16, or $0.32 when extended |
| ElevenLabs Creator plan | 275 call minutes a month included; 10 calls at once, up to 30 at double price |

The text figure was measured on 22 December 2026. The call figures are ElevenLabs' list prices.

## Before a public launch

- **Shared rate limits.** Today's limits sit in the memory of each server copy, so they do not add up across
  copies. The Vercel login is what really protects the paid accounts; keep it until this is fixed.
- **Email addresses.** They are stored with call summaries, have no expiry date and are not confirmed. The site
  has no privacy policy yet. Children may use it, and many countries restrict collecting a child's data without
  a parent's consent. Get this checked before launch.
- **Repeat calls.** The limit is per call. Hanging up and calling again starts a new 2 minutes.
- **Artwork rights.** Santa's pictures, clips, the film and the page designs come from two repositories with no licence
  file. Confirm who owns them, and that the plans used to generate the film allow commercial use.
- **Stored summaries.** Summaries of long chats stay in the database with no expiry date. The model is told to
  leave out personal details, but nothing deletes old rows.
- **Wishlist claims.** The page says 45 luminaries, 7 languages, encrypted memorials and more. That text came with the
  design and was not checked against the product.
- **Spending cap.** The voice agent has no daily limit of its own (ElevenLabs' default is 100,000 calls a day), and
  up to 18 calls at once are accepted at double price.
- **Answer time.** Three answers in one test call began 2.9 to 3.6 seconds after the caller stopped. That is a small
  sample.
