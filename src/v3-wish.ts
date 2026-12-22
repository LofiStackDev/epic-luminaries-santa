import { gsap } from 'gsap'

/*
 * Version 3 only, page two (see wishlist.ts: everything here runs behind `if (V3)`).
 *  - the teammate's Christmas night around the page: snowfall (public/v3/sky.js) and the garland,
 *    string lights, sleigh, ornaments and North Pole scene (public/v3/scene.js)
 *  - "Read the holy books": four identical floating books that take turns opening, in one panel
 *  - "Memorial Corner": four example memorials (backlit silhouettes) that take turns in a gold frame
 */

const el = (tag: string, cls: string, attrs: Record<string, string> = {}) => {
  const n = document.createElement(tag)
  n.className = cls
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
  return n
}

/** Keeps `on` true only while the element is (nearly) on screen. */
function onScreen(target: Element, margin = '80px 0px') {
  const state = { on: false }
  new IntersectionObserver(([e]) => (state.on = e.isIntersecting), { rootMargin: margin }).observe(target)
  return state
}

/* ---------- the teammate's background ---------- */
export function mountXmasBackground() {
  const first = document.body.firstElementChild
  const nodes = [
    el('canvas', '', { id: 'sky', 'aria-hidden': 'true' }),
    el('div', 'garland', { 'aria-hidden': 'true' }),
    el('div', 'xm-lights', { 'data-lights': '', 'aria-hidden': 'true' }),
    el('div', 'xm-scene', { 'data-scene': '', 'aria-hidden': 'true' }),
  ]
  for (const n of nodes) document.body.insertBefore(n, first)
  // their scripts look these elements up as soon as they run, so they load after the markup is in
  for (const src of ['/v3/sky.js', '/v3/scene.js']) {
    const s = document.createElement('script')
    s.src = src
    s.async = true
    document.body.appendChild(s)
  }
  return nodes.slice(2) as HTMLElement[]
}

/* ---------- 02: four holy books ---------- */
const BOOKS = [
  { faith: 'Hindu', name: 'Bhagavad Gita' },
  { faith: 'Christian', name: 'Holy Bible' },
  { faith: 'Muslim', name: 'Holy Quran' },
  { faith: 'Buddhist', name: 'Dhammapada' },
]

export function mountBooks(opts: { still: boolean }) {
  const old = document.querySelector<HTMLElement>('#books .art')
  if (!old) return
  const fig = el('figure', 'art art-books3', {
    'aria-label': 'Four identical holy books side by side: the Bhagavad Gita, the Holy Bible, the Holy Quran and the Dhammapada',
  })
  fig.innerHTML = `<div class="b3-light" aria-hidden="true"></div>
    <ul class="b3-row">${BOOKS.map(
      (b, i) => `<li class="b3" style="--i:${i}">
        <button class="b3-hit" type="button" aria-pressed="false" aria-label="${b.name}, ${b.faith} scripture">
          <span class="b3-float"><span class="b3-book">
            <span class="b3-back"></span><span class="b3-spine"></span><span class="b3-edge"></span><span class="b3-top"></span>
            <span class="b3-page"><i class="b3-orn"></i><small>${b.faith}</small><b>${b.name}</b><i class="b3-rule"></i></span>
            <span class="b3-cover"><span class="b3-front"><i class="b3-frame"></i><b>${b.name}</b></span><span class="b3-inside"></span></span>
            <span class="b3-snow"></span>
          </span></span>
          <span class="b3-shadow"></span>
        </button>
        <p class="b3-label" aria-hidden="true"><span>${b.faith}</span><b>${b.name}</b></p>
      </li>`,
    ).join('')}</ul>`
  old.replaceWith(fig)

  const items = Array.from(fig.querySelectorAll<HTMLElement>('.b3'))
  const buttons = items.map((li) => li.querySelector<HTMLButtonElement>('.b3-hit')!)
  const view = onScreen(fig)
  let current = -1
  let held = -1 // a book the visitor is pointing at or has tapped
  let resumeAt = 0
  const open = (i: number) => {
    current = i
    items.forEach((li, j) => li.classList.toggle('is-open', j === i))
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)))
  }
  buttons.forEach((b, i) => {
    b.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return
      held = i
      open(i)
    })
    b.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return
      held = -1
      resumeAt = performance.now() + 1500
    })
    b.addEventListener('click', () => {
      open(i)
      resumeAt = performance.now() + 6000
    })
    b.addEventListener('focus', () => {
      if (!b.matches(':focus-visible')) return // keyboard only; a tap shouldn't stop the turns for good
      held = i
      open(i)
    })
    b.addEventListener('blur', () => {
      held = -1
      resumeAt = performance.now() + 1500
    })
  })
  // they take turns in a fixed order, each open for the same time; none is shown first on its own
  if (!opts.still) {
    window.setInterval(() => {
      if (!view.on || document.hidden || held >= 0 || performance.now() < resumeAt) return
      open((current + 1) % BOOKS.length)
    }, 3600)
  }
}

