import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { GL, V3 } from './theme'
import type { Holo } from './scenes/holo'

/* The visuals beside the three gifts: a luminary hologram, four lanterns, a voice ring. */

const CDN = 'https://res.cloudinary.com/dqomhqbxu/image/upload'
const portrait = (img: string, w: number) => `${CDN}/w_${w},h_${w},c_fill,g_face,f_auto,q_auto/${img}.png`
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const HOLO = [
  { short: 'Tagore', name: 'Rabindranath Tagore', era: '1861 to 1941', img: 'v1773431188/tagore_vraa80' },
  { short: 'Einstein', name: 'Albert Einstein', era: '1879 to 1955', img: 'v1773431165/einstein_gbxzma' },
  { short: 'Aurelius', name: 'Marcus Aurelius', era: '121 to 180', img: 'v1773431166/aurelius_wrsqps' },
  { short: 'the Buddha', name: 'Buddha', era: 'c. 5th century BCE', img: 'v1773431171/buddha_xe7pk1' },
]

/** Keeps a flag true only while the section is on screen. */
function watch(selector: string) {
  const state = { on: false }
  ScrollTrigger.create({ trigger: selector, start: 'top bottom', end: 'bottom top', onToggle: (st) => (state.on = st.isActive) })
  return state
}

/** A 2D canvas that tracks its CSS size at a capped pixel ratio. */
function fitCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, cap: number) {
  const size = { w: 0, h: 0 }
  const dpr = Math.min(window.devicePixelRatio || 1, cap)
  const fit = () => {
    size.w = canvas.clientWidth
    size.h = canvas.clientHeight
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  new ResizeObserver(fit).observe(canvas)
  fit()
  return size
}

export function initFeatures(opts: { tier: 'low' | 'mid' | 'high'; still: boolean }) {
  const { tier, still } = opts

  /* ---------- 01: a luminary as a particle hologram ---------- */
  {
    const picker = $('holo-picker')
    const nameEl = $('holo-name')
    const eraEl = $('holo-era')
    const host = $('holo')
    picker.innerHTML = HOLO.map(
      (l, i) => `<li><button type="button" class="${i === 0 ? 'is-on' : ''}" data-i="${i}" aria-pressed="${i === 0}">
        <img src="${portrait(l.img, V3 ? 80 : 64)}" alt="" width="${V3 ? 32 : 26}" height="${V3 ? 32 : 26}" loading="lazy" decoding="async" /><span>${l.short}</span></button></li>`,
    ).join('')
    let holo: Holo | null = null
    let pick = 0
    ScrollTrigger.create({
      trigger: '#talk',
      start: 'top bottom+=600',
      once: true,
      onEnter: () =>
        void import('./scenes/holo').then(({ createHolo }) => {
          // version 3: white light on the green panel, and the face fills the taller stage like the EL demo
          holo = createHolo(host, V3 ? { palette: GL, tier, reducedMotion: still, tint: 'white', fill: 1 } : { palette: GL, tier, reducedMotion: still })
          holo.morph(HOLO[pick].img)
        }),
    })
    ScrollTrigger.create({ trigger: '#talk', start: 'top bottom', end: 'bottom top', onToggle: (st) => holo?.setActive(st.isActive) })
    const choose = (i: number) => {
      pick = i
      picker.querySelectorAll('button').forEach((b, j) => {
        b.classList.toggle('is-on', j === i)
        b.setAttribute('aria-pressed', String(j === i))
      })
      nameEl.textContent = HOLO[i].name
      eraEl.textContent = HOLO[i].era
      holo?.morph(HOLO[i].img)
      if (!still) gsap.fromTo('.holo-id', { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out' })
    }
    let touched = false
    picker.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button')
      if (!btn) return
      touched = true
      choose(Number(btn.dataset.i))
    })
    // drift through the four on their own until someone chooses
    setInterval(() => {
      if (touched || !holo || document.hidden || still) return
      if (ScrollTrigger.isInViewport(host, 0.3)) choose((pick + 1) % HOLO.length)
    }, 7000)
  }

  /* ---------- 02: four lanterns, sparks rising into one shared light (version 3 has floating books instead, see v3-wish.ts) ---------- */
  if (!V3) {
    const canvas = $<HTMLCanvasElement>('sparks')
    const ctx = canvas.getContext('2d')
    const view = watch('#books')
    if (ctx) {
      const size = fitCanvas(canvas, ctx, 1.5)
      type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number }
      let sparks: Spark[] = []
      const flameEls = Array.from(canvas.parentElement!.querySelectorAll<HTMLElement>('.lantern-flame'))
      // flame positions relative to the canvas, measured on resize only (no layout reads per frame)
      let flames: { x: number; y: number }[] = []
      const measure = () => {
        const c = canvas.getBoundingClientRect()
        flames = flameEls.map((f) => {
          const r = f.getBoundingClientRect()
          return { x: r.left + r.width / 2 - c.left, y: r.top - c.top }
        })
      }
      new ResizeObserver(measure).observe(canvas)
      ScrollTrigger.create({ trigger: '#books', start: 'top 80%', onEnter: () => setTimeout(measure, 1600), onEnterBack: measure })
      let last = performance.now()
      const loop = (now: number) => {
        requestAnimationFrame(loop)
        const dt = Math.min((now - last) / 1000, 0.05)
        last = now
        if (!view.on || document.hidden) return
        const { w, h } = size
        ctx.clearRect(0, 0, w, h)
        const meet = { x: w / 2, y: h * 0.13 }
        const halo = ctx.createRadialGradient(meet.x, meet.y, 0, meet.x, meet.y, Math.min(w, h) * 0.42)
        halo.addColorStop(0, 'rgba(255, 217, 138, 0.24)')
        halo.addColorStop(1, 'rgba(255, 217, 138, 0)')
        ctx.fillStyle = halo
        ctx.fillRect(0, 0, w, h)
        if (!still) {
          for (const f of flames) {
            if (Math.random() > 0.45) continue
            sparks.push({ x: f.x + (Math.random() - 0.5) * 6, y: f.y, vx: 0, vy: -22 - Math.random() * 24, life: 0, max: 2.6 + Math.random() * 1.6, r: 0.6 + Math.random() * 1.3 })
          }
        }
        ctx.fillStyle = GL.orb.hi
        sparks = sparks.filter((s) => (s.life += dt) < s.max)
        for (const s of sparks) {
          // each spark leans toward the one light above as it rises
          s.vx += ((meet.x - s.x) * 0.35 - s.vx) * dt
          s.vy += ((meet.y - s.y) * 0.25 - s.vy) * dt * 0.6
          s.x += s.vx * dt + Math.sin((s.life + s.r) * 3) * 0.25
          s.y += s.vy * dt
          const k = 1 - s.life / s.max
          ctx.globalAlpha = Math.min(1, k * 1.4) * 0.9
          ctx.beginPath()
          ctx.arc(s.x, s.y, s.r * (0.6 + k * 0.6), 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      }
      requestAnimationFrame(loop)
    }
  }

  /* ---------- 03: the example voice note as a ring of light (animation only, no audio) ---------- */
  {
    const canvas = $<HTMLCanvasElement>('voice-ring')
    const ctx = canvas.getContext('2d')
    const btn = $<HTMLButtonElement>('vn-play')
    const time = $('vn-time')
    const view = watch('#memorial')
    const LEN = 42
    const BARS = 120
    // a fixed, speech-like envelope so the ring reads as one particular recording
    const shape = Array.from({ length: BARS }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin(i * 0.61) * Math.cos(i * 0.17 + 1.3)) * (0.6 + 0.4 * Math.sin(i * 0.05)))
    let playing = false
    let played = 0
    btn.addEventListener('click', () => {
      playing = !playing
      if (playing && played >= LEN) played = 0
      btn.setAttribute('aria-pressed', String(playing))
    })
    if (V3) {
      // version 3 shows Nani's portrait instead of the ring: only the example's countdown runs, and only while it plays
      let last = 0
      const tick = (now: number) => {
        if (!playing) return
        played = Math.min(LEN, played + Math.min((now - (last || now)) / 1000, 0.05))
        last = now
        time.textContent = `0:${String(Math.max(0, Math.ceil(LEN - played))).padStart(2, '0')}`
        if (played >= LEN) {
          playing = false
          btn.setAttribute('aria-pressed', 'false')
          return
        }
        requestAnimationFrame(tick)
      }
      btn.addEventListener('click', () => {
        last = 0
        if (playing) requestAnimationFrame(tick)
      })
    } else if (ctx) {
      const photo = canvas.parentElement!.querySelector<HTMLElement>('.voice-photo')!
      const size = fitCanvas(canvas, ctx, 1.75)
      type Mote = { a: number; r: number; v: number; life: number }
      let motes: Mote[] = []
      let centre = { x: 0, y: 0, r: 0 }
      const measure = () => {
        const pr = photo.getBoundingClientRect()
        const cr = canvas.getBoundingClientRect()
        centre = { x: pr.left + pr.width / 2 - cr.left, y: pr.top + pr.height / 2 - cr.top, r: pr.width / 2 + 12 }
      }
      new ResizeObserver(measure).observe(canvas)
      ScrollTrigger.create({ trigger: '#memorial', start: 'top 80%', onEnter: () => setTimeout(measure, 1500), onEnterBack: measure })
      let last = performance.now()
      let t = 0
      const loop = (now: number) => {
        requestAnimationFrame(loop)
        const dt = Math.min((now - last) / 1000, 0.05)
        last = now
        if (!view.on || document.hidden) return
        t += dt
        if (playing) {
          played += dt
          if (played >= LEN) {
            played = LEN
            playing = false
            btn.setAttribute('aria-pressed', 'false')
          }
        }
        time.textContent = `0:${String(Math.max(0, Math.ceil(LEN - played))).padStart(2, '0')}`
        const { w, h } = size
        const { x: cx, y: cy, r: R } = centre
        const maxBar = Math.min(w, h) * 0.15
        ctx.clearRect(0, 0, w, h)
        const glow = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R + maxBar * 2)
        glow.addColorStop(0, `rgba(255, 210, 140, ${playing ? 0.22 : 0.1})`)
        glow.addColorStop(1, 'rgba(255, 210, 140, 0)')
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, w, h)
        const head = played / LEN
        ctx.lineCap = 'round'
        for (let i = 0; i < BARS; i++) {
          const f = i / BARS
          const a = f * Math.PI * 2 - Math.PI / 2
          const near = playing && Math.abs(f - head) < 0.05
          const len = 4 + shape[i] * maxBar * (near ? 1 + 0.5 * Math.sin(t * 18 + i) : 1) * (still ? 1 : 0.92 + 0.08 * Math.sin(t * 1.4 + i * 0.3))
          const done = f <= head && played > 0
          ctx.strokeStyle = done ? GL.orb.hi : 'rgba(255, 241, 223, 0.3)'
          ctx.lineWidth = done ? 2.4 : 1.7
          ctx.beginPath()
          ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
          ctx.lineTo(cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len))
          ctx.stroke()
          // while it plays, the voice lifts off the ring as small lights
          if (near && !still && Math.abs(f - head) < 0.01 && Math.random() < 0.7) motes.push({ a, r: R + len, v: 18 + Math.random() * 26, life: 0 })
        }
        ctx.fillStyle = GL.orb.hi
        motes = motes.filter((m) => (m.life += dt) < 3)
        for (const m of motes) {
          m.r += m.v * dt
          m.a += dt * 0.08
          ctx.globalAlpha = (1 - m.life / 3) * 0.85
          ctx.beginPath()
          ctx.arc(cx + Math.cos(m.a) * m.r, cy + Math.sin(m.a) * m.r, 1.4, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      }
      requestAnimationFrame(loop)
    }
  }
}
