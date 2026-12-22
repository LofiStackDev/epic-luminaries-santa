import './styles/base.css'
import './styles/wish.css'
import './styles/features.css'
import './styles/v3-xmas.css'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import Lenis from 'lenis'
import { GL, V3, deviceTier, prefersReducedMotion } from './theme'
import { startSnow } from './lib/snow'
import { initFeatures } from './features'
import { mountBooks, mountMemorial, mountXmasBackground } from './v3-wish'
import type { CrystalRing } from './scenes/crystal'

gsap.registerPlugin(ScrollTrigger, SplitText)

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const still = prefersReducedMotion()
const tier = deviceTier()
const CDN = 'https://res.cloudinary.com/dqomhqbxu/image/upload'
const portrait = (img: string, w: number) => `${CDN}/w_${w},h_${w},c_fill,g_face,f_auto,q_auto/${img}.png`

/* ---------- carry the theme choice and the caller's name ---------- */
const params = new URLSearchParams(location.search)
const source = params.get('from') === 'santa' ? 'santa' : 'direct'
const themeQ = params.get('theme')
if (themeQ) for (const id of ['call-again', 'call-again-foot']) $<HTMLAnchorElement>(id).href = `./?theme=${encodeURIComponent(themeQ)}`
let callerName = ''
try {
  callerName = sessionStorage.getItem('santa_name') || ''
} catch {
  /* private mode */
}
if (callerName && source === 'santa') $('hello').textContent = `${callerName}, Santa sent you`

/* ---------- smooth scroll ---------- */
let lenis: Lenis | null = null
if (!still) {
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.9 })
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add((time) => lenis!.raf(time * 1000))
  gsap.ticker.lagSmoothing(0)
}
document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) =>
  a.addEventListener('click', (e) => {
    const target = document.querySelector(a.getAttribute('href')!)
    if (!target) return
    e.preventDefault()
    if (lenis) lenis.scrollTo(target as HTMLElement, { offset: -90, duration: 1.4 })
    else target.scrollIntoView({ behavior: 'auto', block: 'start' })
    if (a.getAttribute('href') === '#wish-card') setTimeout(() => (document.querySelector('#wish-form input[name=feature]') as HTMLElement | null)?.focus({ preventScroll: true }), 900)
  }),
)

const onScroll = () => document.body.classList.toggle('is-scrolled', window.scrollY > 40)
window.addEventListener('scroll', onScroll, { passive: true })
onScroll()

/* ---------- atmosphere: snow and a string of lights ---------- */
// version 3 swaps both for the teammate's Christmas night (snowfall, garland, lights, sleigh, North Pole)
const xmasLayers = V3 ? mountXmasBackground() : []
if (!V3) startSnow($<HTMLCanvasElement>('snow'), { color: GL.snow, reducedMotion: still })
if (!V3) {
  const lights = $('lights')
  const n = Math.max(10, Math.round(window.innerWidth / 70))
  const hues = ['var(--gold-hi)', 'var(--accent-hi)', 'var(--glow)', '#7fd1a8']
  lights.innerHTML = `<svg viewBox="0 0 1000 40" preserveAspectRatio="none"><path d="M0 4 ${Array.from({ length: n }, (_, i) => `Q ${((i + 0.5) / n) * 1000} 34 ${((i + 1) / n) * 1000} 4`).join(' ')}"/></svg>`
  for (let i = 0; i < n; i++) {
    const b = document.createElement('i')
    b.style.left = `${((i + 0.5) / n) * 100}%`
    b.style.setProperty('--c', hues[i % hues.length])
    b.style.animationDelay = `${(i * 0.37) % 2.4}s`
    lights.appendChild(b)
  }
}


// version 3: the holy books become four floating books, the memorial shows four example memorials in turn,
// and the crystal section (not used in version 3) is taken out of the page entirely
if (V3) {
  document.getElementById('crystal')?.remove()
  mountBooks({ still })
  mountMemorial({ still })
}
initFeatures({ tier, still })

// pause looping CSS animations (lights, lanterns, flames, the luminary ring) while they're off screen
{
  const io = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle('offscreen', !e.isIntersecting)), { rootMargin: '100px 0px' })
  document.querySelectorAll('.lights, .art, .final-ring, .w-hero').forEach((el) => io.observe(el))
  xmasLayers.forEach((el) => io.observe(el))
}