/* ---------- 03: Memorial Corner, a rotating set of example memorials ---------- */
/*
 * The person remembered can be anyone: four example memorials take turns, each a softly backlit
 * silhouette in the gold frame. Images live in public/media/memorial/ (16:9: <name>.webp 1344 × 756 and
 * <name>-960.webp 960 × 540 for phones). If one ever fails to load, that slot falls back to /media/nani.webp.
 */
const MEMORIALS = [
  { img: '/media/memorial/grandpa.webp', alt: 'Silhouette of an older man', name: 'A corner for someone wise', memories: 32, notes: 4, quote: '“Walk slowly. The good things wait for you.”' },
  { img: '/media/memorial/grandma.webp', alt: 'Silhouette of an older woman', name: 'A corner for someone kind', memories: 24, notes: 6, quote: '“Cook slowly, and feed whoever comes to the door.”' },
  { img: '/media/memorial/mum.webp', alt: 'Silhouette of a woman', name: 'A corner for someone who held you', memories: 57, notes: 11, quote: '“Eat first. Then tell me everything.”' },
  { img: '/media/memorial/sam.webp', alt: 'Silhouette of a young man', name: 'A corner for someone who made you laugh', memories: 18, notes: 3, quote: '“Last one to the lake buys the coffee.”' },
]
const MEM_FALLBACK = '/media/nani.webp'
const MEM_EVERY = 5000 // ms each example stays
const MEM_TEXT_FADE = 450 // ms, text out, then in

