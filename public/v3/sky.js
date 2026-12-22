// Snow falling over the page: soft dots and real six-point snowflakes, with a few warm glows.
// (Teammate's sky.js, tuned for version 3: pixel-ratio and flake caps, debounced resize, idle while the tab is hidden.)
(() => {
  const canvas = document.getElementById("sky");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const GLOWS = ["255,215,106", "255,240,220", "255,215,106", "255,180,120"];
  let w, h, dpr, flakes = [], stars = [], glows = [];

  const rand = (a, b) => a + Math.random() * (b - a);
  const newFlake = (anywhere) => ({
    x: rand(0, w), y: anywhere ? rand(0, h) : -6,
    r: Math.random() < 0.18 ? rand(4, 9) : rand(1, 3.2), vy: rand(0.35, 1.1), drift: rand(0, Math.PI * 2), a: rand(0.55, 0.95), rot: rand(0, Math.PI), spin: rand(-0.01, 0.01),
  });

  function resize() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const area = w * h;
    // cap the backing store at ~1.6M pixels so big screens stay cheap
    dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1.6e6 / Math.max(1, area))));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    flakes = Array.from({ length: Math.min(260, Math.round(area / 5200)) }, () => newFlake(true));
    stars = Array.from({ length: 0 }, () => ({ x: rand(0, w), y: rand(0, h * 0.7), r: rand(0.4, 1.4), p: rand(0, 6.28), s: rand(0.6, 1.8) }));
    glows = Array.from({ length: w < 600 ? 5 : 10 }, (_, i) => ({ x: rand(0, w), y: rand(h * 0.1, h * 0.8), r: rand(20, 60), c: GLOWS[i % GLOWS.length], a: rand(0.05, 0.12) }));
  }

  function draw(t) {
    if (document.hidden) { if (!reduce) requestAnimationFrame(draw); return; }
    ctx.clearRect(0, 0, w, h);
    for (const g of glows) {
      const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
      grad.addColorStop(0, `rgba(${g.c},${g.a})`);
      grad.addColorStop(1, `rgba(${g.c},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
    }
    ctx.fillStyle = "#fff8e6";
    for (const s of stars) {
      ctx.globalAlpha = reduce ? 0.7 : 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t / 1000 * s.s + s.p));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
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
    if (!reduce) requestAnimationFrame(draw);
  }

  resize();
  let rt, lastW = w;
  // phones fire resize when the address bar slides; only re-seed when the width really changes
  window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (Math.abs(canvas.clientWidth - lastW) > 40 || Math.abs(canvas.clientHeight - h) > 200) { resize(); lastW = w; } }, 150); });
  requestAnimationFrame(draw);
})();
