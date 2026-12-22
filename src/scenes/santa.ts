/*
 * Santa on video (version 3), ported from the teammate's demo (santa-video.js).
 * Two clips: Santa listening (idle) and Santa talking. Each clip plays from two copies that
 * dissolve into each other at the loop point, so it loops with no visible jump. Santa switches
 * to the talking clip while he speaks and goes back to listening when the reply is finished;
 * the talking clip carries on from where it stopped next time. If video can't play, the poster stays.
 */

export type SantaVideo = {
  setTalking(on: boolean): void
  setActive(on: boolean): void
  dispose(): void
}

const SRC = { idle: '/media/santa-idle.mp4', talk: '/media/santa-talk.mp4', wave: '/media/santa-wave.mp4' }
const POSTER = '/media/santa-poster.jpg'
const XFADE = 0.45 // seconds the two copies overlap at the loop point

function makeVideo(src: string) {
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  v.loop = false
  v.setAttribute('muted', '')
  v.setAttribute('playsinline', '')
  v.setAttribute('aria-hidden', 'true')
  v.poster = POSTER
  v.src = src
  v.className = 'santa-clip'
  v.style.transition = `opacity ${XFADE}s linear`
  return v
}
const play = (v: HTMLVideoElement) => v.play().catch(() => {})

function seamless(kind: keyof typeof SRC) {
  const box = document.createElement('div')
  box.className = `santa-clip-box clip-${kind}`
  const a = makeVideo(SRC[kind])
  const b = makeVideo(SRC[kind])
  b.style.opacity = '0'
  box.append(a, b)
  let front = a
  let back = b
  let running = false
  let swapping = false
  let raf = 0
  const step = () => {
    if (!running) return
    const d = front.duration
    if (d && !swapping && front.currentTime >= d - XFADE - 0.05) {
      swapping = true
      back.currentTime = 0
      play(back)
      back.style.opacity = '1'
      front.style.opacity = '0'
      const old = front
      front = back
      back = old
      setTimeout(() => {
        old.pause()
        swapping = false
      }, XFADE * 1000 + 60)
    }
    raf = requestAnimationFrame(step)
  }
  return {
    box,
    first: a,
    start(at?: number) {
      if (running) return
      running = true
      if (typeof at === 'number') front.currentTime = at
      play(front)
      raf = requestAnimationFrame(step)
    },
    stop() {
      running = false
      cancelAnimationFrame(raf)
      front.pause()
      back.pause()
    },
  }
}

export function createSantaVideo(host: HTMLElement, opts: { reducedMotion: boolean }): SantaVideo {
  const wrap = document.createElement('div')
  wrap.className = 'santa-video'
  const idle = seamless('idle')
  const talk = seamless('talk')
  wrap.append(idle.box, talk.box)
  host.appendChild(wrap)

  let talking = false
  let startedOnce = false
  let stopTimer = 0
  let active = true

  idle.first.addEventListener(
    'loadeddata',
    () => {
      host.classList.add('has-video')
      if (!opts.reducedMotion && active) idle.start()
    },
    { once: true },
  )
  idle.first.addEventListener('error', () => wrap.remove(), { once: true })

  return {
    setTalking(on) {
      if (on === talking) return
      talking = on
      wrap.classList.toggle('talking', on)
      clearTimeout(stopTimer)
      if (on) {
        if (!opts.reducedMotion) talk.start(startedOnce ? undefined : 0)
        startedOnce = true
      } else {
        // let the dissolve finish, then hold the talking clip where it is
        stopTimer = window.setTimeout(() => !talking && talk.stop(), 300)
      }
    },
    setActive(on) {
      active = on
      if (!on) {
        idle.stop()
        talk.stop()
      } else if (!opts.reducedMotion) {
        idle.start()
        if (talking) talk.start()
      }
    },
    dispose() {
      idle.stop()
      talk.stop()
      wrap.remove()
    },
  }
}

/** The home card: Santa waving hello, looping seamlessly (the teammate's santa-wave clip). */
export function mountSantaWave(host: HTMLElement, opts: { reducedMotion: boolean }) {
  const wrap = document.createElement('div')
  wrap.className = 'santa-video'
  const wave = seamless('wave')
  wrap.append(wave.box)
  host.appendChild(wrap)
  wave.first.addEventListener(
    'loadeddata',
    () => {
      host.classList.add('has-video')
      if (!opts.reducedMotion) wave.start()
    },
    { once: true },
  )
  wave.first.addEventListener('error', () => wrap.remove(), { once: true })
  return {
    setActive(on: boolean) {
      if (opts.reducedMotion) return
      on ? wave.start() : wave.stop()
    },
  }
}
