# PROGRESS

Running log for the Epic Luminaries prototype. Newest status first.

## Status (2026-12-22)

| Phase | Code | Verified |
|---|---|---|
| 1. Data model + Santa content + ingest | done | live: 8 docs, 17 chunks embedded at 768 dims; a second run embeds 0. |
| 2. Brain endpoint | done | live: `scripts/dev/brain-live.ts` passes (401 on a bad key, gate skip/retrieve, streaming, voice style, safety, AI disclosure, summary folding and reuse, usage_log rows). |
| 3. Text chat UI | done | browser: greeting, chips, streaming answers, follow-up question, debug panel. |
| 4. Voice | done | live (2026-12-22): worker runs on native Windows; token route returns 201/404/400 as designed; `agent/tests/live_call.py` passes with a scripted caller (greeting, spoken answer, interruption in about 0.9 s, transcripts, hang-up after 30.5 s of silence, usage_log row). Browser call in Chrome also works, with Soundpad playing the caller's lines: live transcript, spoken answer, interruption, hang-up button. |
| 5. Second persona + README | done | `odessa-quill` added with a content folder only; `scripts/dev/persona-isolation.ts` passes (neither persona retrieves the other's notes). README written. |
| 6. UI from `epic-luminaries-santa` | done | 2026-12-22, in the browser: Santa and Odessa text chat with the debug panel, home page, calls in Chrome (typed question, mute, End call, denied microphone, 30 s silence hang-up), phone width. Typecheck, lint and `next build` pass. |
| 8. New UI and wishlist page | done | online since 2026-12-23: see the section below. |
| 7. Vercel + LiveKit Cloud | done | 2026-12-22: live at https://epic-luminaries-three.vercel.app behind Vercel login, with a free Neon database. Tested online: pages, clips, chat with both personas, AI disclosure, voice token (201/404), 401 on a bad brain key. The voice worker is hosted on LiveKit Cloud (Mumbai, free plan). Scripted call through the live site: greeting 3.2 s, answers 5.3 s and 3.2 s, interruption 0.6 s, hang-up after 31 s of silence, usage logged in Neon. Chrome call from the live site: greeting about 6 s after the click, typed question answered, End call works. Waking a sleeping worker is not tested. |

## Blocked on (needs the user)

Nothing right now.

## How to run (local)

```powershell
docker compose up -d                 # Postgres + pgvector on localhost:54329
cd web
npm install
npm run migrate                      # creates tables (idempotent)
npm run ingest                       # all personas in content/ (idempotent)
npm run dev                          # http://localhost:3000/chat/santa
```

Offline checks: `npx tsx scripts/dev/unit-checks.ts`, `npx tsx scripts/dev/chunk-preview.ts santa` (from `web/`). Live brain check, with the dev server running: `npx tsx scripts/dev/brain-live.ts` (about $0.002).

## Moved to the Lofistack accounts (2026-12-23, at the user's request)

- **Repo:** https://github.com/LofiStackDev/epic-luminaries-santa, branch `main`. It is public. The history was searched
  for keys and private addresses first. The standalone design by EsamAhmed1 that was there stays on branch `design-v3`.
- **Site:** https://santa.epicluminaries.online, Vercel project `lofistacks-projects/epic-luminaries-santa`, behind
  Vercel login.
- **Still on the first Vercel project** (`epic-luminaries`, team Breach): the Neon database. Don't delete that project.
- **Checked on the new site (signed in):** film, wishlist page, Santa's text chat, a refused bad address, a full signup.
  Without a login every page and API answers with Vercel's sign-in.
- **Calls:** Santa's ElevenLabs agent now uses the new site. A test call from a page on this PC, through the live agent
  and the new site, passed, and the new site hands out calls. The user then made a
  call on the new site's own page, and it worked.
- **Address change (2026-12-23):** the site moved to `santa.epicluminaries.online` and the old `.vercel.app` address was
  removed, so every call failed with `custom_llm generation failed`: Santa's agent still called the old address. The agent
  now uses the new one, and a test call through the live agent and site passed.
- **Error check (2026-12-23):** fixed the main-site links (`epicluminaries.vercel.app` returned 404, now
  `epicluminaries.online`), the cost and debug data that visitors could see in the text chat, HTTP 500 on malformed chat
  requests (now 400), and the database SSL warning that Vercel logged as an error. Checked locally on a production build:
  text chat at two widths, bad requests, one call. Then on the live site: a call with two more minutes, and a signup.
- **Faster call start (2026-12-24):** on a slow connection a call took 18 to 22 s to connect. The request for the call waited
  behind the film (12 MB) and Santa's clips, and the call code (0.7 MB) only loaded after the knock. Now the code loads
  with the page, the film's download goes on hold from the knock until the call connects (`film-download.ts`), the clips
  load once and only after that, and the call is requested while the microphone prompt is open.
- **The end of a call (2026-12-24, at the user's request):** Santa was cut off mid-sentence at 2:00. Each question now carries
  the time left: under 40 s he answers briefly and says the time is nearly up (in the first part also that a note on the
  screen gives more), under 20 s he only says goodbye. If the caller is quiet, the page asks for the warning at 30 s
  (`TIME_CUE`, never shown). In the last 5 s the call closes as soon as he has stopped talking. The 2:00 limit is unchanged.
- **Back to English:** after a Spanish turn he answered English questions in Spanish (0 of 5 right in two of three cases). The
  reminder next to the message now quotes the caller's words; 25 of 25 right across English, Spanish and Bengali.
- **Santa's personality (2026-12-24, at the user's request):** first person only, an excited reaction first, one small story
  instead of a list of facts, and a specific question back. "Ho ho ho" is now rare. Gift wishes get a joke and no promise,
  never a "maybe". Running jokes about Mrs. Claus, Pip, Tansy, Bramble and Figgy are in `persona.json`; more are in
  `09-mrs-claus-and-the-elves.md` (made up for this Santa, not folklore). Sad or frightened visitors get no jokes, and no
  question asks who or where a visitor is. New greeting. To go live: `ingest -- santa`, then `voice-agents santa`.

## New UI: forest film and wishlist page (2026-12-23, at the user's request)

- **Source:** version 3 of the standalone design (branch `design-v3` of this repo), ported to React. The brain, calls,
  2-minute limit, email popup and Google Sheet copy are unchanged.
- **Flow:** scroll film to the cabin, first name, call, farewell, then `/wishlist`. "Write to Santa" opens the text chat,
  which that design did not have, so it was styled to match. So was the email popup.
- **Themes are now whole pages** (`web/src/themes`), sharing `useCall` and `useChat`. The plain cream page is still
  there for personas without a theme.
- **Wishlist signups** go to a new table, `wishlist_signups`. Run `migrate` online before the site goes live with this.
  `persona.json` changed too, so run `ingest` as well. Both are safe to repeat.
- **Not carried over:** the language picker (Santa follows the caller's language), the scripted replies, the browser
  voice, and the two older versions of the design.
- **Fixed on the way:** chat and calls shared one per-minute counter; each now has its own.
- **Tested locally on 2026-12-23** with a throwaway database: two real short calls (computer and phone size) with the
  greeting by name, a typed question, popup, extension, farewell and wishlist (the popup test used 22 and 14 seconds
  instead of 2 minutes, because the limit itself did not change; ElevenLabs' built-in model stood in for our brain); blocked microphone; text chat; signup new,
  repeated, invalid, without consent and too many, plus the hidden anti-spam field; reduced motion; the plain page; unknown persona. Not
  tested on a real phone.
- **Name given on the intro:** it is sent to the model as something the visitor said. With the name only in the greeting,
  Santa knew it in 4 of 6 answers on calls and 5 of 6 in text; with this, 6 of 6 on calls.
- **Slip during testing:** the first local call used the live Google Sheet address and left one row
  (`caller-test@example.com`) there. For local tests, set `SHEET_WEBHOOK_URL` to empty.

## Phone film and smoother scrolling (2026-12-23, at the user's request)

- **Phone cut:** the old one cropped the film to about 37% of its width on a modern phone. The new `cabin-phone`
  (864x1872, about the shape of a phone screen) shows the film zoomed out to 56% of its width, so the whole cabin, the
  sleigh, the door and the tree with the fireplace fit. A soft, blurred extension of the same picture fills above and
  below; on shorter phones cover-fit trims only that, never the film's sides. Made with `docs/film/phone_cut.py`
  from the 1920x1080 frames of the film. `cabin-portrait` is gone.
- **Frame-accurate playback** (`web/src/themes/christmas/film-codec.ts`): WebCodecs decodes the film and draws it to a
  canvas, so each screen refresh shows the frame for the scroll position. The `<video>` path stays as the fallback
  (no WebCodecs, or any decode error); `?nocodec` forces it. `mp4box` was added to split the file into frames.
- **Measured locally (production build, 2026-12-23), new player vs the video:**
  - Phone (390x844): a fresh frame on 100% of screen refreshes vs 67%; 0 frames behind the scroll vs 0.8.
  - Tablet and desktop: 0.3 to 0.4 frames behind vs 1.5 to 1.8.
  - The rewind when the call ends: at most 27 to 30 frames behind vs 158 to 193.
  - On a cold load at 8 Mbps the phone film moves from the first scroll.
- **Phone film made lighter (2026-12-24, at the user's request, phones still felt laggy):** the phone cut is now
  720x1560, CRF 28, a keyframe every 12 frames: 4.9 MB instead of 14 MB, so on mobile data it arrives about 3 times
  sooner, and each frame takes 30% less work to decode and draw. Side by side at phone size it looks the same.
- **Smoother finger scrolling on phones (2026-12-24, at the user's request):**
  - Lenis now runs only where there is a mouse or trackpad. Its touch listeners are not passive, so on a phone every finger
    move had to wait for the page's script before the page could scroll. Phones and tablets now scroll natively.
  - The music bars and the live dot moved to transform and opacity: the bars animated `height`, which forced a layout
    and repaint every frame.
  - The music bars, live dot and scroll hint pause while the page scrolls (`xmas-moving` on `<html>`, set in film.ts):
    each looping animation had the browser restyle the page on every frame.
  - Santa's card clip (1280x720) plays only while the card is on screen; before, it kept decoding after scrolling back.
  - Measured locally on a phone-size page with the CPU slowed 4x: blocking touch listeners 3 to 0, layouts 50 a second to
    under 1, main thread busy while scrolling 31% to 22%. The film still trails a finger swipe by 0 frames (0.6 at worst).
    A headless browser can't show the phone's own scrolling thread, so the touch-listener gain needs a real phone to see.
- **Film in a worker on phones, sleigh lower, music on the first tap or swipe (2026-12-24, at the user's request):**
  - Phones still showed the film lagging behind smooth text. A Lighthouse audit (mobile performance 56) and a profile showed
    why: copying each decoded frame (`createImageBitmap`, slow on iPhones too) and demuxing ran on the page's main thread in
    tasks of up to 600 ms (Lighthouse's slowed phone), so the film missed frames while the text scrolled on. On phones and
    tablets the whole film player (download, demux, decode, copy, draw) now runs in `film-worker.ts` on an OffscreenCanvas;
    the page only sends the frame to show. Measured with the CPU slowed 4x on a 6 Mbps line: no long task from the film
    after start-up (before: 104, 73, 52 and 51 ms tasks while scrolling); the page's script time while scrolling 8.8% to
    2.7%. Computers keep drawing on the page (a screen refresh sooner). A worker that fails, or draws nothing in 12 s,
    hands over to the page player, and that to the video. `?worker` / `?noworker` force either.
  - The call code (0.7 MB, 180 KB sent) now loads when the visitor reaches the door, not with the page: at start it competed
    with the film for the connection, and its start-up stalled the film for about 90 ms mid-walk. Santa's card picture loads lazily.
  - Red strip at the bottom on iPhones: the film was as tall as the screen with the browser bars showing; when they slid
    away while scrolling, the page's red background showed below. The film is now `100lvh` tall and the page behind it is night blue.
  - The sleigh flies lower (`docs/film/compose.py`, frames 97 to 236): across the lower half of the moon and below the top
    bar, where on computers it used to climb out of sight. All three cuts were re-encoded with the same settings
    (1600: CRF 26, 1280: CRF 27, phone: CRF 28 aq-mode 3; all a keyframe every 12 frames, no B-frames).
  - Music: Safari can keep a sound context made before any tap silent while it says it is running, so the music button
    showed "Music on" with no sound and its first click turned it off. The sound is now made inside the visitor's first
    tap, click or key press (a context tried on arrival is kept only if the browser lets it play). The button says
    "Play music" until sound really plays. Browsers never count a scroll as permission for sound, so on phones a clear
    layer takes the first swipe, scrolls the page itself (with a flick after), and the finger lifting starts the music;
    a mouse wheel can't do this, so computers start on the first click or key.
- **Film loads in two steps (2026-12-24, at the user's request: "still takes a lot of time to load"):** following the
  low-quality-placeholder pattern (web.dev lazy loading, Codrops' OPTIKKA scroll sequences), a soft copy loads first
  (`cabin-phone-lo-frag.mp4` 360x780, 614 KB; `cabin-lo-frag.mp4` 640x360, 807 KB; CRF 35, a keyframe every 24 frames)
  and the full film downloads behind it and takes over once it has all arrived (`film-progressive.ts`). On a 4 Mbps
  line with the CPU slowed 4x the end of the walk could be shown 3.6 s after opening instead of 17.2 s. If, at full
  quality, more than 35% of screen refreshes while moving lack the frame they want, the soft copy comes back for the
  visit (seen on the page player with the CPU slowed 4x). Phones draw the canvas at 1.5x pixel density at most.
  The root layout no longer preloads Space Grotesk and Instrument Serif (unused until a chat opens). `?hud` shows
  which player and copy play, and how often a frame is late.
- **Typed chat scrolls back on computers; easier to read on both pages (2026-12-24, at the user's request):**
  - Lenis is stopped while the chat or call covers the walk, and a stopped Lenis swallows every wheel event, so the
    conversation couldn't be scrolled back with a mouse or trackpad. The chat room and the call carry
    `data-lenis-prevent` (Lenis's own way to let an element scroll by itself). Phones were not affected.
  - Page one: "Rather type? Write to Santa" is a button on a dark plate with a gold hairline (the notice's look), and
    the small print sits on a quiet dark plate at 14 px, so the film behind can't wash them out; the invitation
    has a soft shadow over the tree's lights.
  - Wishlist: small labels at 12 to 13 px and full strength, footer note at 14 px, its two links as buttons, the
    snow at half strength behind the words and a soft shadow on text set on the red.
- **iPhones play the film as still pictures (2026-12-24, at the user's request: "still laggy on iPhone, frames overlap
  and stick"):** Safari is slow to turn decoded video frames into pictures (WebKit bugs 234920, 260460), which showed
  as the film sticking. On iPhones (a phone-shaped screen) the film is now 360 JPEG stills, every second frame of the
  phone cut, 480x1040, 10.5 MB (`film-frames.ts`, `public/themes/christmas/film/seq/`), drawn to a canvas: the way
  Apple's own product pages animate on scroll. Every 8th still loads first (1.3 MB) so the whole walk has pictures
  early, then the stills around the playhead, then the rest. JPEG because phones decode it in hardware: here it
  decoded 2 to 5 times faster than WebP, and in WebKit the film's trail at the worst moments fell from 20 frames to 1.
  `?stills` / `?nostills` force either way. No player blends two frames any more (that showed as overlapping
  pictures). Music no longer takes the page down in a browser without Web Audio (it hides its switch).
- **Smoother steps between frames on phones (2026-12-24, at the user's request):** phones scroll natively, so a quick
  swipe moved the film many frames in one refresh: on the iPhone path a run of quick swipes changed the picture 24
  times, about 60 frames each time. Now on phones the film glides after the scroll (about 70 ms behind) and plays
  the frames in between; each new still dissolves in over 4 refreshes (40% over the last picture, the last in full),
  so it is one clean still at rest; stills ahead in the scroll direction are fetched and decoded first. Same swipes:
  118 to 132 picture changes, a median of 8 to 10 frames each (Chromium as an iPhone). WebKit for Windows decodes
  in software (about 25 ms a still) and can't show an iPhone's speed.
- **Computers: the film sharp from the first frame to the last (2026-12-24, at the user's request):**
  - Why it blurred: the safety net that falls back to the soft copy when frames are often late was set off on
    computers by fast wheel scrolling alone, and then held the soft copy (640x360) for the rest of the visit, so a
    view that was sharp at first was blurry when scrolled back to. Computers now never step down; phones only when
    over half of 90 refreshes of movement are late.
  - On a good line computers stream the full film from the first frame; the soft copy (now 960x540) is only for
    phones and for computers whose browser reports a slow line (under 8 Mbps or data saver).
  - Screens over 1650 real pixels wide (a 1920 monitor, a laptop at 2x) get a new full-HD cut, `cabin-1920`
    (1920x1080, CRF 25, 18.6 MB, level 5.0) instead of stretching the 1600 one.
  - The original AI clip's stretches (frames 1-48 forest, 453-600 door and inside) were about ten times softer than
    the rest; they are sharpened (`docs/film/sharpen.py`: one unsharp-mask pass, radius 2, 140%, ramped through the
    dissolves) and every cut, soft copy, poster and still was made again from the sharpened frames.
- **Measuring hooks:** `?filmqa` exposes the frame wanted and the frame shown; nothing extra without it.
- **Not tested on a real phone.** The canvas path needs WebCodecs: Chrome and Edge, Safari 16.4 and later, Firefox on
  desktop. Others use the video.

## Calls moved to another ElevenLabs workspace (2026-12-25, at the user's request)

- **Why:** the Starter plan's 30,000 credits ran out on 2026-12-23 at about 20:33 UTC, and every call failed after that.
- **How to do it again:** `npm run eleven-key -- <team>/<project> <login name>` (run by the person who has the key),
  design a voice there, `ingest`, `voice-agents`, then redeploy. `voice-agents` makes a new agent when the saved one
  isn't in the key's workspace. The key before stays in `web/.env.local` as `ELEVEN_API_KEY_OLD`.
- **Voice:** designed voices can't move between workspaces, and ElevenLabs refuses copied (instant clone) voices in
  agents with a custom brain. Santa's voice was designed again from the old one's own sample (`eleven_ttv_v4`, the
  sample as reference audio, `prompt_strength` 0.1). It is now `CXyixfupqzrZP3MMB9NN`: very close, not identical.
  The old sample is in `web/.voice-previews/backup-santa-v1` on this PC.
- The old workspace still has the old agent and voice.

- Extra two minutes tested on the live site in the new workspace: popup, bad address refused, second part to its end, no
  second popup, email and summary saved and marked as copied to the sheet. The first try took about 10 s to refuse the bad
  address; not seen again in seven more tries, cause unknown.
- Time warning for a quiet caller came in Spanish after the caller had gone back to English. It now quotes the caller's
  last words, like normal replies do (or the character's own, if nobody has spoken). Same conversation: 0 of 6 right
  before, 6 of 6 after; 90 of 90 over 15 language cases. Tested through the brain, not yet in a live call.
- The call screen shows only the character's subtitles, no longer the caller's own words (at the user's request). The caller's
  words are still kept for the text chat after the call and for the summary.

## Calls on ElevenLabs agents (2026-12-23, at the user's request)

- **Why:** the free LiveKit plan stops at 5 calls at once. ElevenLabs Starter allows 6, and up to 18 with the extra
  ones at double price ($0.16 instead of $0.08 a minute). More needs a bigger plan: Creator 10, Pro 20, Scale 30.
- **How:** one private agent per persona, made by `npm run voice-agents` and saved in `personas.voice_agent_id`. It
  uses our brain as its language model, so persona, search, safety rules and memory are unchanged. No backup model:
  another one would answer without the persona's rules. No recording and no stored transcript.
- **2-minute limit:** enforced by ElevenLabs (`max_duration_seconds`), so a changed page can't get around it.
- **Email for 2 more minutes:** once per call, checked on the server with a signed ticket. Stored in
  `call_extensions` with a call summary: the first part when the address is sent, the whole call at the end. The
  summary leaves out names, ages, addresses and schools, because callers may be children.
- **Per call, not per person:** calling again starts a new 2 minutes. The address is checked for its form only.
- **Tested locally on 2026-12-23** against a throwaway database, with ElevenLabs' built-in model standing in for the
  brain (ElevenLabs can't reach a PC):
  - English, Bengali and Spanish in one call, each written in its own script; answers began 1.3 to 2.7 s after the
    caller stopped. That is with the stand-in model, so expect other times with our brain.
  - ElevenLabs hung up at 120.0 s. In the page: popup at 2:00, address accepted, 2 more minutes, then back to chat
    with "Your time with Santa is up".
  - Server: bad address, forged or reused ticket, another persona's ticket and a second extension are all refused.
  - Brain: recalls a name from the conversation sent along, in English and Bengali; ignores junk.
  - Silence: ElevenLabs hung up 30 s after the greeting ended.
- **Online test on 2026-12-23** with our brain behind the agent: English, Bengali and Spanish in one scripted call, each
  answered in the same language. Answers began 3.6, 3.3 and 2.9 s after the caller stopped.
- ElevenLabs' agent search by name returned nothing for exact names, so `voice-agents` goes through the whole list.
- **Confirmed by the user on 2026-12-23:** a real call works. The hosted LiveKit worker was then deleted. `agent/` stays for
  reference, and sections below that describe LiveKit are about that earlier worker.

## Decisions and defaults (from current provider docs, checked 2026-12-21)

- **Project folder:** `D:\AI` was not empty (unrelated videos), so the prototype lives in `D:\AI\epic-luminaries`.
- **LLM (changed 2026-12-22 at the user's request):** OpenAI `gpt-6-luna`, `reasoning_effort: "none"` (its default is medium). USD per 1M tokens: input 0.10, cached input 0.01, cache write 0.125, output 0.50. The cost estimator bills cache writes at their own rate. Env names stay `LLM_PRIMARY_*`; any OpenAI-compatible provider still works through them.
- **No fallback provider (removed 2026-12-22 at the user's request).** If OpenAI fails, or sends no first token within `LLM_PRIMARY_TIMEOUT_MS` (15 s), the brain returns HTTP 502.
- **Embeddings (changed 2026-12-22 at the user's request):** OpenAI `text-embedding-3-small` at 768 dims, $0.02 per 1M tokens, same OpenAI key. The chunk hash includes the model name, so changing the model re-embeds everything on the next ingest.
- **Hybrid retrieval:** vector (HNSW cosine) + Postgres full-text (lexemes OR-ed, not AND-ed), both filtered by `persona_id`, merged with Reciprocal Rank Fusion (k=60), top 3.
- **One shared index for all personas:** pgvector `hnsw.iterative_scan = relaxed_order` is set at the database level by `migrate`, so filtered HNSW scans still return k rows when one persona owns a tiny share of the table.
- **Retrieval gate:** deterministic rules (greetings, thanks, bye, acknowledgements, 1-2 word messages without a question word skip retrieval). Decision is logged to the console, `usage_log.meta`, and the debug panel.
- **Prompt order:** `[global rules + persona prompt + channel rules]` (byte-identical per persona+channel) -> `[summary]` -> `[user/assistant history, no old chunks]` -> `[final user message with <reference_notes>]`.
- **History:** stateless brain; clients send the full conversation. 8 turns kept verbatim; older turns are folded into the summary in blocks of 4 (so 8-11 verbatim turns), keyed by a hash of the folded turns and cached in `conversation_summaries`. A summary call happens at most once per 4 turns and keeps the prompt prefix stable between folds.
- **Memory between calls:** lasts until the page is closed or reloaded. When a call starts, the page sends its earlier messages (typed chat and calls, at most 60 of 1,000 characters each) straight to the voice worker on the LiveKit text topic `luminary.history`; the worker puts them in front of the new call. No database row is written for this. However, any conversation of 12 or more turns gets a summary stored in `conversation_summaries`, which may include a first name and has no expiry; carrying calls over makes that more common.
  - Tested 2026-12-23 in the local app with silent stand-ins for ElevenLabs: name recalled in the next call, typed chat recalled in a call, name recalled from 14 turns back (first text after 1.8 s), and forgotten after a reload. Not yet tested in a real spoken call.
- **Chat UI auth:** the browser never holds `BRAIN_API_KEY`. `/api/chat` runs the same `runBrain()` pipeline in-process, with debug on in development only. The voice agent calls the HTTP brain endpoint with the bearer key. Simple per-IP rate limit on `/api/chat` (in-memory; replace for production).
- **Debug data:** returned in the final SSE usage chunk as `luminary_debug` (only when `debug: true`; standard clients ignore it).
- **Voice:**
  - LiveKit Agents 1.9.6 (`AgentServer` + `@server.rtc_session`, `TurnHandlingOptions`, built-in `inference.TurnDetector()`), Silero VAD prewarmed.
  - STT `scribe_v3_live` (`scribe_v2_realtime` costs the same but heard Bengali as Hindi or Russian). TTS `eleven_flash_v2_5` (lowest latency, cheapest; LiveKit's default `eleven_turbo_v2_5` is deprecated).
  - Preemptive generation OFF by default (it would send speculative, billed brain calls). Measured 2026-12-22 with `VOICE_PREEMPTIVE_GENERATION=1`: answers started 3.99 s and 3.27 s after the caller finished, against 4.01 s and 3.41 s without it, so it stays off.
  - LLM client: timeout 25 s, 1 retry, because the brain does retrieval first.
  - Silence: `user_away_timeout=30` -> agent shuts down and deletes the room.
  - Call recording: `record=False` in the worker. LiveKit Cloud's project setting had recording on, and the first test call (computer-generated voices only) was uploaded before this was added.
  - The browser asks for the microphone before joining; the agent greets as soon as the room opens, so callers used to miss the greeting while reading the prompt.
  - Hanging up ends the job at once (session `close` event). Before that fix the worker waited about 20 s and logged the extra time as call length.
  - Hanging up while the agent is mid-sentence shows "Room disconnected in the middle of receiving data" in the Next.js dev overlay. It comes from livekit-client, and the call still ends cleanly.
  - Every call gets a fresh server-named room (token dispatch only fires on room creation).
  - Persona reaches the worker in the dispatch metadata (and participant attributes as backup); the worker validates it against the DB.
- **Languages (2026-12-22):** Santa has `language: "multi"` and `eleven_v4_turbo`: about 0.4 s to first audio and the same price as `eleven_flash_v2_5`, which has no Bengali. Speech recognition detects the language of each sentence, and the prompt tells every persona to answer in the language just used. Tested: chat in Bengali, Spanish, Arabic, Chinese, Hindi and English, including the safety rules in Bengali and Hindi; calls that switch from Bengali to Spanish.
- **Voices:** the ElevenLabs plan is **free**. Tested 2026-12-22: creating a voice over the API returns 403 `feature_not_available`, but a voice designed on the website and saved to the account does work over the API with `eleven_flash_v2_5`. So design it on the website from the persona's `voice_design` text, then `npm run voice -- <slug> <voice_id>`. Saving takes one of the 3 free slots, and the website's designer won't open while all 3 are full. Santa uses `UxBbjHf4Jx2SF8FAPBVe` ("Santa v1"), an original older voice designed on the website and picked by the user on 2026-12-23 in place of version 3, which was deleted to free the slot, so he no longer depends on the stock voices that ElevenLabs switches off on 2026-12-31. The test caller in `agent/tests/live_call.py` still uses one (Jessica); its recorded lines are cached on this PC, but new lines will need another voice after that date.
- **UI (2026-12-22):** ported from https://github.com/rownok-HR-LS/epic-luminaries-santa to React.
  - Look and page copy are data (`personas.appearance`); decoration is a theme that personas share (`web/src/themes`).
  - Not carried over: the 60-second limit, the name and language form, browser speech and scripted replies, the farewell redirect, and the wish list page with its Google Sheet.
  - Changed: the sleigh has no red-nosed reindeer (project rule: traditional folklore only). Copy that promised a one-minute call or a 25 December cut-off was rewritten.
  - The background tune is "Jingle Bells" (1857, public domain), played on the intro only, after the first tap, with an off switch.
  - Santa's clips were re-encoded from about 2 MB each to 0.2 to 0.8 MB, without sound.
- **Python:** system Python 3.14 (uv's managed Python download failed on this machine). Silero/turn-detector support <3.15.
- **Docker:** pgvector image `pgvector/pgvector:pg17` on host port 54329.

- **No home page (removed 2026-12-23 at the user's request).** `/` redirects to `/chat/santa`.
- **Odessa Quill removed from the site (2026-12-23, at the user's request).** She is now only a test persona, in
  `web/scripts/dev/content`, so the persona isolation check still has a second persona. Never ingest that folder online.

- **Copy of callers' emails in a Google Sheet (2026-12-23, at the user's request).** The site posts new and changed
  rows to a script inside the sheet (`web/scripts/google-sheet/Code.gs`), so no Google Cloud project or key is needed.
  `call_extensions.sheet_synced_at` marks what was copied; a missed row goes with the next call. Text starting with
  `=`, `+`, `-` or `@` is stored as plain text, so a caller can't put a formula in the sheet.
  - Tested locally with the real script on a stand-in sheet: new row, updated summary, sheet down and caught up later,
    moved columns, a formula as the address. The real sheet took the first copy from the online database.

- **Wishlist signups in the Google Sheet (2026-12-23, at the user's request).** Same script and address, new tab
  "Wishlist", one row per address. The script in the sheet has to be replaced with the new `Code.gs` and deployed as a
  new version. Until then it refuses the signups, so they wait in the database and go with the next one.
  - Tested locally with the real script on a stand-in sheet: old script, older signup caught up, repeat, changed choice,
    a formula as the address, a renamed column (call emails still arrive), sheet down. A test signup through
    the live page reached the real sheet's new "Wishlist" tab.

## Open questions / risks

- **ElevenLabs credits:** Creator plan since 2026-12-25: 131,000 credits a month, listed as 275 call minutes. When
  they run out, ElevenLabs still hands out call tokens but refuses the call ("The AI agent you are trying to reach
  is not available"). The page then shows the wishlist page, as after a normal call; it should say the line is busy.
  Typed chat is not affected.
- **Email addresses of callers:** stored with call summaries, without an expiry date, and there is no privacy policy
  yet. Many countries restrict collecting a child's data without a parent's consent. Check this before a launch.
- Speech recognition runs with `multilang_mode` on for multilingual personas. In one live call, Spanish spoken after Bengali was written in Bengali letters, and Santa answered in Bengali. It did not happen again in later recognizer tests with the mode off or on, so the fix is not proven.
- LiveKit Agents on native Windows is not officially documented, but the worker ran every test call here. If it misbehaves, use WSL or Docker.
- **Voice latency (hosted worker, 2026-12-23):** a normal answer starts about 3 to 3.5 s after the caller stops: 0.9 s to notice the end of speech and finish the transcript, 1.2 to 1.7 s until the brain's first word (search about 0.3 s, OpenAI about 0.7 to 1.2 s), 0.3 to 0.6 s to finish the first sentence, 0.15 s for the voice.
  - The slow first answers (up to 7 s) are best explained by a sleeping site and database plus an uncached prompt. The worker now sends one tiny question to the brain while the greeting plays; that took 3.1 to 3.5 s in two calls. First answers were then 3.5 s and 3.4 s. The 7 s case itself was not reproduced, so this is likely, not proven.
  - OpenAI sometimes takes 2 s or more by itself, so an occasional answer can still pass 4 s. Fast mode (double price) was no faster in 12 paired requests.
  - Each call logs seconds per stage, without the words: look for `timing` and `brain warm-up` in `lk agent logs`.
- After a worker is killed rather than stopped with Ctrl-C, LiveKit may keep sending it calls for a short while, so the next greeting can take about 17 s.
- **Prompt cache:** an identical repeated request hit the cache (2147 of 2150 tokens). OpenAI needs at least 1,024 tokens to cache, and the fixed prefix is a little under that (about 930 tokens), so follow-up turns in a chat got 0 cached tokens (seen in the browser test). Cost effect today is about $0.0001 per message.
- Neither design repo has a license file. Their artwork, clips, film and code are reused on the assumption that Epic Luminaries owns them; confirm before a public launch, and check that the plans used to generate the film allow commercial use.
- The wishlist page's claims (45 luminaries, encryption, prices) came with the design and were not checked.
- Vercel: the build copies persona media from `content/`, which sits outside `web/`. Keep "Include source files outside of the Root Directory" on.
- **Going public:** the Vercel login is what protects the OpenAI and ElevenLabs credit. The rate limits on chat and voice tokens are in memory and per server instance. Add shared limits before removing the login.
- **Site unreachable at times from this PC:** on 2026-12-23 two of the addresses that DNS gives for the Vercel site (64.29.17.131 and 216.198.79.131) did not answer from this network, while others did. When DNS hands those out, the site does not load here. This probably also explains the Chrome timeouts on 2026-12-22. Cause not found.

## Next

1. Watch the `timing` lines over the next real calls to confirm that first answers stay under 4 s. If not, the next step is starting the reply early (`VOICE_PREEMPTIVE_GENERATION=1`), which bills extra LLM calls.
