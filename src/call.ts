import './styles/base.css'
import './styles/call.css'
import './styles/v3-call.css'
import { gsap } from 'gsap'
import { GL, INTRO, THEME, V3, deviceTier, prefersReducedMotion } from './theme'
import { createOrb, type Orb, type OrbMode } from './scenes/orb'
import { TEXT, scriptedReply, type Lang } from './lib/script'
import Lenis from 'lenis'

/* Talk to Santa: knock on the cottage door, a one-minute voice + text call, then off to the wishlist. */

declare global {
  interface Window {
    SANTA_CONFIG?: { endpoint?: string }
    Jingle?: { stop(): void; setEnabled(on: boolean): void; playing: boolean }
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
    SpeechRecognition?: new () => SpeechRecognitionLike
  }
}
type SpeechRecognitionLike = {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

const CALL_SECONDS = V3 ? 120 : 60
const API_TIMEOUT_MS = 15000
const ENDPOINT = window.SANTA_CONFIG?.endpoint || ''
const q = new URLSearchParams(location.search)
const themeParam = q.get('theme') ? `&theme=${encodeURIComponent(q.get('theme')!)}` : ''
const NEXT_URL = `wishlist.html?from=santa${themeParam}${q.get('v') ? `&v=${encodeURIComponent(q.get('v')!)}` : ''}`

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const body = document.body
const still = prefersReducedMotion()
const tier = deviceTier()

const loader = $('loader'), pctEl = $('pct'), loaderActions = $('loader-actions')
const intro = $('intro'), call = $('call'), farewell = $('farewell')
const chip = $('state-chip'), timerEl = $('timer'), ring = $('ring')
const capSanta = $('cap-santa'), capYou = $('cap-you'), voiceNote = $('voice-note')
const micBtn = $<HTMLButtonElement>('mic'), micLabel = $('mic-label')
const typeForm = $<HTMLFormElement>('type-form'), typeInput = $<HTMLInputElement>('type-input')
const nameInput = $<HTMLInputElement>('first-name'), langSelect = $<HTMLSelectElement>('lang'), nameHint = $('name-hint')
$<HTMLAnchorElement>('go-now').href = NEXT_URL

/* ---------- the scene: the ink cottage (versions 1, 2) or the forest film (versions 3, 4) ---------- */
type Stage = { enter(): Promise<void>; leave(): Promise<void>; setPointer(x: number, y: number): void; setActive(on: boolean): void }
let stage: Stage | null = null
let sceneProgress = 0
let stageFrozen = false
const FILM = INTRO === 'film'
let lenis: Lenis | null = null
let filmScroll: (() => void) | null = null

async function setupFilm() {
  body.classList.add('is-film')
  const story = $('film-story')
  // version 3: an all-keyframe video scrubbed by GSAP ScrollTrigger; versions 4: canvas frames
  const film = V3
    ? (await import('./scenes/film-video')).createFilmVideo($<HTMLVideoElement>('film-video'), {
        reducedMotion: still,
        trigger: story,
        endTrigger: intro,
        onProgress: (p) => (sceneProgress = Math.max(sceneProgress, p)),
      })
    : (await import('./scenes/film')).createFilm($<HTMLCanvasElement>('film'), {
        reducedMotion: still,
        base: '/film',
        onProgress: (p) => (sceneProgress = Math.max(sceneProgress, p)),
      })
  // the film runs from the top of the story to the moment the call form fills the screen
  const onScroll = () => {
    const start = story.offsetTop
    const end = intro.offsetTop + intro.offsetHeight - innerHeight
    if (!V3) film.setTarget((scrollY - start) / Math.max(1, end - start))
    body.classList.toggle('film-done', scrollY > end - innerHeight * 0.35)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
  onScroll()
  filmScroll = onScroll
  // reveal each line of the story as it arrives
  const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('seen')), { threshold: 0.35 })
  document.querySelectorAll('.beat, .intro').forEach((el) => io.observe(el))
  // version 3: the teammate's waving Santa on the intro card, loaded once the film is in
  // (or after 6 s) so its clips don't compete with the film for bandwidth
  if (V3) {
    const filmLoaded = 'loaded' in film ? film.loaded : Promise.resolve()
    void Promise.race([filmLoaded, new Promise((r) => setTimeout(r, 6000))])
      .then(() => import('./scenes/santa'))
      .then(({ mountSantaWave }) => mountSantaWave($('lum-portrait'), { reducedMotion: still }))
  }
  stage = {
    enter: () => film.playTo(1, 900),
    // step back out of the door and through the forest while the sleigh leaves
    leave: () => film.playTo(0, 2800),
    setPointer() {},
    setActive: (on) => film.setActive(on),
  }
}