/* ---------- final ring of luminaries ---------- */
{
  const FACES = [
    'v1773431188/tagore_vraa80', 'v1773431165/einstein_gbxzma', 'v1773431185/rumi_lynshu', 'v1773431171/buddha_xe7pk1',
    'v1773431173/curie_ubwbtz', 'v1773431180/nazrul_sqm8nx', 'v1773431166/aurelius_wrsqps', 'v1773431170/gandhi_pqbwro',
    'v1773431172/davinci_zxk7fa', 'v1773431175/lalon_iszx0n', 'v1773431185/mandela_jnbsss', 'v1773431180/nightingale_clxf8b',
  ]
  const ring = $('final-ring')
  ring.innerHTML = `<div class="ring-spin">${FACES.map((f, i) => `<span style="--a:${(i / FACES.length) * 360}deg"><img src="${portrait(f, 120)}" alt="" width="60" height="60" loading="lazy" decoding="async" /></span>`).join('')}</div>`
  if (V3) fitFinalRing(FACES.map((f) => portrait(f, 96)))
}

/**
 * Version 3: the ring is sized from the words it circles, so no face ever touches the eyebrow, headline or buttons.
 * Radius = the farthest corner of the copy from its centre + half an avatar's diagonal + a margin; the section
 * grows to fit. Where that ring can't fit across the screen (phones), the faces drift by in a row above the eyebrow.
 */
function fitFinalRing(faces: string[]) {
  const section = document.querySelector<HTMLElement>('.w-final')!
  const copy = section.querySelector<HTMLElement>('.final-copy')!
  // the phone row: the faces twice over so the drift loops seamlessly
  const row = document.createElement('div')
  row.className = 'final-row'
  row.setAttribute('aria-hidden', 'true')
  row.innerHTML = `<div class="final-row-track">${[...faces, ...faces].map((src) => `<img src="${src}" alt="" width="48" height="48" loading="lazy" decoding="async" />`).join('')}</div>`
  copy.prepend(row)
  const parts = () => Array.from(copy.querySelectorAll<HTMLElement>(':scope > .eyebrow, :scope > h2, :scope > .final-actions'))
  const fit = () => {
    const av = Math.round(Math.min(64, Math.max(44, window.innerWidth * 0.045)))
    const margin = Math.max(28, av * 0.45)
    // measure the copy without the row in it
    section.classList.remove('ring-row')
    // layout boxes (offset*), so entrance animations that are still moving the words don't skew the measure
    const cx = copy.offsetWidth / 2
    const cy = copy.offsetHeight / 2
    let d = 0
    for (const p of parts()) {
      const l = p.offsetLeft
      const t = p.offsetTop
      for (const [x, y] of [[l, t], [l + p.offsetWidth, t], [l, t + p.offsetHeight], [l + p.offsetWidth, t + p.offsetHeight]]) d = Math.max(d, Math.hypot(x - cx, y - cy))
    }
    const R = Math.ceil(d + av * Math.SQRT1_2 + margin)
    const fits = 2 * R + av + 24 <= section.clientWidth
    section.classList.toggle('ring-row', !fits)
    section.style.setProperty('--ring-r', `${R}px`)
    section.style.setProperty('--ring-av', `${av}px`)
  }
  let raf = 0
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(fit)
  })
  ro.observe(section)
  document.fonts.ready.then(() => {
    fit()
    setTimeout(fit, 400) // once the headline has been split into lines
  })
  fit()
  new IntersectionObserver(([e]) => row.classList.toggle('offscreen', !e.isIntersecting), { rootMargin: '100px 0px' }).observe(row)
}

/* ---------- the crystal (not in version 3) ---------- */
if (!V3) {
  const canvas = $<HTMLCanvasElement>('crystal-canvas')
  let ring: CrystalRing | null = null
  let progress = 0
  const words = ['TALK WITH GREAT MINDS', 'READ THE HOLY BOOKS', 'KEEP THE VOICES YOU MISS']
  const load = () =>
    import('./scenes/crystal')
      .then(({ createCrystalRing }) => {
        ring = createCrystalRing(canvas, { palette: GL, tier, reducedMotion: still, words })
        ring.setProgress(progress)
        ring.setActive(ScrollTrigger.isInViewport(canvas.parentElement!, 0.25))
      })
      .catch((err) => {
        console.warn('Crystal scene unavailable.', err)
        document.body.classList.add('no-crystal')
      })
  ScrollTrigger.create({
    trigger: '#crystal',
    start: 'top bottom+=400',
    once: true,
    onEnter: () => void load(),
  })
  // the progress runs over the whole section, but the scene only renders while it fills the screen
  ScrollTrigger.create({
    trigger: '#crystal',
    start: 'top 75%',
    end: 'bottom 25%',
    onToggle: (st) => ring?.setActive(st.isActive),
  })
  ScrollTrigger.create({
    trigger: '#crystal',
    start: 'top bottom',
    end: 'bottom top',
    onUpdate: (st) => {
      progress = st.progress
      ring?.setProgress(progress)
    },
  })
  canvas.parentElement!.addEventListener(
    'pointermove',
    (e) => ring?.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1),
    { passive: true },
  )
}

