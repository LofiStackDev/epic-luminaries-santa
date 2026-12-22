/** A quiet 2D snowfall for the page background. Cheap: one canvas, a few hundred flakes, paused when hidden. */
export function startSnow(canvas: HTMLCanvasElement, opts: { color: string; reducedMotion: boolean }) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const dpr = 1 // soft dots don't need retina pixels
  let w = 0
  let h = 0
  type Flake = { x: number; y: number; r: number; vy: number; sway: number; phase: number; a: number }
  let flakes: Flake[] = []

  const make = (randomY: boolean): Flake => {
    const depth = Math.random()
    return {
      x: Math.random() * w,
      y: randomY ? Math.random() * h : -10,
      r: 0.6 + depth * 2.2,
      vy: 12 + depth * 38,
      sway: 6 + depth * 18,
      phase: Math.random() * Math.PI * 2,
      a: 0.25 + depth * 0.6,
    }
  }
  const resize = () => {
    w = window.innerWidth
    h = window.innerHeight
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const count = Math.round(Math.min(140, (w * h) / 11000))
    flakes = Array.from({ length: count }, () => make(true))
  }
  resize()
  window.addEventListener('resize', resize)

  let last = performance.now()
  let raf = 0
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw)
    if (document.hidden) return
    if (now - last < 31) return // 30 fps is plenty for falling snow
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = opts.color
    for (const f of flakes) {
      if (!opts.reducedMotion) {
        f.y += f.vy * dt
        f.phase += dt * 0.9
        if (f.y > h + 10) Object.assign(f, make(false))
      }
      const x = f.x + Math.sin(f.phase) * f.sway
      ctx.globalAlpha = f.a
      ctx.beginPath()
      ctx.arc(x, f.y, f.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
  raf = requestAnimationFrame(draw)
  return () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('resize', resize)
  }
}