const stageReady: Promise<void> = FILM
  ? setupFilm().catch((err) => {
      console.warn('Film unavailable.', err)
      sceneProgress = 1
    })
  : import('./scenes/house')
      .then(({ createHouseScene }) => {
        stage = createHouseScene($<HTMLCanvasElement>('house'), {
          palette: GL,
          tier,
          reducedMotion: still,
          onProgress: (p) => (sceneProgress = Math.max(sceneProgress, p)),
        })
      })
      .catch((err) => {
        console.warn('Cottage scene unavailable, using the painted fallback.', err)
        body.classList.add('no-webgl')
      })
      .finally(() => (sceneProgress = 1))

window.addEventListener(
  'pointermove',
  (e) => stage?.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1),
  { passive: true },
)

/* ---------- loader (versions 1, 2, 4; version 3 opens straight into the film) ---------- */
if (!V3) {
  const started = performance.now()
  let shown = 0
  let fontsDone = false
  document.fonts.ready.then(() => (fontsDone = true))
  let last = started
  const step = () => {
    const now = performance.now()
    const dt = Math.min(0.5, (now - last) / 1000)
    last = now
    const minTime = Math.min(1, (now - started) / 1400)
    const real = (sceneProgress * 0.85 + (fontsDone ? 0.15 : 0)) * 100
    const target = Math.min(real, minTime * 100)
    shown += (target - shown) * (1 - Math.exp(-dt * 7)) // time-based, so a throttled tab still finishes
    if (target >= 99.5 && shown > 98.5) shown = 100
    pctEl.textContent = String(Math.round(shown))
    if (shown < 100) requestAnimationFrame(step)
    else {
      loader.classList.add('is-ready')
      loaderActions.hidden = false
      gsap.from(loaderActions.children, { y: 14, autoAlpha: 0, stagger: 0.08, duration: 0.6, ease: 'power3.out' })
      $<HTMLButtonElement>('enter-sound').focus({ preventScroll: true })
    }
  }
  requestAnimationFrame(step)
}

async function enterSite(withSound: boolean) {
  // the music script may load after this one (bundled module scripts run first), so wait for it
  const setMusic = () => window.Jingle?.setEnabled(withSound)
  if (window.Jingle) setMusic()
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setMusic, { once: true })
  else window.addEventListener('load', setMusic, { once: true })
  body.dataset.phase = 'intro'
  const tl = gsap.timeline()
  tl.to(loader, { autoAlpha: 0, duration: still ? 0.2 : 0.9, ease: 'power2.inOut', onComplete: () => loader.remove() })
  if (FILM) {
    window.scrollTo(0, 0)
    document.documentElement.classList.remove('locked')
    if (!still) {
      if (V3) {
        // ESAM recipe: Lenis on GSAP's ticker, ScrollTrigger updated from Lenis, one shared frame loop
        const { ScrollTrigger } = await import('gsap/ScrollTrigger')
        lenis = new Lenis({ lerp: 0.08, wheelMultiplier: 0.9 })
        lenis.on('scroll', () => {
          ScrollTrigger.update()
          filmScroll?.()
        })
        gsap.ticker.add((time) => lenis?.raf(time * 1000))
        gsap.ticker.lagSmoothing(0)
      } else {
        lenis = new Lenis({ lerp: 0.075, wheelMultiplier: 0.8 })
        const raf = (time: number) => {
          lenis?.raf(time)
          requestAnimationFrame(raf)
        }
        requestAnimationFrame(raf)
      }
      tl.from('.topbar', { y: -16, autoAlpha: 0, duration: 0.7, ease: 'power3.out' }, '-=0.35')
    }
    return
  }
  if (!still) {
    tl.from('.topbar', { y: -16, autoAlpha: 0, duration: 0.7, ease: 'power3.out' }, '-=0.35')
    tl.from('.intro .status', { y: 12, autoAlpha: 0, duration: 0.6, ease: 'power3.out' }, '<0.05')
    tl.from('.intro-title .line > *', { yPercent: 110, duration: 1, stagger: 0.12, ease: 'expo.out' }, '<0.05')
    tl.from('.intro .lede, .call-form, .intro .fine', { y: 18, autoAlpha: 0, duration: 0.7, stagger: 0.08, ease: 'power3.out' }, '<0.35')
  }
  tl.add(() => nameInput.focus({ preventScroll: true }))
}
$('enter-sound').addEventListener('click', () => enterSite(true))
$('enter-quiet').addEventListener('click', () => enterSite(false))
if (V3) {
  loader.remove()
  // music is on by default; browsers start sound at the visitor's first tap, click or key press
  enterSite(true)
}