/* ---------- motion ---------- */
document.fonts.ready.then(() => {
  if (still) return
  // headings rise line by line from behind a mask
  document.querySelectorAll<HTMLElement>('.split').forEach((el) => {
    const split = SplitText.create(el, { type: 'lines', mask: 'lines', linesClass: 'ln' })
    const inHero = !!el.closest('.w-hero')
    gsap.from(split.lines, {
      yPercent: 110,
      duration: 1.1,
      stagger: 0.1,
      ease: 'expo.out',
      delay: inHero ? 0.15 : 0,
      scrollTrigger: inHero ? undefined : { trigger: el, start: 'top 85%' },
    })
  })

  const hero = gsap.timeline({ defaults: { ease: 'power3.out' } })
  hero
    .from('.topbar', { y: -16, autoAlpha: 0, duration: 0.7 })
    .from('.w-hero .status', { y: 12, autoAlpha: 0, duration: 0.6 }, '<0.1')
    .from('.w-hero .lede, .w-index li', { y: 16, autoAlpha: 0, duration: 0.7, stagger: 0.07 }, '<0.35')
    .from('.letter', { y: 50, rotate: 2.5, autoAlpha: 0, duration: 1.2, ease: 'expo.out' }, '<-0.2')

  gsap.from('.w-facts li', { y: 24, autoAlpha: 0, stagger: 0.1, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: '.w-facts', start: 'top 88%' } })
  document.querySelectorAll<HTMLElement>('[data-count]').forEach((b) => {
    const end = Number(b.dataset.count)
    const o = { v: 0 }
    gsap.to(o, { v: end, duration: 1.6, ease: 'power2.out', scrollTrigger: { trigger: b, start: 'top 90%' }, onUpdate: () => (b.textContent = String(Math.round(o.v))) })
  })

  // crystal copy drifts up as the ring turns
  if (!V3) gsap.fromTo('.crystal-copy', { y: 60, autoAlpha: 0 }, { y: -40, autoAlpha: 1, ease: 'none', scrollTrigger: { trigger: '#crystal', start: 'top 70%', end: 'center center', scrub: true } })

  document.querySelectorAll<HTMLElement>('.feature').forEach((f) => {
    const copy = f.querySelectorAll('.feature-copy > p:not(.eyebrow), .ticks li')
    gsap.from(copy, { y: 18, autoAlpha: 0, stagger: 0.07, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: f, start: 'top 72%' } })
    gsap.from(f.querySelector('.feature-copy .eyebrow'), { autoAlpha: 0, x: -10, duration: 0.6, scrollTrigger: { trigger: f, start: 'top 78%' } })
    const art = f.querySelector('.art')
    gsap.from(art, { y: 70, autoAlpha: 0, duration: 1.3, ease: 'expo.out', scrollTrigger: { trigger: f, start: 'top 78%' } })
    gsap.to(art, { yPercent: -6, ease: 'none', scrollTrigger: { trigger: f, start: 'top bottom', end: 'bottom top', scrub: true } })
  })

  gsap.from('.holo-picker li', { y: 14, autoAlpha: 0, stagger: 0.08, duration: 0.7, ease: 'power3.out', scrollTrigger: { trigger: '#talk', start: 'top 70%' } })
  if (V3) {
    // the four books arrive together: none leads
    gsap.from('.b3', { y: -36, autoAlpha: 0, duration: 1.3, ease: 'power3.out', scrollTrigger: { trigger: '#books', start: 'top 70%' } })
    gsap.from('.mem-frame', { scale: 0.94, autoAlpha: 0, duration: 1.3, ease: 'expo.out', scrollTrigger: { trigger: '#memorial', start: 'top 72%' } })
  } else {
    // the four lanterns light together: none leads
    gsap.from('.lantern', { y: -50, autoAlpha: 0, duration: 1.4, ease: 'elastic.out(1, 0.6)', scrollTrigger: { trigger: '#books', start: 'top 70%' } })
    gsap.from('.voice-photo', { scale: 0.7, autoAlpha: 0, duration: 1.3, ease: 'expo.out', scrollTrigger: { trigger: '#memorial', start: 'top 72%' } })
  }
  gsap.from('.voice-meta, .voice-foot', { y: 20, autoAlpha: 0, stagger: 0.12, duration: 0.9, ease: 'power3.out', delay: 0.3, scrollTrigger: { trigger: '#memorial', start: 'top 72%' } })

  gsap.from('.faq details', { y: 20, autoAlpha: 0, stagger: 0.08, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: '.faq-list', start: 'top 82%' } })
  // (version 3 settles inward from just outside its fitted size, so the faces never pass over the words)
  gsap.from('.final-ring', { scale: V3 ? 1.12 : 0.7, autoAlpha: 0, duration: 1.6, ease: 'expo.out', scrollTrigger: { trigger: '.w-final', start: 'top 75%' } })
  gsap.from('.final-actions .btn', { y: 16, autoAlpha: 0, stagger: 0.1, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: '.w-final', start: 'top 65%' } })
  ScrollTrigger.refresh()
})

