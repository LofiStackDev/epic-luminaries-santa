/*
 * The film intro (versions 3 and 4): a 10-second camera move from snowy pine branches,
 * through the moonlit forest, up to the cabin and through its door, cut into WebP frames
 * and played on a canvas. Scroll scrubs it; enter/leave play it by time.
 */

export type Film = {
  /** resolves when every frame is decoded; reports 0..1 */
  ready: Promise<void>
  /** 0..1 position in the film; eased toward on every frame */
  setTarget(p: number): void
  /** play to a position over a duration (ms), ignoring scroll; resolves when done */
  playTo(p: number, ms: number): Promise<void>
  setActive(on: boolean): void
  dispose(): void
}

const COUNT = 121

export function createFilm(canvas: HTMLCanvasElement, opts: { reducedMotion: boolean; onProgress?: (p: number) => void }): Film {
  const ctx = canvas.getContext('2d', { alpha: false })!
  const small = Math.min(window.innerWidth, window.innerHeight) < 600 || window.innerWidth < 760
  const dir = small ? 'm' : 'd'
  const frames: (HTMLImageElement | null)[] = new Array(COUNT).fill(null)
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
      img.src = `/film/${dir}/f_${String(i + 1).padStart(3, '0')}.webp`
      const done = () => {
        frames[i] = img.naturalWidth ? img : null
        loaded++
        opts.onProgress?.(loaded / COUNT)
        if (loaded === COUNT) resolve()
        else worker()
      }
      img.decode().then(done, done)
    }
    for (let k = 0; k < 6; k++) worker()
  })

  let w = 0
  let h = 0
  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    w = window.innerWidth
    h = window.innerHeight
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawn = -1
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

  let target = 0
  let current = 0
  let drawn = -1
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
    } else {
      current += (target - current) * (opts.reducedMotion ? 1 : 0.12)
    }
    const idx = Math.round(Math.max(0, Math.min(1, current)) * (COUNT - 1))
    if (idx === drawn) return
    const img = nearest(idx)
    if (!img) return
    drawn = idx
    // cover-fit, centred
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight)
    const dw = img.naturalWidth * s
    const dh = img.naturalHeight * s
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
  }
  raf = requestAnimationFrame(loop)

  return {
    ready,
    setTarget(p) {
      if (!tween) target = Math.max(0, Math.min(1, p))
    },
    playTo(p, ms) {
      return new Promise((done) => {
        if (opts.reducedMotion) {
          current = target = p
          drawn = -1
          return done()
        }
        tween = { from: current, to: p, start: performance.now(), ms, done }
      })
    },
    setActive(on) {
      active = on
      drawn = -1
    },
    dispose() {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', fit)
    },
  }
}