/* ---------- Santa's orb ---------- */
let orb: Orb | null = null
const orbHost = $('orb')
function setState(s: OrbMode) {
  orb?.setMode(s)
  call.dataset.live = s
  chip.textContent = t.states[s] || s
}

/* ---------- speech out ---------- */
let name = 'friend'
let lang: Lang = 'en'
let t = TEXT.en
let history: { role: 'user' | 'assistant'; content: string }[] = []
let endAt = 0
let tick = 0
let ended = false
let pending: AbortController | null = null
let lastInputWasVoice = false
let speakToken = 0

const synth = 'speechSynthesis' in window ? window.speechSynthesis : null
let voices: SpeechSynthesisVoice[] = []
const loadVoices = () => (voices = synth ? synth.getVoices() : [])
if (synth) {
  loadVoices()
  synth.addEventListener?.('voiceschanged', loadVoices)
}
function pickVoice() {
  if (!voices.length) loadVoices()
  if (lang === 'bn') return voices.find((v) => /^bn/i.test(v.lang)) || null
  const en = voices.filter((v) => /^en/i.test(v.lang))
  const prefs = [/Google UK English Male/i, /Daniel/i, /George/i, /Ryan|Guy|Christopher|Davis|Andrew|Brian/i, /David|Mark|James|Alex/i, /male/i]
  for (const p of prefs) {
    const v = en.find((x) => p.test(x.name) && !/female/i.test(x.name))
    if (v) return v
  }
  return en[0] || null
}

function showNote(msg: string) {
  if (!msg) return
  voiceNote.textContent = msg
  voiceNote.hidden = false
}

function speak(text: string): Promise<boolean> {
  const token = ++speakToken
  return new Promise((resolve) => {
    const words = text.split(/\s+/).length
    const guess = Math.max(2500, words * 420)
    let done = false
    let pulses = 0
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(guard)
      clearInterval(pulses)
      resolve(token === speakToken)
    }
    const guard = window.setTimeout(finish, guess + 6000)
    const voice = synth && pickVoice()
    if (!voice) {
      // No voice for this language: show the words, let the orb speak at a natural pace.
      if (lang === 'bn' && t.noVoiceOut) showNote(t.noVoiceOut)
      pulses = window.setInterval(() => orb?.pulse(0.5), 260)
      window.setTimeout(finish, guess)
      return
    }
    synth!.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = voice.lang
    u.pitch = lang === 'en' ? 0.8 : 0.95
    u.rate = lang === 'en' ? 0.95 : 0.9
    let sawBoundary = false
    u.onstart = () => {
      // Some voices never send word boundaries: keep the orb talking anyway.
      pulses = window.setInterval(() => !sawBoundary && token === speakToken && orb?.pulse(0.45), 240)
    }
    u.onboundary = (e) => {
      if (token !== speakToken || e.name === 'sentence') return
      sawBoundary = true
      orb?.pulse(0.6)
    }
    u.onend = finish
    u.onerror = finish
    synth!.speak(u)
  })
}

async function santaSays(text: string) {
  capSanta.textContent = text
  capSanta.classList.toggle('bn', lang === 'bn')
  if (!still) gsap.fromTo(capSanta, { y: 8, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.5, ease: 'power3.out' })
  setState('speaking')
  const stillCurrent = await speak(text)
  if (ended || !stillCurrent) return
  setState('idle')
  if (lastInputWasVoice && recognition && secondsLeft() > 4) startListening()
}

