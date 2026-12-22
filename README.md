# Talk to Santa · Epic Luminaries Christmas special

A free one-minute call with Santa (voice or text) that ends on the Epic Luminaries wishlist.

**Main version: version 3.** Live at https://esam-santa-v3-storybook.vercel.app

| Version | Live | What's different |
|---|---|---|
| **3 (main)** | https://esam-santa-v3-storybook.vercel.app | Scroll film from the forest to the cabin, the teammate's video Santa, and the teammate's Christmas background on page two |
| 1 | https://esam-santa-storybook.vercel.app | 3D ink cottage, voice orb |
| 2 | https://esam-santa-gilded.vercel.app | Same as 1, gold on black |
| 4 | https://esam-santa-v4-gilded.vercel.app | Scroll film, gold on black |

Every version comes from this one codebase. The hostname picks the version: `-v3-`, `-v4-`, or `storybook` for the red theme. Locally, choose it in the URL: `/?theme=storybook&intro=film&v=3` and `/wishlist.html?theme=storybook&v=3`.

## Run it

```
npm install
npm run dev        # http://localhost:5173/?theme=storybook&intro=film&v=3
npm run build      # output in dist/
```

Stack: Vite, TypeScript, three.js, GSAP (ScrollTrigger and SplitText) and Lenis. There is no framework.

## Where things are

- **Page one, the call:** `index.html` and `src/call.ts`.
  - The version 3 film is `src/scenes/film-video.ts`. It is a 358-frame video in which every frame is a keyframe (`public/film3v/`), scrubbed by GSAP ScrollTrigger with Lenis.
  - Santa's video is `src/scenes/santa.ts`, using clips in `public/media/santa-*.mp4`.
  - Santa's scripted fallback lines are in `src/lib/script.ts`.
  - Version 3 styles are in `src/styles/v3-call.css`.
- **Page two, the wishlist:** `wishlist.html`, `src/wishlist.ts`, `src/features.ts` and `src/v3-wish.ts`. The hologram is `src/scenes/holo.ts`, and version 3 styles are in `src/styles/v3-xmas.css`. The Christmas background scripts are in `public/v3/`.
- **Backend:** the files in `api/`, described below.

## Connect the backend

The front end already calls these routes. Until they are set up, Santa answers with scripted lines and the wishlist shows an error, so **no signups are saved yet**.

| Route | File | What it does |
|---|---|---|
| `POST /api/santa` | `api/santa.js` | Santa's AI replies (Claude), with child-safety rules in the system prompt. Body: `{ name, lang: "en" \| "bn", messages: [{ role, content }] }`. Returns `{ reply }`. |
| `POST /api/wishlist` | `api/wishlist.js` | Sends each signup to a Google Sheet webhook. Body: `{ email, feature, consent: true, source, website }`. `website` is a honeypot field for catching bots. Returns `{ ok: true }`. |

Set these environment variables in the Vercel project, then redeploy:

| Name | What it is |
|---|---|
| `ANTHROPIC_API_KEY` | Needed for Santa's AI replies. Set a monthly spend limit on the key. |
| `SANTA_MODEL` | Optional. Defaults to `claude-opus-5-5`. `claude-haiku-5-5` costs less per call. |
| `WISHLIST_WEBHOOK_URL` | Needed to save signups. It is the URL of a Google Apps Script web app attached to a private Google Sheet; see `apps-script.gs`. |
| `WISHLIST_SECRET` | Optional shared secret, checked by the Apps Script. |

On static hosting with no `/api` routes, put the Apps Script web app URL in `public/config.js` (`endpoint`). That single script then handles both Santa's replies and the signups.

### Before sharing the link publicly

- Connect the Sheet and test one signup.
- Add a short privacy note: what is collected, why, how long it is kept, and how to ask for deletion.
- Add a contact address for removal requests, and put an unsubscribe link in every email you send.
- If Santa's AI is on, say that the caller's first name and messages go to Anthropic to generate replies. Voice input also uses the browser's speech service.
- Keep the Sheet private, shared with as few people as possible.

## Safety

Santa never asks for personal details and never promises gifts. He points sad or scared callers to a trusted grown-up, and says he is an AI character if asked. The wishlist asks for consent: the person must be 13 or older, or a parent signing up with their own email.

## Media

- **Forest-to-cabin film:** generated with Kling (free plan), with the watermark corners cropped and upscaled with Real-ESRGAN. Check Kling's terms before commercial use.
- **Santa video clips and poster:** from the teammate's demo.
- **Memorial silhouettes:** generated with Google Gemini.
- **Luminary portraits:** loaded from the Epic Luminaries Cloudinary.
