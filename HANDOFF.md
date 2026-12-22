# Handoff: Talk to Santa (Epic Luminaries Christmas special)

Start here. This file holds everything needed to take over the front end, connect the backend and launch on your own domain. `README.md` is the short reference.

## 1. What it is

A free two-minute call with an AI Santa, then a wishlist signup for Epic Luminaries.

1. **Page one, the call (`/`).**
   - A scroll film walks through a snowy forest, past Santa's sleigh crossing the moon, up to a cabin, through the door, and into a room with the tree.
   - The call form appears over the room. The caller types a first name and knocks.
   - They talk out loud (browser speech recognition) or type, in their own language. Santa answers by voice (browser speech synthesis) and with captions. The timer runs for 2:00.
   - When the call ends, Santa waves goodbye and the page moves on to the wishlist by itself after about 3 seconds.
2. **Page two, the wishlist (`/wishlist`).**
   - Signup form: email, the feature they want first, and a consent box.
   - Book ideas, a rotating memorial "corner for someone" with silhouettes, and links to the main Epic Luminaries site.

**Main version: 3** (red, with the film). Versions 1, 2 and 4 are earlier art directions that come from the same code. They're kept so nothing breaks, and you can ignore them.

## 2. Moving it to your account

**Status (23 Dec 2026):** done. The repo is at https://github.com/LofiStackDev/epic-luminaries-santa and deployed on Lofistack's Vercel as `epic-luminaries-santa`: **https://epic-luminaries-santa.vercel.app**. Every push to `main` redeploys it. What's left: environment variables (section 4) and the custom domain (step 4 below).

For reference, the steps were:

The repo is currently `github.com/EsamAhmed1/epic-luminaries-santa`, and it's public. It contains no secrets: the full git history was scanned for API keys and tokens, and `.env*` files are git-ignored.

1. **Transfer the repo.** GitHub: Settings → General → Danger Zone → Transfer, to the new account. Issues and history move with it, and GitHub redirects the old URL.
2. **Deploy from your own Vercel.**
   - Add New → Project → import the transferred repo.
   - Vercel reads `vercel.json`: Vite framework, build `npm run build`, output `dist`. Leave those settings as they are.
   - Node 20 or newer.
3. **Set environment variables** (Settings → Environment Variables), then redeploy. See section 4 for the full list.
4. **Add your domain** (Settings → Domains), for example `santa.epicluminaries.com`.
   - A custom domain shows the main version, 3, automatically. See section 3.
5. **The old links stop updating.** These are on Esam's Vercel:
   - https://esam-santa-v3-storybook.vercel.app (main)
   - https://esam-santa-storybook.vercel.app (version 1)
   - https://esam-santa-gilded.vercel.app (version 2)
   - https://esam-santa-v4-gilded.vercel.app (version 4)

   After the transfer they no longer update from git. Use your new project from then on. Esam can delete the old projects once your domain is live.

## 3. Domains and links (one file)

Every link to the main Epic Luminaries site is set in **`site.config.json`**:

```json
{
  "elSiteUrl": "https://epic-luminaries.vercel.app/",
  "defaultVersion": "3"
}
```

- **When the main site moves to its own domain:**
  - Change `elSiteUrl`, commit, and Vercel redeploys.
  - Or leave the file alone, set the `EL_SITE_URL` environment variable in Vercel, and redeploy.
  - This updates all seven links in one go: the logo, "Meet all 45 luminaries", "Visit the main site", "Explore Epic Luminaries", "Visit Epic Luminaries", and the footer link. The footer link's text shows the domain name too.
- **Which version a domain shows:**
  - Any domain shows `defaultVersion`. You can also set it with the `SITE_VERSION` environment variable, 1 to 4.
  - The old `esam-santa-*` Vercel links pick their version from their name.
  - `?v=1` to `?v=4` in the address forces a version, which is handy for testing.
- **Fixed URLs you don't need to change:**
  - Images on Cloudinary (`res.cloudinary.com/dqomhqbxu/...`): the logo and the luminary portraits.
  - Google Fonts.

## 4. Connect the backend

The front end already calls these two routes. Until they're set up, Santa uses scripted lines and the wishlist shows "Sorry, we couldn't save that just now". **No signups are saved yet.**