/* ---------- speech in ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition
let recognition: SpeechRecognitionLike | null = null
let listening = false
let heard = ''
if (SR) {
  recognition = new SR()
  recognition.interimResults = true
  recognition.continuous = false
  recognition.maxAlternatives = 1
  recognition.onresult = (e) => {
    let interim = ''
    let final = ''
    for (const r of Array.from(e.results)) r.isFinal ? (final += r[0].transcript) : (interim += r[0].transcript)
    heard = (final || interim).trim()
    capYou.textContent = heard
    capYou.classList.toggle('interim', !final)
    orb?.setInput(0.35)
  }
  recognition.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      showNote(t.micBlocked)
      lastInputWasVoice = false
    }
  }
  recognition.onend = () => {
    const text = heard
    heard = ''
    setListening(false)
    orb?.setInput(0)
    if (ended) return
    if (text) send(text, true)
    else if (call.dataset.live === 'listening') setState('idle')
  }
}
function setListening(on: boolean) {
  listening = on
  micBtn.setAttribute('aria-pressed', String(on))
  micLabel.textContent = on ? t.stop : t.tap
}
function startListening() {
  if (!recognition || listening || ended) return
  synth?.cancel()
  speakToken++
  heard = ''
  capYou.textContent = ''
  recognition.lang = V3 ? navigator.language || 'en-US' : lang === 'bn' ? 'bn-BD' : 'en-US'
  try {
    recognition.start()
    setListening(true)
    setState('listening')
  } catch {
    /* already started */
  }
}
function stopListening() {
  if (recognition && listening) recognition.stop()
}

/* ---------- conversation ---------- */
async function send(raw: string, viaVoice: boolean) {
  const text = raw.trim().slice(0, 200)
  if (!text || ended) return
  lastInputWasVoice = viaVoice
  capYou.textContent = text
  capYou.classList.remove('interim')
  history.push({ role: 'user', content: text })
  setState('thinking')
  synth?.cancel()
  speakToken++
  pending?.abort()
  const ctl = (pending = new AbortController())
  const timeout = setTimeout(() => ctl.abort(), API_TIMEOUT_MS)
  let reply = ''
  try {
    const payload = { action: 'santa', name, lang, messages: history }
    const res = ENDPOINT
      ? await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'text/plain;charset=utf-8' }, // simple request: no CORS preflight
          body: JSON.stringify(payload),
          signal: ctl.signal,
        })
      : await fetch('/api/santa', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: ctl.signal,
        })
    if (res.ok) reply = ((await res.json()) as { reply?: string }).reply || ''
  } catch {
    /* fall back below */
  }
  clearTimeout(timeout)
  if (ended || ctl !== pending) return
  pending = null
  if (!reply) reply = scriptedReply(text, lang)
  history.push({ role: 'assistant', content: reply })
  santaSays(reply)
}

/* ---------- timer ---------- */
const secondsLeft = () => Math.max(0, (endAt - Date.now()) / 1000)
function renderTimer() {
  const left = secondsLeft()
  const s = Math.ceil(left)
  timerEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  ring.style.strokeDashoffset = String(100 - (left / CALL_SECONDS) * 100)
  call.classList.toggle('low', left <= 10)
  if (left <= 0) endCall()
}

/* ---------- call lifecycle ---------- */
async function startCall(n: string, l: Lang) {
  name = n
  lang = l
  t = TEXT[l]
  document.documentElement.lang = l === 'bn' ? 'bn' : 'en'
  try {
    sessionStorage.setItem('santa_name', name)
    sessionStorage.setItem('santa_lang', lang)
  } catch {
    /* private mode */
  }
  // Unlock speech on this user gesture (mobile browsers need it).
  if (synth) {
    const u = new SpeechSynthesisUtterance('')
    u.volume = 0
    synth.speak(u)
  }
  window.Jingle?.stop()
  body.dataset.phase = 'entering'
  micLabel.textContent = t.tap
  typeInput.placeholder = l === 'bn' ? 'অথবা সান্তাকে লিখুন' : 'Or type to Santa'
  if (l === 'bn') $('end').textContent = 'কল শেষ করুন'
  if (!recognition) {
    micBtn.disabled = true
    showNote(t.noVoiceIn)
  }

  // Walk up to the door and step inside while the line connects.
  gsap.to(intro, { autoAlpha: 0, y: still ? 0 : -20, duration: 0.6, ease: 'power2.in', onComplete: () => (intro.hidden = true) })
  lenis?.stop()
  document.documentElement.classList.add('locked')
  await stageReady
  await Promise.all([stage?.enter() ?? Promise.resolve(), new Promise((r) => setTimeout(r, 650))])

  call.hidden = false
  body.dataset.phase = 'call'
  // one live 3D scene at a time: the room holds its last frame while Santa's orb talks
  if (!FILM) {
    stageFrozen = true
    stage?.setActive(false)
  }
  if (V3) {
    const { createSantaVideo } = await import('./scenes/santa')
    const santa = createSantaVideo(orbHost, { reducedMotion: still })
    orb = {
      setMode: (m) => santa.setTalking(m === 'speaking'),
      pulse() {},
      setInput() {},
      setActive: (on) => santa.setActive(on),
      dispose: () => santa.dispose(),
    }
  } else orb = createOrb(orbHost, { palette: GL, tier, reducedMotion: still })
  setState('connecting')
  if (!still) {
    gsap.from('.orb-stage', { scale: 0.6, autoAlpha: 0, duration: 1.2, ease: 'expo.out' })
    gsap.from('.call-head, .controls', { y: 16, autoAlpha: 0, duration: 0.7, stagger: 0.1, delay: 0.25, ease: 'power3.out' })
  }
  endAt = Date.now() + CALL_SECONDS * 1000
  tick = window.setInterval(renderTimer, 250)
  renderTimer()
  const greet = t.greet(name)
  history = [{ role: 'assistant', content: greet }]
  lastInputWasVoice = !!recognition // invite a spoken answer after the greeting
  setTimeout(() => santaSays(greet), 700)
}