/* ---------- FAQ: smooth open/close ---------- */
document.querySelectorAll<HTMLDetailsElement>('.faq details').forEach((d) => {
  const summary = d.querySelector('summary')!
  const body = d.querySelector<HTMLElement>('.faq-a')!
  summary.addEventListener('click', (e) => {
    if (still) return
    e.preventDefault()
    if (d.open) {
      gsap.to(body, { height: 0, duration: 0.45, ease: 'power2.inOut', onComplete: () => { d.open = false; gsap.set(body, { clearProps: 'height' }) } })
      d.classList.remove('is-open')
    } else {
      d.open = true
      d.classList.add('is-open')
      gsap.fromTo(body, { height: 0 }, { height: 'auto', duration: 0.55, ease: 'power3.out', onComplete: () => ScrollTrigger.refresh() })
    }
  })
})

/* ---------- the letter: seal & send ---------- */
{
  const ENDPOINT = window.SANTA_CONFIG?.endpoint || ''
  const form = $<HTMLFormElement>('wish-form')
  const msg = $('form-msg')
  const btn = $<HTMLButtonElement>('wish-submit')
  const label = btn.querySelector('.btn-label')!
  const emailEl = $<HTMLInputElement>('email')
  const consent = $<HTMLInputElement>('consent')
  const success = $('success')

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    msg.textContent = ''
    const email = emailEl.value.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      msg.textContent = 'Please enter a valid email address.'
      emailEl.focus()
      return
    }
    if (!consent.checked) {
      msg.textContent = 'Please tick the box to join.'
      consent.focus()
      return
    }
    btn.disabled = true
    label.textContent = 'Sealing…'
    const payload = {
      action: 'wishlist',
      email,
      feature: (form.querySelector<HTMLInputElement>('input[name="feature"]:checked') || { value: '' }).value,
      consent: true,
      source,
      website: (form.elements.namedItem('website') as HTMLInputElement).value,
    }
    try {
      const res = ENDPOINT
        ? await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })
        : await fetch('/api/wishlist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok || !data.ok) throw new Error(data.error || 'save_failed')
      showSuccess()
    } catch (err) {
      const code = (err as Error).message
      msg.textContent =
        code === 'invalid_email'
          ? 'Please enter a valid email address.'
          : code === 'not_configured'
            ? "The wishlist isn't connected yet, so we couldn't save that. Please try again soon."
            : "Sorry, we couldn't save that just now. Please try again in a moment."
      btn.disabled = false
      label.textContent = 'Seal & add me to the wishlist'
    }
  })

  function showSuccess() {
    const swap = () => {
      form.hidden = true
      success.hidden = false
      success.focus({ preventScroll: true })
    }
    if (still) return swap()
    gsap
      .timeline()
      .to(form, { autoAlpha: 0, y: -10, duration: 0.35, ease: 'power2.in', onComplete: swap })
      .fromTo('.letter-success .seal', { scale: 2.4, rotate: -25, autoAlpha: 0 }, { scale: 1, rotate: -8, autoAlpha: 1, duration: 0.7, ease: 'back.out(2.2)' })
      .fromTo('.letter', { rotate: 0 }, { rotate: -0.6, duration: 0.12, yoyo: true, repeat: 1 }, '<0.45')
      .from('.letter-success > :not(.seal)', { y: 14, autoAlpha: 0, stagger: 0.08, duration: 0.6, ease: 'power3.out' }, '<0.1')
  }
}