export function mountMemorial(opts: { still: boolean }) {
  const fig = document.querySelector<HTMLElement>('#memorial .art')
  if (!fig) return
  fig.classList.add('art-mem3')
  fig.setAttribute('aria-label', 'Example memorials: four people someone might remember, shown one at a time')

  const frame = el('div', 'mem-frame')
  frame.innerHTML = `<div class="mem-media"><div class="mem-move">${MEMORIALS.map(
    (m, i) =>
      `<img class="mem-slide${i === 0 ? ' is-on' : ''}" src="${m.img}" srcset="${m.img.replace('.webp', '-960.webp')} 960w, ${m.img} 1344w" sizes="(max-width: 640px) 92vw, (max-width: 1024px) 680px, 600px" width="1344" height="756" alt="${m.alt}" ${i === 0 ? '' : 'aria-hidden="true" loading="lazy" '}decoding="async" />`,
  ).join('')}</div></div><span class="mem-glow" aria-hidden="true"></span>
    <div class="mem-dots" role="group" aria-label="Example memorials">${MEMORIALS.map(
      (m, i) => `<button type="button" aria-pressed="${i === 0}" aria-label="Show example: ${m.name}"><i aria-hidden="true"></i></button>`,
    ).join('')}</div>`
  fig.querySelector('.voice-photo')?.replaceWith(frame)

  // safety net only: a picture that fails to load falls back to the old portrait
  const slides = Array.from(frame.querySelectorAll<HTMLImageElement>('.mem-slide'))
  slides.forEach((img) =>
    img.addEventListener('error', () => {
      if (img.src.endsWith(MEM_FALLBACK)) return
      img.removeAttribute('srcset')
      img.src = MEM_FALLBACK
    }),
  )
  const dots = Array.from(frame.querySelectorAll<HTMLButtonElement>('.mem-dots button'))

  // a small wave in the voice-note pill (it moves only while the example plays)
  const wave = el('span', 'vn-wave', { 'aria-hidden': 'true' })
  wave.innerHTML = Array.from({ length: 14 }, (_, k) => `<i style="--k:${k};--h:${(0.3 + 0.6 * Math.abs(Math.sin(k * 1.7))).toFixed(2)}"></i>`).join('')
  fig.querySelector('.vn-label')?.after(wave)

  // the text that changes with each example
  const meta = fig.querySelector<HTMLElement>('.voice-meta')!
  const quote = fig.querySelector<HTMLElement>('.mem-quote')!
  const nameEl = meta.querySelector<HTMLElement>('.mem-name')!
  const kEl = meta.querySelector<HTMLElement>('.mem-k')!
  const dd = meta.querySelectorAll<HTMLElement>('.mem-stats dd')
  const fill = (i: number) => {
    const m = MEMORIALS[i]
    kEl.textContent = 'Example memorial'
    nameEl.textContent = m.name
    dd[0].textContent = '1'
    dd[1].textContent = String(m.memories)
    dd[2].textContent = String(m.notes)
    quote.textContent = m.quote
  }
  fill(0)

  let current = 0
  let swapTimer = 0
  const show = (i: number) => {
    if (i === current) return
    current = i
    slides.forEach((img, j) => {
      const on = j === i
      img.classList.toggle('is-on', on)
      if (on) img.removeAttribute('aria-hidden')
      else img.setAttribute('aria-hidden', 'true')
      if (on) img.loading = 'eager'
    })
    dots.forEach((d, j) => d.setAttribute('aria-pressed', String(j === i)))
    // text fades out, changes, and fades back in alongside the picture's cross-fade
    window.clearTimeout(swapTimer)
    if (opts.still) return fill(i)
    fig.classList.add('mem-swapping')
    swapTimer = window.setTimeout(() => {
      fill(i)
      fig.classList.remove('mem-swapping')
    }, MEM_TEXT_FADE)
  }
  // warm the next picture a little before it's needed
  const preload = (i: number) => (slides[i].loading = 'eager')

  // rotation: every ~5 s while on screen and the tab is visible; held while pointed at or focused;
  // reduced motion shows the first and leaves the choice to the dots
  const view = onScreen(fig, '0px')
  let nextAt = performance.now() + MEM_EVERY
  let held = false
  dots.forEach((d, i) =>
    d.addEventListener('click', () => {
      show(i)
      nextAt = performance.now() + MEM_EVERY * 2
    }),
  )
  // it keeps changing on its own (also with reduced motion, where the swap is an instant cut);
  // only keyboard focus on the dots holds it, so someone choosing with the keyboard isn't overruled
  fig.addEventListener('focusin', (e) => ((e.target as HTMLElement).matches?.('button') ? (held = true) : null))
  fig.addEventListener('focusout', () => {
    held = false
    nextAt = Math.max(nextAt, performance.now() + 2000)
  })
  {
    window.setInterval(() => {
      const now = performance.now()
      if (!view.on || document.hidden || held) {
        // don't let the clock run out while nobody can see it
        nextAt = Math.max(nextAt, now + 1500)
        return
      }
      if (now >= nextAt - 1500) preload((current + 1) % MEMORIALS.length)
      if (now < nextAt) return
      show((current + 1) % MEMORIALS.length)
      nextAt = now + MEM_EVERY
    }, 250)
  }

  // slow parallax as the panel passes (the picture's own breathing is CSS, paused off screen)
  if (!opts.still) {
    const move = frame.querySelector<HTMLElement>('.mem-move')!
    gsap.fromTo(move, { yPercent: -2.6 }, { yPercent: 2.6, ease: 'none', scrollTrigger: { trigger: '#memorial', start: 'top bottom', end: 'bottom top', scrub: true } })
  }
}
