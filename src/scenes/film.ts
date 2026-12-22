/*
 * The film intro (versions 3 and 4): a 10-second camera move from snowy pine branches,
 * through the moonlit forest, up to the cabin and through its door, cut into WebP frames
 * and played on a canvas. Scroll scrubs it; enter/leave play it by time.
 *
 * `smooth` (version 3) plays it like video rather than a flip-book:
 *  - frames are decoded once into GPU-ready ImageBitmaps,
 *  - the canvas cross-fades the two frames either side of the scroll position,
 *  - scroll position comes straight from Lenis (no second easing on top), and
 *  - the canvas is capped near the frames' own resolution.
 */

export type Film = {
  /** resolves when every frame is decoded */
  ready: Promise<void>
  /** 0..1 position in the film */
  setTarget(p: number): void
  /** play to a position over a duration (ms), ignoring scroll; resolves when done */
  playTo(p: number, ms: number): Promise<void>
  setActive(on: boolean): void
  dispose(): void
}

const COUNT = 121
type Frame = HTMLImageElement | ImageBitmap

export function createFilm(
  canvas: HTMLCanvasElement,
  opts: { reducedMotion: boolean; base?: string; smooth?: boolean; onProgress?: (p: number) => void },
): Film {
  const smooth = !!opts.smooth
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.imageSmoothingQuality = 'high'
  const small = Math.min(window.innerWidth, window.innerHeight) < 600 || window.innerWidth < 760
  const dir = `${opts.base ?? '/film'}/${small ? 'm' : 'd'}`
  const frames: (Frame | null)[] = new Array(COUNT).fill(null)
  let loaded = 0

  const ready = new Promise<void>((resolve) => {
    // load in a spread order so a partial set still covers the whole film
    const order: number[] = []
    for (let step = 16; step >= 1; step = Math.floor(step / 2)) for (let i = 0; i < COUNT; i += step) if (!order.includes(i)) order.push(i)
    for (let i = 0; i < COUNT; i++) if (!order.includes(i)) order.push(i)
    let next = 0
    const worker = () => {
      if (next >= order.length) return
      const i = order[next++]
      const img = new Image()
      img.decoding = 'async'
      img.src = `${dir}/f_${String(i + 1).padStart(3, '0')}.webp`
      const done = (f: Frame | null) => {
        frames[i] = f
        loaded++
        opts.onProgress?.(loaded / COUNT)
        if (loaded === COUNT) resolve()
        else worker()
      }
      img
        .decode()
        .then(() => (smooth && 'createImageBitmap' in window ? createImageBitmap(img).catch(() => img) : img))
        .then(done, () => done(null))
    }
    for (let k = 0; k < 6; k++) worker()
  })

  let w = 0
  let h = 0
  const fit = () => {
    w = window.innerWidth
    h = window.innerHeight
    // never draw more pixels than the frames hold (1600 / 1280 wide); the browser scales the rest
    const frameW = small ? 1280 : 1600
    const dpr = smooth ? Math.min(window.devicePixelRatio || 1, 1.5, Math.max(0.6, (frameW * 1.15) / w)) : Math.min(window.devicePixelRatio || 1, 1.5)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.imageSmoothingQuality = 'high'
    drawnAt = -1
  }
  window.addEventListener('resize', fit)

  // nearest decoded frame to i (frames may still be loading)
  const nearest = (i: number) => {
    for (let d = 0; d < COUNT; d++) {
      if (frames[i - d]) return frames[i - d]
      if (frames[i + d]) return frames[i + d]
    }
    return null
  }
  const draw = (f: Frame, alpha: number) => {
    const fw = f.width
    const fh = f.height
    const s = Math.max(w / fw, h / fh) // cover-fit, centred
    const dw = fw * s
    const dh = fh * s
    ctx.globalAlpha = alpha
    ctx.drawImage(f, (w - dw) / 2, (h - dh) / 2, dw, dh)
  }

  let target = 0
  let current = 0
  let drawnAt = -1
  let active = true
  let tween: { from: number; to: number; start: number; ms: number; done: () => void } | null = null
  let raf = 0
  fit()

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    if (!active || document.hidden) return
    if (tween) {
      const k = Math.min(1, (now - tween.start) / tween.ms)
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
      current = tween.from + (tween.to - tween.from) * e
      if (k >= 1) {
        const done = tween.done
        tween = null
        target = current
        done()
      }
    } else if (smooth || opts.reducedMotion) {
      current = target // Lenis already smooths the scroll
    } else {
      current += (target - current) * 0.12
    }
    const pos = Math.max(0, Math.min(1, current)) * (COUNT - 1)
    if (smooth) {
      if (Math.abs(pos - drawnAt) < 0.004) return
      const i = Math.floor(pos)
      const frac = pos - i
      const a = nearest(i)
      if (!a) return
      drawnAt = pos
      draw(a, 1)
      // blend toward the next frame, so motion is continuous between the 121 stills
      const b = frac > 0.02 && i + 1 < COUNT ? frames[i + 1] : null
      if (b) draw(b, frac)
      ctx.globalAlpha = 1
      return
    }
    const idx = Math.round(pos)
    if (idx === drawnAt) return
    const img = nearest(idx)
    if (!img) return
    drawnAt = idx
    draw(img, 1)
  }
  raf = requestAnimationFrame(loop)
  // ?filmdebug exposes the drawn position for the smoothness test
  if (location.search.includes('filmdebug')) (window as unknown as { __film: () => number }).__film = () => drawnAt

  return {
    ready,
    setTarget(p) {
      if (!tween) target = Math.max(0, Math.min(1, p))
    },
    playTo(p, ms) {
      return new Promise((done) => {
        if (opts.reducedMotion) {
          current = target = p
          drawnAt = -1
          return done()
        }
        tween = { from: current, to: p, start: performance.now(), ms, done }
      })
    },
    setActive(on) {
      active = on
      drawnAt = -1
    },
    dispose() {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', fit)
      frames.forEach((f) => f && 'close' in f && f.close())
    },
  }
}
