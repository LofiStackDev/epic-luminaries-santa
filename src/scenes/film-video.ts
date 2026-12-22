import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import type { Film } from './film'

/*
 * Version 3's film: the forest → cabin → fireplace move as an all-keyframe video
 * (every frame is a keyframe, interpolated to 358 frames), scrubbed by scroll.
 * GSAP ScrollTrigger maps scroll to a playhead with `scrub: 1` smoothing; Lenis runs on
 * GSAP's ticker, so scroll, scrub and video share one frame loop. Seeks are queued so the
 * decoder is never asked for a new frame before it has shown the last one.
 */

gsap.registerPlugin(ScrollTrigger)

export function createFilmVideo(
  video: HTMLVideoElement,
  opts: { reducedMotion: boolean; trigger: HTMLElement; endTrigger: HTMLElement; onProgress?: (p: number) => void },
): Film {
  const small = Math.min(window.innerWidth, window.innerHeight) < 600 || window.innerWidth < 760
  const src = small ? '/film3v/cabin-1280.mp4' : '/film3v/cabin-1600.mp4'
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.poster = small ? '/film3/m/f_001.webp' : '/film3/d/f_001.webp'
  video.src = src

  const head = { t: 0 } // 0..1, what scroll (or a tween) wants
  let duration = 0
  let seeking = false
  let wanted = -1

  const seek = () => {
    if (!duration || seeking) return
    const t = Math.min(duration - 0.02, Math.max(0, head.t * duration))
    if (Math.abs(t - video.currentTime) < 1 / 90) return
    seeking = true
    wanted = t
    video.currentTime = t
  }
  video.addEventListener('seeked', () => {
    seeking = false
    // the playhead moved on while we were decoding: catch up with the latest position
    if (Math.abs(head.t * duration - wanted) > 1 / 90) seek()
  })

  const ready = new Promise<void>((resolve) => {
    const done = () => {
      duration = video.duration || 0
      opts.onProgress?.(1)
      seek()
      resolve()
    }
    if (video.readyState >= 1) done()
    else video.addEventListener('loadedmetadata', done, { once: true })
    video.addEventListener('error', () => resolve(), { once: true })
  })

  // Pull the whole file into memory once it has started, so every seek is local and instant.
  fetch(src)
    .then((r) => (r.ok ? r.blob() : Promise.reject()))
    .then((blob) => {
      const at = video.currentTime
      video.src = URL.createObjectURL(blob)
      video.addEventListener(
        'loadedmetadata',
        () => {
          duration = video.duration
          video.currentTime = at
        },
        { once: true },
      )
    })
    .catch(() => {
      /* streaming source keeps working */
    })

  const st = ScrollTrigger.create({
    trigger: opts.trigger,
    start: 'top top',
    endTrigger: opts.endTrigger,
    end: 'bottom bottom',
    scrub: opts.reducedMotion ? true : 1,
    onUpdate: (self) => {
      if (tween) return
      head.t = self.progress
      seek()
    },
  })

  let tween: gsap.core.Tween | null = null
  return {
    ready,
    setTarget(p) {
      if (tween) return
      head.t = Math.max(0, Math.min(1, p))
      seek()
    },
    playTo(p, ms) {
      return new Promise((resolve) => {
        tween?.kill()
        if (opts.reducedMotion) {
          head.t = p
          seek()
          return resolve()
        }
        tween = gsap.to(head, {
          t: p,
          duration: ms / 1000,
          ease: 'power2.inOut',
          onUpdate: seek,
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
    },
  }
}
