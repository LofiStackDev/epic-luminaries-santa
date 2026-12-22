// The Christmas night around the page: string lights hanging from the garland, the moon with
// Santa's sleigh, and a snowy North Pole scene (workshop, lit tree, presents, snowman) at the bottom.
(() => {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const BULBS = ["#ff4d5e", "#ffd34d", "#4dff9a", "#5ab8ff", "#ff7ad9"];

  // ---------- string lights ----------
  const lights = document.querySelector("[data-lights]");
  function drawLights() {
    if (!lights) return;
    const w = lights.clientWidth || window.innerWidth;
    const swag = w < 600 ? 150 : 220;
    const n = Math.max(2, Math.round(w / swag));
    const seg = w / n;
    const sag = w < 600 ? 34 : 46;
    let wires = "", bulbs = "", k = 0;
    for (let i = 0; i < n; i++) {
      const x0 = i * seg, x1 = x0 + seg, cx = x0 + seg / 2;
      wires += `<path d="M${x0} 4 Q${cx} ${sag * 2 - 4} ${x1} 4"/>`;
      for (let t = 0.14; t < 0.9; t += 0.18) {
        const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1;
        const y = (1 - t) ** 2 * 4 + 2 * (1 - t) * t * (sag * 2 - 4) + t * t * 4;
        const c = BULBS[k++ % BULBS.length];
        const d = (k * 0.37) % 3;
        bulbs += `<g class="bulb" style="color:${c};animation-delay:-${d.toFixed(2)}s" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><rect x="-2.5" y="-2" width="5" height="5" rx="1" fill="#2c3550"/><ellipse cx="0" cy="8" rx="4.6" ry="7" fill="currentColor"/><ellipse cx="-1.4" cy="6" rx="1.2" ry="2.4" fill="#fff" opacity=".6"/></g>`;
      }
    }
    lights.innerHTML = `<svg width="${w}" height="${sag + 30}" viewBox="0 0 ${w} ${sag + 30}" aria-hidden="true"><g class="wire" fill="none" stroke="#1b2a1f" stroke-width="2">${wires}</g>${bulbs}</svg>`;
  }
  drawLights();
  let rt;
  window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(drawLights, 150); });

  // ---------- moon and sleigh ----------
  const moon = document.querySelector("[data-moon]");
  if (moon) moon.innerHTML = `
    <svg viewBox="0 0 220 220" aria-hidden="true">
      <defs><radialGradient id="moonglow"><stop offset=".45" stop-color="#fff6d8" stop-opacity=".55"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></radialGradient>
      <radialGradient id="moonface" cx="40%" cy="35%"><stop offset="0" stop-color="#fffdf2"/><stop offset="1" stop-color="#f1e2b6"/></radialGradient></defs>
      <circle cx="110" cy="110" r="108" fill="url(#moonglow)"/>
      <circle cx="110" cy="110" r="62" fill="url(#moonface)"/>
      <circle cx="88" cy="92" r="9" fill="#e6d29c" opacity=".55"/><circle cx="128" cy="128" r="13" fill="#e6d29c" opacity=".45"/><circle cx="132" cy="86" r="5" fill="#e6d29c" opacity=".5"/>
      <g fill="#0b1236" transform="translate(30 104) rotate(-12)">
        <!-- sleigh -->
        <path d="M2 22h34c4 0 6-3 6-7V9h-6v5H10c-3 0-4-2-4-4V6H2z"/>
        <path d="M0 26h40c3 0 5-2 6-4h3c-1 4-5 7-9 7H0z"/>
        <circle cx="20" cy="6" r="5"/><path d="M14 10h12l2 6H12z"/>
        <path d="M46 16 L62 14" stroke="#0b1236" stroke-width="1.5"/>
        <!-- reindeer -->
        <g transform="translate(62 4)"><ellipse cx="12" cy="10" rx="11" ry="5"/><path d="M20 7l6-6 2 1-5 7z"/><circle cx="27" cy="2" r="3"/><path d="M27 0l-2-6M27 0l3-5M25-4l-3-1M29-3l3-1" stroke="#0b1236" stroke-width="1.3" fill="none"/><path d="M4 13l-4 7M8 14l-1 8M16 14l3 7M20 12l6 6" stroke="#0b1236" stroke-width="2" fill="none"/></g>
        <g transform="translate(94 -2)"><ellipse cx="12" cy="10" rx="11" ry="5"/><path d="M20 7l6-6 2 1-5 7z"/><circle cx="27" cy="2" r="3"/><circle cx="30.5" cy="2.5" r="1.8" fill="#ff4d5e"/><path d="M27 0l-2-6M27 0l3-5M25-4l-3-1M29-3l3-1" stroke="#0b1236" stroke-width="1.3" fill="none"/><path d="M4 13l-4 7M8 14l-1 8M16 14l3 7M20 12l6 6" stroke="#0b1236" stroke-width="2" fill="none"/></g>
      </g>
    </svg>`;

  // ---------- hanging ornaments and the flying sleigh ----------
  const ORN = [["#ffd76a", "#e0a92e"], ["#1f8f55", "#136b3e"], ["#ffffff", "#e3d9d9"], ["#ffd76a", "#e0a92e"], ["#1f8f55", "#136b3e"], ["#ffffff", "#e3d9d9"]];
  const ornament = ([c, d], len, i) => `<div class="orn" style="--len:${len}px;animation-delay:-${i * 0.7}s"><i class="orn-string"></i><svg viewBox="0 0 60 70" aria-hidden="true"><rect x="23" y="0" width="14" height="10" rx="2" fill="#d9b25a"/><circle cx="30" cy="2" r="4" fill="none" stroke="#d9b25a" stroke-width="2"/><circle cx="30" cy="38" r="27" fill="${c}"/><path d="M5 34q25 10 50 0" fill="none" stroke="${d}" stroke-width="4"/><path d="M7 46q23 9 46 0" fill="none" stroke="#c8102e" stroke-width="3"/><ellipse cx="20" cy="27" rx="6" ry="9" fill="#fff" opacity=".45" transform="rotate(30 20 27)"/></svg></div>`;
  [["left", [0, 1, 2], [70, 130, 40]], ["right", [3, 4, 5], [50, 120, 80]]].forEach(([side, idx, lens]) => {
    const wrap = document.createElement("div");
    wrap.className = "baubles " + side;
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = idx.map((k, j) => ornament(ORN[k], lens[j], k)).join("");
    document.body.appendChild(wrap);
  });
  const sleigh = document.createElement("div");
  sleigh.className = "sleigh-fly";
  sleigh.setAttribute("aria-hidden", "true");
  sleigh.innerHTML = `<svg viewBox="0 0 260 70" fill="#fff4d6"><g transform="translate(56 22)"><path d="M2 22h34c4 0 6-3 6-7V9h-6v5H10c-3 0-4-2-4-4V6H2z"/><path d="M0 26h40c3 0 5-2 6-4h3c-1 4-5 7-9 7H0z"/><circle cx="20" cy="6" r="5" fill="#ff4d5e"/><path d="M14 10h12l2 6H12z" fill="#ff4d5e"/><path d="M46 16 L62 14" stroke="#fff4d6" stroke-width="1.5"/>${[62, 100, 138].map((x, i) => `<g transform="translate(${x} ${-4 - i * 4})"><ellipse cx="12" cy="10" rx="11" ry="5"/><path d="M20 7l6-6 2 1-5 7z"/><circle cx="27" cy="2" r="3"/>${i === 2 ? '<circle cx="30.5" cy="2.5" r="2" fill="#ff4d5e"/>' : ""}<path d="M27 0l-2-6M27 0l3-5M25-4l-3-1M29-3l3-1" stroke="#fff4d6" stroke-width="1.3" fill="none"/><path d="M4 13l-4 7M8 14l-1 8M16 14l3 7M20 12l6 6" stroke="#fff4d6" stroke-width="2" fill="none"/></g>`).join("")}</g><g fill="#ffd76a">${[-30, -48, -64, -80].map((x, i) => `<circle cx="${x + 40}" cy="${54 + (i % 2) * 4}" r="${2.2 - i * 0.4}" opacity="${0.9 - i * 0.2}"/>`).join("")}</g></svg>`;
  document.body.appendChild(sleigh);

  // ---------- the North Pole scene ----------
  const scene = document.querySelector("[data-scene]");
  if (!scene) return;

  const tree = (x, base, h, dark = "#0f4d36", light = "#15664a", snow = true) => {
    const w = h * 0.62;
    let s = `<rect x="${x - h * 0.04}" y="${base - h * 0.08}" width="${h * 0.08}" height="${h * 0.1}" fill="#4a2c1d"/>`;
    for (let i = 0; i < 3; i++) {
      const top = base - h + i * h * 0.27, bw = w * (0.55 + i * 0.22), bot = top + h * 0.42;
      s += `<path d="M${x} ${top} L${x + bw / 2} ${bot} Q${x} ${bot + 6} ${x - bw / 2} ${bot} Z" fill="${i % 2 ? light : dark}"/>`;
      if (snow) s += `<path d="M${x} ${top} L${x + bw * 0.2} ${top + h * 0.15} Q${x} ${top + h * 0.12} ${x - bw * 0.2} ${top + h * 0.15} Z" fill="#eef3ff" opacity=".9"/>`;
    }
    return s;
  };

  // Big Christmas tree with lights, star and presents
  const bx = 300, bb = 318, bh = 210;
  let big = tree(bx, bb, bh, "#0e5a3a", "#14774c", true);
  const lightsOnTree = [];
  for (let row = 0; row < 5; row++) {
    const y = bb - bh * 0.78 + row * bh * 0.15, half = 14 + row * 16;
    for (let j = -2; j <= 2; j++) {
      const x = bx + (j / 2.2) * half + (row % 2 ? 6 : -6);
      lightsOnTree.push(`<circle class="tl" cx="${x.toFixed(1)}" cy="${(y + Math.abs(j) * 3).toFixed(1)}" r="3.6" style="color:${BULBS[(row + j + 7) % 5]};animation-delay:-${((row * 5 + j + 10) * 0.29 % 3).toFixed(2)}s" fill="currentColor"/>`);
    }
  }
  big += `<path d="M${bx - 58} ${bb - 120} Q${bx} ${bb - 96} ${bx + 60} ${bb - 132}" fill="none" stroke="#f5c451" stroke-width="2.5" opacity=".8"/>`;
  big += `<path d="M${bx - 80} ${bb - 60} Q${bx} ${bb - 36} ${bx + 82} ${bb - 72}" fill="none" stroke="#f5c451" stroke-width="2.5" opacity=".8"/>`;
  big += lightsOnTree.join("");
  big += `<g class="star" transform="translate(${bx} ${bb - bh - 6})"><circle r="22" fill="#ffe08a" opacity=".25"/><path d="M0-15l4.4 9.2 10 1.3-7.3 6.9 1.9 9.9L0 7.6l-9 4.7 1.9-9.9-7.3-6.9 10-1.3z" fill="#ffd34d"/></g>`;
  const gift = (x, y, w, h, c, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${c}"/><rect x="${x + w / 2 - 3}" y="${y}" width="6" height="${h}" fill="${r}"/><rect x="${x}" y="${y + h * 0.35}" width="${w}" height="5" fill="${r}"/><path d="M${x + w / 2} ${y} q-10 -10 -12 0 q6 4 12 0 q10 -10 12 0 q-6 4 -12 0" fill="${r}"/>`;
  big += gift(bx - 96, bb - 30, 40, 34, "#d9262f", "#f5c451") + gift(bx + 52, bb - 26, 34, 30, "#2f9e5c", "#fff3d6") + gift(bx - 48, bb - 18, 28, 22, "#3d6de0", "#ff7ad9") + gift(bx + 18, bb - 22, 30, 26, "#f5c451", "#d9262f");

  // Santa's workshop
  const wx = 620, wb = 306;
  const workshop = `
    <g>
      <rect x="${wx + 104}" y="${wb - 150}" width="20" height="44" fill="#6e2a24"/><rect x="${wx + 100}" y="${wb - 156}" width="28" height="10" rx="3" fill="#eef3ff"/>
      <g class="smoke" fill="#dfe6ff"><circle cx="${wx + 116}" cy="${wb - 170}" r="8" opacity=".35"/><circle cx="${wx + 124}" cy="${wb - 188}" r="11" opacity=".25"/><circle cx="${wx + 136}" cy="${wb - 210}" r="14" opacity=".15"/></g>
      <rect x="${wx}" y="${wb - 96}" width="190" height="96" fill="#a3322b"/>
      <path d="M${wx} ${wb - 96}h190" stroke="#7c231e" stroke-width="2"/>
      ${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${wx + 6 + i * 32} ${wb - 90}v84" stroke="#8d2a24" stroke-width="2"/>`).join("")}
      <path d="M${wx - 18} ${wb - 92} L${wx + 95} ${wb - 160} L${wx + 208} ${wb - 92} Z" fill="#5b2a2a"/>
      <path d="M${wx - 24} ${wb - 88} L${wx + 95} ${wb - 166} L${wx + 214} ${wb - 88} Q${wx + 200} ${wb - 80} ${wx + 186} ${wb - 88} Q${wx + 170} ${wb - 78} ${wx + 150} ${wb - 88} Q${wx + 120} ${wb - 76} ${wx + 95} ${wb - 88} Q${wx + 60} ${wb - 78} ${wx + 40} ${wb - 88} Q${wx + 14} ${wb - 78} ${wx - 24} ${wb - 88} Z" fill="#eef3ff"/>
      <circle cx="${wx + 95}" cy="${wb - 120}" r="14" fill="#ffd27a"/><circle cx="${wx + 95}" cy="${wb - 120}" r="26" fill="#ffd27a" opacity=".18"/>
      <path d="M${wx + 81} ${wb - 120}h28M${wx + 95} ${wb - 134}v28" stroke="#7a3b1e" stroke-width="2.5"/>
      ${[wx + 22, wx + 136].map((x) => `<rect x="${x - 10}" y="${wb - 82}" width="52" height="52" rx="3" fill="#ffd27a" opacity=".22"/><rect x="${x}" y="${wb - 72}" width="32" height="32" rx="2" fill="#ffcf6b"/><path d="M${x + 16} ${wb - 72}v32M${x} ${wb - 56}h32" stroke="#7a3b1e" stroke-width="2.5"/><path d="M${x - 3} ${wb - 40}h38" stroke="#eef3ff" stroke-width="5" stroke-linecap="round"/>`).join("")}
      <rect x="${wx + 76}" y="${wb - 58}" width="38" height="58" rx="18" fill="#1f6b45"/>
      <circle cx="${wx + 95}" cy="${wb - 36}" r="10" fill="none" stroke="#2fae6b" stroke-width="5"/><path d="M${wx + 90} ${wb - 27}l5 6 5-6" fill="#d9262f"/>
      <path d="M${wx - 6} ${wb - 94} q24 16 48 0 q24 16 48 0 q24 16 48 0 q24 16 48 0" fill="none" stroke="#1b2a1f" stroke-width="1.5"/>
      ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<circle class="tl" cx="${wx + 6 + i * 25}" cy="${wb - 86 + (i % 2 ? 4 : 8)}" r="3.4" fill="currentColor" style="color:${BULBS[i % 5]};animation-delay:-${(i * 0.41 % 3).toFixed(2)}s"/>`).join("")}
      <text x="${wx + 95}" y="${wb - 102}" text-anchor="middle" font-family="Cinzel, serif" font-size="11" font-weight="600" fill="#f5c451" letter-spacing="1">NORTH POLE</text>
    </g>`;

  // Snowman
  const sx = 1010, sb = 340;
  const snowman = `
    <g>
      <ellipse cx="${sx}" cy="${sb - 22}" rx="30" ry="26" fill="#f7f9ff"/><ellipse cx="${sx}" cy="${sb - 64}" rx="22" ry="20" fill="#f7f9ff"/><circle cx="${sx}" cy="${sb - 98}" r="16" fill="#f7f9ff"/>
      <path d="M${sx - 26} ${sb - 22}a30 26 0 0 0 52 0" fill="#d6defa" opacity=".6"/>
      <rect x="${sx - 13}" y="${sb - 128}" width="26" height="16" rx="2" fill="#1b1f33"/><rect x="${sx - 19}" y="${sb - 114}" width="38" height="5" rx="2" fill="#1b1f33"/><rect x="${sx - 13}" y="${sb - 119}" width="26" height="4" fill="#d9262f"/>
      <circle cx="${sx - 6}" cy="${sb - 101}" r="2" fill="#1b1f33"/><circle cx="${sx + 6}" cy="${sb - 101}" r="2" fill="#1b1f33"/>
      <path d="M${sx} ${sb - 96} l16 4 -16 2z" fill="#ff8a2a"/>
      <path d="M${sx - 18} ${sb - 84} q18 8 36 0 v7 q-18 8 -36 0z" fill="#d9262f"/><path d="M${sx + 10} ${sb - 80} l6 20 h-8 l-4 -18z" fill="#b51c24"/>
      <circle cx="${sx}" cy="${sb - 66}" r="2.4" fill="#1b1f33"/><circle cx="${sx}" cy="${sb - 56}" r="2.4" fill="#1b1f33"/>
      <path d="M${sx - 20} ${sb - 66} l-24 -16 M${sx - 36} ${sb - 77} l-6 2 M${sx + 20} ${sb - 66} l24 -18 M${sx + 36} ${sb - 79} l4 -6" stroke="#5a3a22" stroke-width="3" stroke-linecap="round"/>
    </g>`;

  const farTrees = [40, 110, 180, 420, 520, 880, 940, 1100, 1160, 1240, 1380, 1440, 1500, 1560].map((x, i) => tree(x, 252 + (i % 3) * 8, 52 + (i % 4) * 10, "#0e4a33", "#13603f", true)).join("");
  const midTrees = [60, 150, 460, 900, 1180, 1290, 1400, 1480, 1560].map((x, i) => tree(x, 312 + (i % 2) * 8, 100 + (i % 3) * 22)).join("");

  // The scene keeps its full height on every screen: on wide screens it grows sideways with more
  // snowy hills and pines instead of cropping off the tops of the tree, workshop and snowman.
  const TOP = 64, H = 400 - TOP; // the part of the drawing that must always show
  const wave = (xa, xb, y0, join, amp, seed) => {
    // a gentle snowy ridge from xa to xb that meets the main hills at height y0 on the join side
    const pts = [];
    const n = Math.max(2, Math.round(Math.abs(xb - xa) / 180));
    for (let i = 0; i <= n; i++) {
      const x = xa + ((xb - xa) * i) / n;
      const fromJoin = Math.abs(x - join) / 400;
      pts.push([x, y0 + Math.sin(i * 1.7 + seed) * amp * Math.min(1, fromJoin)]);
    }
    let d = `M${pts[0][0].toFixed(0)} ${pts[0][1].toFixed(0)}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0p] = pts[i - 1], [x1, y1] = pts[i];
      d += ` Q${x0.toFixed(0)} ${y0p.toFixed(0)} ${((x0 + x1) / 2).toFixed(0)} ${((y0p + y1) / 2).toFixed(0)}`;
    }
    const last = pts[pts.length - 1];
    return d + ` L${last[0].toFixed(0)} ${last[1].toFixed(0)}`;
  };
  const LAYERS = [
    // [left edge y, right edge y, colour]
    [250, 224, "#f2d3d6"],
    [296, 286, "#fbe8ea"],
    [344, 346, "#fff3f4"],
    [360, 366, "#ffffff"],
  ];
  function sides(x0, x1, layer) {
    const [yl, yr, fill] = LAYERS[layer];
    let out = "";
    if (x0 < 0) out += `<path d="${wave(x0, 0, yl, 0, 14, layer)} V400 H${x0.toFixed(0)}z" fill="${fill}"/>`;
    if (x1 > 1600) out += `<path d="${wave(1600, x1, yr, 1600, 14, layer + 2)} V400 H1600z" fill="${fill}"/>`;
    return out;
  }
  function extraTrees(x0, x1, far) {
    let out = "";
    const step = far ? 74 : 150;
    for (const [a, b] of [[x0, 0], [1600, x1]]) {
      if (b - a < 20) continue;
      let i = 0;
      for (let x = a + step * 0.5; x < b - 10; x += step + ((i * 37) % 40) - 20, i++) {
        out += far
          ? tree(x, 252 + (i % 3) * 8, 52 + (i % 4) * 10, "#0e4a33", "#13603f", true)
          : tree(x, 316 + (i % 2) * 10, 96 + (i % 3) * 20);
      }
    }
    return out;
  }

  function draw() {
    const w = scene.clientWidth || 1, h = scene.clientHeight || 1;
    const need = (H * w) / h; // drawing width that fits this box with no cropping
    let x0, vw;
    if (need >= 1600) { vw = need; x0 = 800 - vw / 2; }
    else { vw = need; x0 = Math.min(1600 - vw, Math.max(0, 560 - vw / 2)); } // narrow: keep the tree and workshop
    const x1 = x0 + vw;
    scene.innerHTML = `
    <svg viewBox="${x0.toFixed(1)} ${TOP} ${vw.toFixed(1)} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      ${sides(x0, x1, 0)}
      <path d="M0 250 C200 196 380 226 600 206 S1000 176 1200 214 S1480 196 1600 224 V400 H0z" fill="#f2d3d6"/>
      ${farTrees}${extraTrees(x0, x1, true)}
      ${sides(x0, x1, 1)}
      <path d="M0 296 C250 250 520 286 760 262 S1250 250 1600 286 V400 H0z" fill="#fbe8ea"/>
      <path d="M0 304 C250 262 520 296 760 272 S1250 262 1600 296" fill="none" stroke="#ffffff" stroke-width="6" opacity=".9"/>
      ${midTrees}${extraTrees(x0, x1, false)}
      ${workshop}
      ${big}
      ${sides(x0, x1, 2)}
      <path d="M0 344 C300 312 600 352 900 330 S1400 318 1600 346 V400 H0z" fill="#fff3f4"/>
      ${sides(x0, x1, 3)}
      <path d="M0 360 C300 334 600 372 900 352 S1400 342 1600 366 V400 H0z" fill="#ffffff"/>
      ${snowman}
    </svg>`;
  }
  draw();
  let st;
  new ResizeObserver(() => { clearTimeout(st); st = setTimeout(draw, 120); }).observe(scene);
  if (reduce) scene.classList.add("still");
})();
