import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

/*
 * Version 3 only, page two (see wishlist.ts: everything here runs behind `if (V3)`).
 *  - the teammate's Christmas night around the page: snowfall (public/v3/sky.js) and the garland,
 *    string lights, sleigh, ornaments and North Pole scene (public/v3/scene.js)
 *  - "Read the holy books": four identical floating books that take turns opening, in one panel
 *  - "Memorial Corner": Nani's portrait in a gold frame, with a slot for a looping video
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

/* ---------- 03: Nani ---------- */
const NANI_VIDEO = '/media/nani-idle.mp4'

export function mountNani(opts: { still: boolean }) {
  const fig = document.querySelector<HTMLElement>('#memorial .art')
  const tpl = document.getElementById('v3-nani') as HTMLTemplateElement | null
  if (!fig || !tpl) return
  fig.setAttribute('aria-label', "Example memorial: Nani's Corner")
  const frame = tpl.content.firstElementChild!.cloneNode(true) as HTMLElement
  fig.querySelector('.voice-photo')?.replaceWith(frame)
  // a small wave in the voice-note pill (it moves only while the example plays)
  const wave = el('span', 'vn-wave', { 'aria-hidden': 'true' })
  wave.innerHTML = Array.from({ length: 14 }, (_, k) => `<i style="--k:${k};--h:${(0.3 + 0.6 * Math.abs(Math.sin(k * 1.7))).toFixed(2)}"></i>`).join('')
  fig.querySelector('.vn-label')?.after(wave)

  const move = frame.querySelector<HTMLElement>('.nani-move')!
  const view = onScreen(frame, '0px')

  // slow parallax as the panel passes (the picture's own breathing is CSS, paused off screen)
  if (!opts.still) {
    gsap.fromTo(move, { yPercent: -2.6 }, { yPercent: 2.6, ease: 'none', scrollTrigger: { trigger: '#memorial', start: 'top bottom', end: 'bottom top', scrub: true } })
  }

  // The looping clip: if public/media/nani-idle.mp4 exists it fades in over the picture (poster = the
  // picture, same framing); if it's missing or can't play, it's removed and the picture stays.
  if (opts.still) return
  let video: HTMLVideoElement | null = null
  const tryVideo = () => {
    const v = document.createElement('video')
    v.className = 'nani-video'
    v.muted = true
    v.loop = true
    v.playsInline = true
    v.preload = 'auto'
    v.poster = '/media/nani.webp'
    v.setAttribute('muted', '')
    v.setAttribute('playsinline', '')
    v.setAttribute('aria-hidden', 'true')
    v.addEventListener('error', () => {
      v.remove()
      video = null
    }, { once: true })
    v.addEventListener('playing', () => frame.classList.add('has-video'), { once: true })
    v.addEventListener('canplay', () => {
      if (view.on) v.play().catch(() => {})
    }, { once: true })
    v.src = NANI_VIDEO
    move.appendChild(v)
    video = v
  }
  ScrollTrigger.create({ trigger: '#memorial', start: 'top bottom+=500', once: true, onEnter: tryVideo })
  // play only while it's on screen
  new IntersectionObserver(([e]) => {
    if (!video) return
    if (e.isIntersecting && !document.hidden) video.play().catch(() => {})
    else video.pause()
  }).observe(frame)
}
