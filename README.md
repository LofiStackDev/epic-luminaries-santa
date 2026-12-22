# Talk to Santa · Epic Luminaries Christmas special

A free one-minute call with Santa (voice or text) that ends on the Epic Luminaries wishlist. It's one codebase with two art directions:

| Edition | Look | Chosen by |
|---|---|---|
| **Storybook** | an ink-drawn cottage on deep pine green, cream paper and a red wax seal | `storybook` in the hostname, or `?theme=storybook` |
| **Gilded** | Epic Luminaries' gold leaf on midnight, with one Christmas red | any other hostname, or `?theme=gilded` |

## Pages
- `index.html` + `src/call.ts`: a loader with a sound choice, then a 3D ink cottage in the snow (`src/scenes/house.ts`). The visitor types a name and knocks. The camera goes through the door, Santa's voice orb (`src/scenes/orb.ts`) talks for 60 seconds, then the camera pulls back out and the page hands off to the wishlist.
- `wishlist.html` + `src/wishlist.ts`: the wishlist letter (form), a scroll-driven crystal ring (`src/scenes/crystal.ts`), the three product sections (luminary ornaments, holy-books shelf, Memorial Corner), FAQ and the final call to action. It links to the main site at https://epic-luminaries.vercel.app/.

Stack: Vite + TypeScript, three.js, GSAP (ScrollTrigger, SplitText), Lenis.

## Run
```
npm install
npm run dev        # http://localhost:5173 (?theme=storybook or ?theme=gilded)
npm run build
```

## Backend (connect later)
The front end already calls these routes. Until they are configured, Santa answers with scripted lines and the wishlist shows "isn't connected yet".

- `api/santa.js`: Santa's AI replies (Claude), with child-safety rules in the system prompt.
- `api/wishlist.js`: sends each signup to a Google Sheet webhook.

Vercel environment variables:

| Name | What it is |
|---|---|
| `ANTHROPIC_API_KEY` | needed for real AI replies. Set a monthly spend limit on the key. |
| `SANTA_MODEL` | optional. Defaults to `claude-opus-5-5`; `claude-haiku-5-5` costs less per call. |
| `WISHLIST_WEBHOOK_URL` | needed to keep signups. A Google Apps Script web app (see `apps-script.gs`). |
| `WISHLIST_SECRET` | optional shared secret for the webhook. |

On static hosting with no `/api` routes, paste the Apps Script web-app URL into `public/config.js` (`endpoint`). That one script then handles both Santa's replies and the signups.

## Safety
Santa never asks for personal details, never promises gifts, points sad or scared callers to a trusted grown-up, and says he is an AI character if asked. The wishlist asks for consent (13+ or a parent's email). Keep a spend limit on the API key and take the AI route down after the campaign.
