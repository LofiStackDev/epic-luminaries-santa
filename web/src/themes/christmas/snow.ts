// Falling snow: soft dots and six-point snowflakes, with a few warm glows.
type Flake = { x: number; y: number; r: number; vy: number; drift: number; a: number; rot: number; spin: number };
type Glow = { x: number; y: number; r: number; c: string; a: number };

const GLOWS = ["255,215,106", "255,240,220", "255,215,106", "255,180,120"];

/** Draws on the canvas until the returned function is called. */
export function startSnow(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w = 0, h = 0, raf = 0;
  let flakes: Flake[] = [];
  let glows: Glow[] = [];

  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  const newFlake = (anywhere: boolean): Flake => ({
    x: rand(0, w), y: anywhere ? rand(0, h) : -6,
    r: Math.random() < 0.18 ? rand(4, 9) : rand(1, 3.2), vy: rand(0.35, 1.1), drift: rand(0, Math.PI * 2), a: rand(0.55, 0.95), rot: rand(0, Math.PI), spin: rand(-0.01, 0.01),
  });

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const area = w * h;
    flakes = Array.from({ length: Math.round(area / 5200) }, () => newFlake(true));
    glows = Array.from({ length: w < 600 ? 5 : 10 }, (_, i) => ({ x: rand(0, w), y: rand(h * 0.1, h * 0.8), r: rand(20, 60), c: GLOWS[i % GLOWS.length], a: rand(0.05, 0.12) }));
  }

  const draw = (t: number) => {
    ctx.clearRect(0, 0, w, h);
    for (const g of glows) {
      const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
      grad.addColorStop(0, `rgba(${g.c},${g.a})`);
      grad.addColorStop(1, `rgba(${g.c},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
    }
    ctx.fillStyle = "#ffffff";
    for (const f of flakes) {
      if (!reduce) {
        f.y += f.vy;
        f.x += Math.sin(t / 2000 + f.drift) * 0.3;
        if (f.y > h + 6) Object.assign(f, newFlake(false));
      }
      ctx.globalAlpha = f.a;
      if (f.r > 3.5) {
        // a real six-point snowflake
        f.rot += reduce ? 0 : f.spin;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(1, f.r / 5);
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          ctx.rotate(Math.PI / 3);
          ctx.moveTo(0, 0); ctx.lineTo(0, -f.r);
          ctx.moveTo(0, -f.r * 0.55); ctx.lineTo(f.r * 0.28, -f.r * 0.8);
          ctx.moveTo(0, -f.r * 0.55); ctx.lineTo(-f.r * 0.28, -f.r * 0.8);
        }
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (!reduce) raf = requestAnimationFrame(draw);
  }

  const onResize = () => {
    resize();
    if (reduce) draw(0);
  };
  resize();
  window.addEventListener("resize", onResize);
  raf = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", onResize);
  };
}
