import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import type { Film } from './film'

/*
 * Version 3's film: the forest → cabin → fireplace move as a 720-frame, 36 fps video with a
 * keyframe every 12 frames, scrubbed by scroll.
 * GSAP ScrollTrigger maps scroll to a playhead with `scrub: 1` smoothing; Lenis runs on GSAP's
 * ticker, so scroll, scrub and video share one frame loop. Seeks are queued so the decoder is
 * never asked for a new frame before it has shown the last one.
 *
 * Loading: the fragmented MP4 is streamed into a MediaSource as it downloads, so the opening is
 * scrubbable after the first few hundred KB and every seek is local. If the reader scrolls past
 * what has arrived, the film waits at the last loaded frame and then eases forward to catch up,
 * instead of freezing and jumping. Browsers without MediaSource fetch the whole file as a blob.
 */

gsap.registerPlugin(ScrollTrigger)

const FPS = 36
const FRAMES = 720
const DURATION = FRAMES / FPS
const MAX_STEP = 8 / FPS // the most the film moves in one screen frame while catching up

type MS = typeof MediaSource
const MediaSourceImpl: MS | undefined =
  (window as unknown as { ManagedMediaSource?: MS }).ManagedMediaSource ?? window.MediaSource

export function createFilmVideo(
  video: HTMLVideoElement,
  opts: { reducedMotion: boolean; trigger: HTMLElement; endTrigger: HTMLElement; onProgress?: (p: number) => void },
): Film & { loaded: Promise<void> } {
  // portrait screens get their own cut (film-src/portrait.py): the film a little zoomed out, with a
  // soft blurred extension above and below, instead of a 16:9 frame cropped to a quarter of its width
  const portrait = window.innerWidth / window.innerHeight < 0.8
  const small = portrait || Math.min(window.innerWidth, window.innerHeight) < 600 || window.innerWidth < 760
  const base = portrait ? '/film3v/cabin-portrait' : small ? '/film3v/cabin-1280' : '/film3v/cabin-1600'
  const codec = small ? 'video/mp4; codecs="avc1.640020"' : 'video/mp4; codecs="avc1.640028"'
  video.muted = true
  video.playsInline = true
  video.disableRemotePlayback = true // required by Safari's ManagedMediaSource
  video.poster = portrait ? '/film3v/portrait-poster.webp' : small ? '/film3/m/f_001.webp' : '/film3/d/f_001.webp'

  const head = { t: 0 } // 0..1, what scroll (or a tween) wants
  let loadedTo = 0 // seconds of film available to seek into
  let shown = 0 // seconds, the position we last asked the decoder for
  let seeking = false
  let started = false

  let resolveReady: () => void = () => {}
  const ready = new Promise<void>((r) => (resolveReady = r))
  let resolveLoaded: () => void = () => {}
  const loaded = new Promise<void>((r) => (resolveLoaded = r))
  const markReady = () => {
    if (started) return
    started = true
    opts.onProgress?.(1)
    resolveReady()
  }

  // every screen frame: move toward the scroll position, never past what has loaded,
  // and never more than MAX_STEP at once, so catching up looks like motion, not a jump
  const tick = () => {
    if (!started || seeking) return
    const want = Math.min(head.t * DURATION, Math.max(0, loadedTo - 1 / FPS), DURATION - 0.02)
    const d = want - shown
    if (Math.abs(d) < 1 / (FPS * 2.5)) return
    shown += Math.max(-MAX_STEP, Math.min(MAX_STEP, d))
    seeking = true
    video.currentTime = shown
  }
  video.addEventListener('seeked', () => {
    seeking = false
  })
  gsap.ticker.add(tick)

  const streamIn = (ms: MediaSource) => {
    const sb = ms.addSourceBuffer(codec)
    const queue: Uint8Array<ArrayBuffer>[] = []
    let finished = false
    const pump = () => {
      if (sb.updating) return
      const next = queue.shift()
      if (next) sb.appendBuffer(next)
      else if (finished && ms.readyState === 'open') {
        ms.endOfStream()
        resolveLoaded()
      }
    }
    sb.addEventListener('updateend', () => {
      if (sb.buffered.length) loadedTo = sb.buffered.end(sb.buffered.length - 1)
      if (loadedTo > 0) markReady()
      pump()
    })
    fetch(`${base}-frag.mp4`, { priority: 'high' } as RequestInit)
      .then(async (r) => {
        if (!r.ok || !r.body) throw new Error('film')
        const reader = r.body.getReader()
        // hand the decoder ~256 KB at a time: few appends, but the opening is ready quickly
        let pending: Uint8Array[] = []
        let size = 0
        const flush = () => {
          if (!size) return
          const buf = new Uint8Array(size)
          let o = 0
          for (const c of pending) {
            buf.set(c, o)
            o += c.length
          }
          queue.push(buf)
          pending = []
          size = 0
          pump()
        }
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          pending.push(value)
          size += value.length
          if (size > 256 * 1024) flush()
        }
        flush()
        finished = true
        pump()
      })
      .catch(() => {
        // fall back to the plain file
        video.src = `${base}.mp4`
        loadedTo = DURATION
        resolveLoaded()
        video.addEventListener('loadedmetadata', markReady, { once: true })
      })
  }

  if (MediaSourceImpl && MediaSourceImpl.isTypeSupported(codec)) {
    const ms = new MediaSourceImpl()
    ms.addEventListener(
      'sourceopen',
      () => {
        ms.duration = DURATION
        streamIn(ms)
      },
      { once: true },
    )
    video.src = URL.createObjectURL(ms)
  } else {
    // no MediaSource: pull the whole file into memory, so every seek is local and instant
    fetch(`${base}.mp4`)
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => `${base}.mp4`)
      .then((url) => {
        video.src = url
        video.addEventListener(
          'loadedmetadata',
          () => {
            loadedTo = DURATION
            markReady()
            resolveLoaded()
          },
          { once: true },
        )
      })
  }
  video.addEventListener(
    'error',
    () => {
      resolveReady()
      resolveLoaded()
    },
    { once: true },
  )

  const st = ScrollTrigger.create({
    trigger: opts.trigger,
    start: 'top top',
    endTrigger: opts.endTrigger,
    end: 'bottom bottom',
    scrub: opts.reducedMotion ? true : 1,
    onUpdate: (self) => {
      if (tween) return
      head.t = self.progress
    },
  })

  let tween: gsap.core.Tween | null = null
  return {
    ready,
    loaded,
    setTarget(p) {
      if (tween) return
      head.t = Math.max(0, Math.min(1, p))
    },
    playTo(p, ms) {
      return new Promise((resolve) => {
        tween?.kill()
        if (opts.reducedMotion) {
          head.t = p
          return resolve()
        }
        tween = gsap.to(head, {
          t: p,
          duration: ms / 1000,
          ease: 'power2.inOut',
          onComplete: () => {
            tween = null
            resolve()
          },
        })
      })
    },
    setActive(on) {
      st[on ? 'enable' : 'disable'](false)
    },
    dispose() {
      st.kill()
      tween?.kill()
      gsap.ticker.remove(tick)
    },
  }
}