| Route | File | Request → response |
|---|---|---|
| `POST /api/santa` | `api/santa.js` | `{ name, lang: "en" \| "bn", messages: [{ role, content }] }` → `{ reply }`. Santa's replies come from Claude. The child-safety rules are in the system prompt. It keeps the last 40 turns. |
| `POST /api/wishlist` | `api/wishlist.js` | `{ email, feature, consent: true, source, website }` → `{ ok: true }`. `website` is a hidden honeypot field: bots fill it in, people don't. Each signup is forwarded to a Google Sheet. |

Environment variables (Vercel → Settings → Environment Variables):

| Name | Needed? | What it is |
|---|---|---|
| `ANTHROPIC_API_KEY` | for AI replies | Set a monthly spend limit on the key. |
| `SANTA_MODEL` | optional | Defaults to `claude-opus-5-5`. `claude-haiku-5-5` costs much less per call. |
| `WISHLIST_WEBHOOK_URL` | to save signups | URL of a Google Apps Script web app attached to a private Google Sheet. The script is `apps-script.gs`, and its setup steps are in the comments at the top. |
| `WISHLIST_SECRET` | optional | A shared secret. Put the same value in the Apps Script's Script properties, and the Sheet then only accepts signups from your Vercel route. Don't set it for static hosting, where the page posts to the script directly. |
| `EL_SITE_URL` | optional | Overrides `elSiteUrl` (section 3). |
| `SITE_VERSION` | optional | Overrides `defaultVersion` (section 3). |

- **Static hosting with no `/api` routes:** put the Apps Script web app URL in `public/config.js` (`endpoint`). That one script then handles both Santa's replies and the signups.
- **Language:** version 3 has no language menu. It reads the browser's language (`bn` → Bangla, anything else → English) for Santa's voice, and the AI is told to reply in whatever language the caller uses.

**Test after connecting:** make one call and check that Santa's replies are no longer the scripted ones. Then make one signup and check that the row appears in the Sheet.

## 5. Decisions still open before sharing publicly

These were raised and are not decided yet:

- **Retention.** Suggested: delete emails 30 days after the launch email, or after 12 months if there is no launch.
- **Contact email for removal requests.** The page promises "you can leave any time", but there is no way to do that yet. Add the address, and put an unsubscribe link in every email.
- **Sheet access.** Suggested: two people at most, with link sharing off.
- **A short privacy note.** It should cover what is collected (date, email, chosen feature, whether they came from the call, consent), why, how long it's kept, and how to ask for deletion. If visitors may come from the EU or UK, have it checked against their privacy law.
- **AI disclosure.** If Santa's AI is on, say on the page that the caller's first name and messages go to Anthropic to generate replies. Voice input also uses the browser's own speech service.

What is **not** saved: the caller's name, what they said to Santa, voice recordings, location or phone number.

## 6. Where things are

