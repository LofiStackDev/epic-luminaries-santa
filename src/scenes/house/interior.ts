/** Procedural interior: a warm room inside the cottage. Fireplace centred on the back wall (calm chimney breast
 *  above the mantel is where the DOM orb floats), tree on the right, window on the left, armchair, stockings. */
import * as THREE from 'three'
import { InkBuilder, M, type Rng } from './ink'
import { box, pine, seg, type FairySet, type Halo } from './exterior'
import type { Palette } from '../../theme'

/** interior room bounds */
export const ROOM = { X: 2.8, Z0: -2.3, Z1: 2.5, H: 2.8 }

export type InteriorBuild = {
  fire: THREE.Vector3
  flames: { x: number; z: number; h: number; r: number }[]
  candles: THREE.Vector3[]
  star: THREE.Vector3
  fairy: FairySet
  halos: Halo[]
  windowCenter: THREE.Vector3
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export function buildInterior(ink: InkBuilder, r: Rng, pal: Palette): InteriorBuild {
  const { X, Z0, Z1, H } = ROOM
  const zc = (Z0 + Z1) / 2, depth = Z1 - Z0
  const win = { x0: -2.3, x1: -1.38, y0: 1.0, y1: 2.12 }

  /* ---------- shell ---------- */
  const s = new THREE.Shape()
  s.moveTo(-X, 0); s.lineTo(X, 0); s.lineTo(X, H); s.lineTo(-X, H); s.closePath()
  const hole = new THREE.Path()
  hole.moveTo(win.x0, win.y0); hole.lineTo(win.x0, win.y1); hole.lineTo(win.x1, win.y1); hole.lineTo(win.x1, win.y0); hole.closePath()
  s.holes.push(hole)
  ink.solid(new THREE.ShapeGeometry(s), M(0, 0, Z0), 'wall')
  ink.solid(new THREE.PlaneGeometry(depth, H), M(-X, H / 2, zc, 0, Math.PI / 2, 0), 'wall')
  ink.solid(new THREE.PlaneGeometry(depth, H), M(X, H / 2, zc, 0, -Math.PI / 2, 0), 'wall')
  ink.solid(new THREE.PlaneGeometry(X * 2, depth), M(0, 0, zc, -Math.PI / 2, 0, 0), 'wood')
  ink.solid(new THREE.PlaneGeometry(X * 2, depth), M(0, H, zc, Math.PI / 2, 0, 0), 'dark')

  // floorboards
  for (let x = -X + 0.32; x < X; x += 0.32) seg(ink, M(), [x, 0.004, Z0], [x, 0.004, Z1], 'faint')
  for (let k = 0; k < 26; k++) {
    const x = -X + 0.32 * Math.floor(r() * 17), z = Z0 + r() * depth
    seg(ink, M(), [x, 0.004, z], [x + 0.32, 0.004, z], 'faint')
  }
  // ceiling beams
  for (const z of [-0.9, 0.85]) box(ink, X * 2, 0.16, 0.22, M(0, H - 0.08, z), 'wood')
  // chair rail + skirting on back and side walls; wallpaper stripes
  const breast = 0.95
  for (const y of [0.14, 0.95]) {
    seg(ink, M(), [-X, y, Z0 + 0.005], [-breast, y, Z0 + 0.005], 'ink', true)
    seg(ink, M(), [breast, y, Z0 + 0.005], [X, y, Z0 + 0.005], 'ink', true)
    seg(ink, M(), [-X + 0.005, y, Z0], [-X + 0.005, y, Z1], 'ink', true)
    seg(ink, M(), [X - 0.005, y, Z0], [X - 0.005, y, Z1], 'ink', true)
  }
  for (let x = -X + 0.21; x < X; x += 0.42) {
    if (Math.abs(x) < breast + 0.05) continue
    if (x > win.x0 - 0.12 && x < win.x1 + 0.12) {
      seg(ink, M(), [x, win.y1 + 0.18, Z0 + 0.004], [x, H, Z0 + 0.004], 'faint')
      continue
    }
    seg(ink, M(), [x, 0.95, Z0 + 0.004], [x, H, Z0 + 0.004], 'faint')
  }
  for (let z = Z0 + 0.21; z < Z1; z += 0.42) {
    seg(ink, M(), [-X + 0.004, 0.95, z], [-X + 0.004, H, z], 'faint')
    seg(ink, M(), [X - 0.004, 0.95, z], [X - 0.004, H, z], 'faint')
  }

  /* ---------- window (shows the snowy night outside) ---------- */
  {
    const w = win.x1 - win.x0, h = win.y1 - win.y0, cx = (win.x0 + win.x1) / 2, cy = (win.y0 + win.y1) / 2
    const fw = 0.08
    box(ink, w + fw * 2, fw, 0.12, M(cx, win.y1 + fw / 2, Z0 + 0.04), 'wood')
    box(ink, w + fw * 2, fw, 0.12, M(cx, win.y0 - fw / 2, Z0 + 0.04), 'wood')
    box(ink, fw, h, 0.12, M(win.x0 - fw / 2, cy, Z0 + 0.04), 'wood')
    box(ink, fw, h, 0.12, M(win.x1 + fw / 2, cy, Z0 + 0.04), 'wood')
    box(ink, 0.035, h, 0.04, M(cx, cy, Z0 + 0.01), 'wood', 'ink', false)
    box(ink, w, 0.035, 0.04, M(cx, cy + 0.12, Z0 + 0.01), 'wood', 'ink', false)
    box(ink, w + 0.3, 0.06, 0.22, M(cx, win.y0 - fw - 0.03, Z0 + 0.1), 'wood')
    // curtains + rod
    seg(ink, M(), [win.x0 - 0.35, win.y1 + 0.22, Z0 + 0.14], [win.x1 + 0.35, win.y1 + 0.22, Z0 + 0.14], 'ink', true)
    for (const sx of [win.x0 - 0.16, win.x1 + 0.16]) {
      box(ink, 0.26, 1.55, 0.05, M(sx, win.y1 + 0.2 - 0.775, Z0 + 0.13), 'red')
      for (const dx of [-0.06, 0.05]) seg(ink, M(), [sx + dx, win.y1 + 0.16, Z0 + 0.16], [sx + dx, win.y1 - 1.3, Z0 + 0.16], 'faint')
    }
  }

  /* ---------- fireplace ---------- */
  const fz = Z0
  box(ink, 1.7, H - 1.03, 0.42, M(0, 1.03 + (H - 1.03) / 2, fz + 0.21), 'warm')          // chimney breast (calm)
  box(ink, 2.3, 0.1, 0.58, M(0, 0.98, fz + 0.29), 'wood')                                  // mantel shelf
  box(ink, 2.1, 0.06, 0.5, M(0, 0.9, fz + 0.27), 'wood', 'faint', false)                   // moulding
  for (const sx of [-1, 1]) box(ink, 0.4, 0.87, 0.5, M(sx * 0.75, 0.435, fz + 0.25), 'warm') // pillars
  box(ink, 1.1, 0.2, 0.5, M(0, 0.77, fz + 0.25), 'warm')                                    // lintel
  box(ink, 1.1, 0.67, 0.06, M(0, 0.335, fz + 0.03), 'void', 'none')                         // firebox back
  box(ink, 1.9, 0.06, 0.55, M(0, 0.03, fz + 0.77), 'dark')                                  // hearth
  // brick strokes on the pillars only (keep the breast calm)
  for (let y = 0.15; y < 0.85; y += 0.14) for (const sx of [-1, 1]) seg(ink, M(), [sx * 0.95, y, fz + 0.502], [sx * 0.55, y, fz + 0.502], 'faint')
  // logs
  ink.solid(new THREE.CylinderGeometry(0.06, 0.06, 0.72, 7), M(0, 0.1, fz + 0.3, 0, 0.25, Math.PI / 2), 'wood', 'ink', 30)
  ink.solid(new THREE.CylinderGeometry(0.055, 0.055, 0.62, 7), M(0.02, 0.17, fz + 0.26, 0, -0.35, Math.PI / 2), 'wood', 'ink', 30)
  const fire = V(0, 0.12, fz + 0.3)
  const flames = [
    { x: 0, z: fz + 0.3, h: 0.5, r: 0.13 }, { x: -0.16, z: fz + 0.28, h: 0.36, r: 0.1 }, { x: 0.17, z: fz + 0.31, h: 0.4, r: 0.1 },
    { x: -0.3, z: fz + 0.32, h: 0.22, r: 0.07 }, { x: 0.3, z: fz + 0.27, h: 0.25, r: 0.07 },
  ]
  // stockings hung from the mantel
  const stock = new THREE.Shape()
  stock.moveTo(-0.08, 0); stock.lineTo(0.08, 0); stock.lineTo(0.08, -0.23); stock.lineTo(0.17, -0.28); stock.lineTo(0.17, -0.355)
  stock.lineTo(0.03, -0.355); stock.lineTo(-0.08, -0.29); stock.closePath()
  const kinds = ['red', 'cream', 'red', 'gold'] as const
  ;[-0.82, -0.34, 0.34, 0.82].forEach((x, i) => {
    const sm = M(x, 0.88, fz + 0.6, 0, 0, (r() - 0.5) * 0.08)
    ink.solid(new THREE.ExtrudeGeometry(stock, { depth: 0.04, bevelEnabled: false }), sm, kinds[i], 'ink', 30)
    box(ink, 0.21, 0.075, 0.06, sm.clone().multiply(M(0, -0.02, 0.02)), i === 1 ? 'red' : 'cream')
    seg(ink, M(), [x, 0.93, fz + 0.62], [x, 0.88, fz + 0.62], 'ink')
  })
  // candles on the mantel ends
  const candles: THREE.Vector3[] = []
  for (const sx of [-1, 1]) {
    ink.solid(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8), M(sx * 1.0, 1.14, fz + 0.3), 'cream', 'ink', 35)
    candles.push(V(sx * 1.0, 1.3, fz + 0.3))
  }

  /* ---------- fairy lights: garland on the mantel + the tree ---------- */
  const fairy: FairySet = { pos: [], cols: [], phases: [] }
  const pc = [new THREE.Color(pal.gold), new THREE.Color(pal.accent), new THREE.Color(pal.glow)]
  const add = (p: THREE.Vector3) => { const c = pc[fairy.phases.length % 3]; fairy.pos.push(p.x, p.y, p.z); fairy.cols.push(c.r, c.g, c.b); fairy.phases.push(r()) }
  {
    const pts: THREE.Vector3[] = []
    for (let x = -1.12; x <= 1.12; x += 0.075) {
      const droop = 0.06 * Math.sin(Math.PI * (((x + 1.12) / 0.56) % 1))
      pts.push(V(x, 0.96 - droop, fz + 0.59))
    }
    ink.polyline(pts, 'faint', false, false)
    pts.forEach((p, i) => { if (i % 2 === 0) add(p) })
  }

  /* ---------- Christmas tree ---------- */
  const tx = 1.92, tz = -1.45
  ink.solid(new THREE.CylinderGeometry(0.22, 0.17, 0.32, 8), M(tx, 0.16, tz), 'red', 'ink', 35)
  const top = pine(ink, r, tx, 0.3, tz, 2.1, 0.8, { snow: false, trunk: false, fill: 'green' })
  {
    const garland: THREE.Vector3[] = []
    for (let k = 0; k <= 60; k++) {
      const t = k / 60
      const y = 0.48 + t * 1.75
      const rad = 0.76 * (1 - t) + 0.06
      const a = t * Math.PI * 2 * 4.5
      const p = V(tx + Math.cos(a) * rad, y, tz + Math.sin(a) * rad)
      garland.push(p)
      if (k % 2 === 0) add(p)
    }
    ink.polyline(garland, 'gold', false, false)
    for (let k = 0; k < 14; k++) {
      const t = 0.08 + r() * 0.8
      const a = r() * Math.PI * 2
      const rad = (0.76 * (1 - t) + 0.06) * 0.98
      ink.solid(new THREE.IcosahedronGeometry(0.055, 0), M(tx + Math.cos(a) * rad, 0.45 + t * 1.75, tz + Math.sin(a) * rad), k % 2 ? 'red' : 'gold', 'none')
    }
  }
  const star = V(tx, top + 0.08, tz + 0.02)
  {
    const st = new THREE.Shape()
    for (let k = 0; k < 10; k++) {
      const a = Math.PI / 2 + (k / 10) * Math.PI * 2
      const rr = k % 2 ? 0.065 : 0.15
      if (k === 0) st.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
      else st.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
    }
    st.closePath()
    ink.solid(new THREE.ExtrudeGeometry(st, { depth: 0.03, bevelEnabled: false }), M(star.x, star.y, star.z), 'gold', 'gold', 30)
  }
  // gifts
  const gift = (x: number, z: number, w: number, h: number, d: number, ry: number, fill: 'red' | 'gold' | 'cream') => {
    const m = M(x, h / 2, z, 0, ry, 0)
    box(ink, w, h, d, m, fill)
    const rib = fill === 'gold' ? 'accent' : 'gold'
    seg(ink, m, [0, -h / 2, d / 2 + 0.003], [0, h / 2, d / 2 + 0.003], rib)
    seg(ink, m, [0, h / 2 + 0.003, -d / 2], [0, h / 2 + 0.003, d / 2], rib)
    seg(ink, m, [-w / 2, h / 2 + 0.003, 0], [w / 2, h / 2 + 0.003, 0], rib)
    seg(ink, m, [w / 2 + 0.003, -h / 2, 0], [w / 2 + 0.003, h / 2, 0], rib)
  }
  gift(1.42, -0.98, 0.34, 0.28, 0.3, 0.3, 'red')
  gift(2.28, -0.82, 0.38, 0.22, 0.3, -0.2, 'gold')
  gift(1.8, -0.72, 0.24, 0.17, 0.22, 0.6, 'cream')

  /* ---------- armchair, angled toward the fire ---------- */
  {
    const cx = -1.9, cz = -1.0
    const m = M(cx, 0, cz, 0, Math.atan2(0 - cx, fz + 0.6 - cz) - 0.25, 0, 0.88)
    const p = (x: number, y: number, z: number) => m.clone().multiply(M(x, y, z))
    box(ink, 0.88, 0.36, 0.8, p(0, 0.26, 0), 'red')
    box(ink, 0.62, 0.1, 0.62, p(0, 0.49, 0.06), 'red')
    box(ink, 0.88, 0.9, 0.17, p(0, 0.85, -0.32), 'red')
    for (const sx of [-1, 1]) {
      box(ink, 0.15, 0.3, 0.72, p(sx * 0.37, 0.56, 0.02), 'red')
      box(ink, 0.13, 0.5, 0.36, p(sx * 0.38, 1.05, -0.2), 'red')
      for (const sz of [-1, 1]) box(ink, 0.06, 0.08, 0.06, p(sx * 0.38, 0.04, sz * 0.34), 'wood', 'ink', false)
    }
    box(ink, 0.5, 0.06, 0.55, p(0.05, 0.57, 0.08), 'cream', 'faint', false)
  }

  /* ---------- rug ---------- */
  {
    const m = M(0, 0.012, -0.55, -Math.PI / 2, 0, 0, 1.55, 0.95, 1)
    ink.solid(new THREE.CircleGeometry(1, 40), m, 'dark', 'accent')
    ink.circle(0.82, m.clone().multiply(M(0, 0, 0.002)), 'accent', 40, false)
    ink.circle(0.74, m.clone().multiply(M(0, 0, 0.002)), 'faint', 40, false)
  }

  const halos: Halo[] = [
    { p: V(0, 0.4, fz + 0.55), s: 2.6 },
    { p: star.clone().add(V(0, 0, 0.05)), s: 0.7 },
    ...candles.map(c => ({ p: c.clone().add(V(0, 0.03, 0.02)), s: 0.42 })),
  ]

  return { fire, flames, candles, star, fairy, halos, windowCenter: V((win.x0 + win.x1) / 2, (win.y0 + win.y1) / 2, Z0) }
}
