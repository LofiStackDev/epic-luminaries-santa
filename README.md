# Talk to Santa · Epic Luminaries Christmas special

A free two-minute call with an AI Santa (voice or text) that ends on the Epic Luminaries wishlist.

**Live:** https://epic-luminaries-santa.vercel.app (Vercel project `epic-luminaries-santa` on Lofistack's account; a custom domain comes later).

**Taking this over? Read [HANDOFF.md](HANDOFF.md)** for moving it to your account, domains, the backend, the open privacy decisions and how the film works.

## Run it

```
npm install
npm run dev        # http://localhost:5173  (version 3, the main one)
npm run build      # output in dist/
```

Stack: Vite, TypeScript, three.js, GSAP (ScrollTrigger and SplitText) and Lenis. There is no framework. Deploys to Vercel as is (`vercel.json`).

## Settings

`site.config.json` holds the main-site link and the version a domain shows. Vercel environment variables override them: `EL_SITE_URL` and `SITE_VERSION`.

| Version | What it is |
|---|---|
| **3 (main)** | Scroll film from the forest to the cabin, the teammate's video Santa, the teammate's Christmas background on page two |
| 1 | 3D ink cottage and voice orb, red |
| 2 | Same as 1, gold on black |
| 4 | Scroll film, gold on black |

To preview another version, add `?v=1` to `?v=4` to the address.

## Backend

| Route | File | Environment variables |
|---|---|---|
| `POST /api/santa` | `api/santa.js` | `ANTHROPIC_API_KEY`, optional `SANTA_MODEL` |
| `POST /api/wishlist` | `api/wishlist.js` → Google Sheet via `apps-script.gs` | `WISHLIST_WEBHOOK_URL`, optional `WISHLIST_SECRET` |

Until these are set, Santa uses scripted lines and **no signups are saved**. Setup steps are in HANDOFF.md section 4 and at the top of `apps-script.gs`.