| Area | Files |
|---|---|
| Version, theme and link settings | `site.config.json`, plugin in `vite.config.ts`, inline script at the top of `index.html` and `wishlist.html` |
| Page one, the call | `index.html`, `src/call.ts` (flow, timer, voice, captions, farewell), `src/lib/script.ts` (Santa's scripted fallback lines) |
| Version 3 film | `src/scenes/film-video.ts`, videos in `public/film3v/` |
| Santa's video (call and intro card) | `src/scenes/santa.ts`, clips `public/media/santa-{idle,talk,wave}.mp4` |
| Page two, the wishlist | `wishlist.html`, `src/wishlist.ts` (form), `src/features.ts`, `src/v3-wish.ts` (version 3 sections), `src/scenes/holo.ts` (hologram), `public/v3/` (Christmas background), `public/media/memorial/` |
| Styles | `src/styles/` (`v3-call.css` and `v3-xmas.css` are version 3) |
| Backend | `api/santa.js`, `api/wishlist.js`, `apps-script.gs`, `public/config.js` |
| Film source scripts | `film-src/compose.py` (builds the film), `film-src/portrait.py` (phone cut), `film-src/align.py` |
| Test scripts | `tools/qa/` (section 8) |
| Versions 1, 2 and 4 only | `src/scenes/film.ts` and `public/film/` (canvas film), the 3D cottage scenes in `src/scenes/`, `dev/` (scene test pages) |

Stack: Vite 8, TypeScript (strict), three.js, GSAP 3 (ScrollTrigger, SplitText) and Lenis. There is no framework. `npm install`, `npm run dev`, `npm run build`.

## 7. The film

- **What it is:** 720 frames at 36 fps, scrubbed by scroll. GSAP ScrollTrigger maps the scroll position to the video's playhead, from the top of `#film-story` to the bottom of `#intro`.
- **Three cuts**, each a normal MP4 plus a `-frag.mp4` streaming copy:
  - `cabin-1600`: desktop, 11.8 MB
  - `cabin-1280`: landscape phones and small screens, 7.6 MB
  - `cabin-portrait`: portrait phones and tablets, 4.8 MB. The film is a little zoomed out, with a soft blurred extension above and below, and the crop follows the moon, the parked sleigh and the tree.
- **Loading:**
  - The `-frag.mp4` file is streamed into a MediaSource as it downloads. The opening can be scrolled within about a second, and if the reader scrolls past what has arrived, the film eases forward instead of freezing.
  - Browsers without MediaSource (iPhones before iOS 17.1) download the whole file first.
  - The waving-Santa clips wait until the film has loaded.
- **How it was made:**
  - Kling (free plan) clips at 480p, with the watermark corners cropped.
  - Upscaled with Real-ESRGAN, and frames interpolated to 36 fps.
  - The clear sky, the cabin with the parked sleigh, and the wider room are Google Gemini edits.
  - `compose.py` blends everything with moving dissolves. It also paints in the sleigh, which passes behind the trees.
  - The source frames and stills are large, so they're not in the repo (`film-src/seg`, `film-src/gem` are git-ignored). Ask Esam if you need them.
- **Replacing the film** (for example with a Google Flow render):
  1. Export frames, or use a 1080p MP4, at 36 fps.
  2. Run the encode commands below.
  3. If the frame count isn't 720, change `FRAMES` in `film-video.ts`.

```bash
# desktop (input: frames 1920x1080 at seg/out/f_0001.png ... or any 16:9 video)
ffmpeg -framerate 36 -i seg/out/f_%04d.png -vf scale=1600:900:flags=lanczos -c:v libx264 -preset slow -crf 26 -g 12 -keyint_min 12 -bf 0 -sc_threshold 0 -pix_fmt yuv420p -movflags +faststart -an public/film3v/cabin-1600.mp4
# small screens: same with scale=1280:720 and -crf 27 → cabin-1280.mp4
# phones: python film-src/portrait.py, then encode seg/portrait/f_%04d.png (720x1280, -crf 27) → cabin-portrait.mp4
# then a streaming copy of each:
ffmpeg -i public/film3v/cabin-1600.mp4 -c copy -movflags frag_keyframe+empty_moov+default_base_moof public/film3v/cabin-1600-frag.mp4
```

Keep the keyframe every 12 frames (`-g 12`): it makes every seek cheap enough for smooth scrubbing.

## 8. Checking performance

The scripts in `tools/qa/` use Playwright (`npm i -D playwright` and `npx playwright install chromium` first). Run them against `npx vite preview` or a live URL. Add `GPU=1` to use the real graphics card.

| Script | What it checks |
|---|---|
| `film-smooth.mjs <url> [w] [h]` | Frame rate and film steps while scrolling with the page already loaded. Target: about 60 fps, and the film reaches frame 719 on desktop. |
| `film-coldstart.mjs <url> [w] [h] [mbps]` | Empty cache on a throttled connection, scrolling straight away. Shows whether the film freezes while it loads. |
| `intro-shot.mjs <url> <out.png> [w] [h]` | Screenshot of the call form at the end of the film, plus where the elements sit. |
| `film-strip.mjs <url> <out.png> [w] [h]` | Six screenshots along the film. |
| `net-list.mjs <url>` | The biggest downloads in the first five seconds. |

Last results:
- 59 to 60 fps on desktop and phone.
- On a cold start at 8 to 10 Mbps, the film follows the scroll from the first second.

## 9. Known limits

- **Voice works best in Chrome or Edge.** Safari and Firefox have weaker speech recognition. Typing always works.
- **Turning a phone after the page loads** keeps the film cut it started with. Reloading picks the right one.
- **Media terms:**
  - The film and memorial images were made on free plans (Kling, Gemini). Check their terms before paid promotion.
  - Santa's video clips and poster come from the teammate's demo.
- **Safety:**
  - Santa never asks for personal details and never promises gifts. He points sad or scared callers to a trusted grown-up, and says he's an AI character if asked.
  - The signup needs a consent box: 13 or older, or a parent using their own email.