async function endCall() {
  if (ended) return
  ended = true
  clearInterval(tick)
  pending?.abort()
  stopListening()
  synth?.cancel()
  micBtn.disabled = true
  typeInput.disabled = true
  const bye = t.bye(name)
  capSanta.textContent = bye
  capYou.textContent = ''
  setState('speaking')
  const speech = speak(bye)
  await Promise.race([speech, new Promise((r) => setTimeout(r, 11000))])

  // Step back out into the snow while the sleigh takes off.
  body.dataset.phase = 'leaving'
  await new Promise<void>((r) => gsap.to(call, { autoAlpha: 0, duration: 0.6, ease: 'power2.in', onComplete: r }))
  orb?.dispose()
  orb = null
  stageFrozen = false
  stage?.setActive(true)
  const leaving = stage?.leave() ?? Promise.resolve()
  farewell.hidden = false
  if (!still) gsap.from(farewell.children, { y: 18, autoAlpha: 0, stagger: 0.1, duration: 0.8, ease: 'power3.out', delay: 0.4 })
  const bar = $('farewell-bar')
  const ms = 3000
  bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: ms, fill: 'forwards', easing: 'linear' })
  await Promise.all([leaving, new Promise((r) => setTimeout(r, ms))])
  location.assign(NEXT_URL)
}

/* ---------- events ---------- */
// version 3 is multilingual with no dropdown: the browser's language picks the greeting and voice,
// and Santa's AI replies in whatever language the caller speaks or types
function chosenLang(): Lang {
  if (V3) return /^bn/i.test(navigator.language || '') ? 'bn' : 'en'
  return langSelect.value === 'bn' ? 'bn' : 'en'
}
if (V3) {
  // version 3 copy: calls open on Christmas Eve and last two free minutes
  const set = (sel: string, text: string) => document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
    const dot = el.querySelector('.live-dot')
    el.textContent = text
    if (dot) el.prepend(dot)
  })
  set('.intro .status', 'Santa is taking calls from Christmas Eve')
  set('.beat-3 .beat-k', 'Santa is taking calls from Christmas Eve')
  set('.intro .lede', "Knock on Santa's door for two free minutes. Talk out loud or type, in your own language, then meet the 45 luminaries who stay on the line all year.")
  set('.intro .fine:not(.fine-safe)', 'Free, two minutes, best in Chrome or Edge with your microphone on.')
  timerEl.textContent = '2:00'
}
$('call-form').addEventListener('submit', (e) => {
  e.preventDefault()
  const raw = nameInput.value.replace(/[^\p{L}\p{M} '-]/gu, '').trim().slice(0, 30)
  if (!raw) {
    nameHint.textContent = chosenLang() === 'bn' ? 'আপনার নাম লিখুন, সান্তা আপনাকে নাম ধরে ডাকবেন।' : 'Tell Santa your first name so he can greet you.'
    nameInput.focus()
    if (!still) gsap.fromTo('.call-form', { x: -6 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, 0.3)' })
    return
  }
  nameHint.textContent = ''
  const first = raw.split(/\s+/)[0]
  startCall(first.charAt(0).toUpperCase() + first.slice(1), chosenLang())
})
micBtn.addEventListener('click', () => (listening ? stopListening() : startListening()))
typeForm.addEventListener('submit', (e) => {
  e.preventDefault()
  const v = typeInput.value
  typeInput.value = ''
  heard = ''
  stopListening()
  send(v, false)
})
$('end').addEventListener('click', endCall)

document.addEventListener('visibilitychange', () => !stageFrozen && stage?.setActive(!document.hidden))
body.dataset.theme = THEME
