/** Procedural exterior: snowy ground, cottage, trees, fence, fairy lights. Everything is drawn into InkBuilders. */
import * as THREE from 'three'
import { InkBuilder, M, type FillKind, type LineKind, type Rng, type StrokeKind } from './ink'
import type { Palette } from '../../theme'

/** cottage dimensions: half-width, half-depth, wall height, ridge height */
export const HOUSE = { W: 3, D: 2.5, H: 3, R: 6 }
/** the door opening (front wall, centred) */
export const DOOR = { halfW: 0.55, h: 2.1 }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

/** gently rolling snow, flat around the cottage, hills far behind */
export function groundH(x: number, z: number): number {
  const r = Math.hypot(x * 0.9, z - 0.5)
  let h = 0.45 * Math.sin(x * 0.16 + 1.3) * Math.cos(z * 0.13) + 0.25 * Math.sin(x * 0.07 - z * 0.11 + 2) + 0.12 * Math.cos(x * 0.31 + z * 0.23)
  h *= smooth(5.5, 12, r)
  const back = smooth(-16, -46, z)
  h += back * (3.2 + 2.4 * Math.sin(x * 0.07 + 0.6) + 1.3 * Math.sin(x * 0.17 + 2.1))
  return h
}

export type Halo = { p: THREE.Vector3; s: number }
export type FairySet = { pos: number[]; cols: number[]; phases: number[] }

type Ctx = { ink: InkBuilder; glow: THREE.BufferGeometry[]; halos: Halo[]; groundGlow: { x: number; z: number; sx: number; sz: number }[]; glowCol: THREE.Color }

const at = (m: THREE.Matrix4, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => m.clone().multiply(M(x, y, z, rx, ry, rz))
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export function box(ink: InkBuilder, w: number, h: number, d: number, m: THREE.Matrix4, fill: FillKind | null, line: LineKind = 'ink', sketch = true) {
  ink.solid(new THREE.BoxGeometry(w, h, d), m, fill, line, 20, sketch)
}

export function seg(ink: InkBuilder, m: THREE.Matrix4, a: [number, number, number], b: [number, number, number], kind: StrokeKind, sketch = false) {
  const p = V(a[0], a[1], a[2]).applyMatrix4(m), q = V(b[0], b[1], b[2]).applyMatrix4(m)
  ink.segments([p.x, p.y, p.z, q.x, q.y, q.z], kind, sketch)
}

/** a slab running from 2D point a to b in the XY plane, offset along its outward normal */
function slab(ink: InkBuilder, ax: number, ay: number, bx: number, by: number, extA: number, extB: number, t: number, depth: number, zc: number, offN: number, fill: FillKind, line: LineKind = 'ink') {
  const dx = bx - ax, dy = by - ay
  const L = Math.hypot(dx, dy)
  const ux = dx / L, uy = dy / L
  const s = Math.sign(dx) || 1
  const nx = s * -uy, ny = s * ux
  const len = L + extA + extB
  const mid = L / 2 + (extB - extA) / 2
  const cx = ax + ux * mid + nx * offN, cy = ay + uy * mid + ny * offN
  box(ink, len, t, depth, M(cx, cy, zc, 0, 0, Math.atan2(uy, ux)), fill, line)
}

/** a stacked-cone pine; returns the apex height */
export function pine(ink: InkBuilder, r: Rng, x: number, y: number, z: number, h: number, rad: number, opts: { tiers?: number; snow?: boolean; fill?: FillKind; trunk?: boolean } = {}) {
  const tiers = opts.tiers ?? 4
  const fill = opts.fill ?? 'green'
  if (opts.trunk !== false) box(ink, rad * 0.2, h * 0.16, rad * 0.2, M(x, y + h * 0.08, z), 'wood', 'ink', false)
  const step = 0.6 / (tiers - 1)
  for (let i = 0; i < tiers; i++) {
    const f = tiers === 1 ? 0 : i / (tiers - 1)
    const tr = rad * (1 - f * 0.62)
    const th = h * (0.38 - f * 0.06)
    const base = y + h * (0.12 + i * step)
    const rot = r() * Math.PI
    ink.solid(new THREE.ConeGeometry(tr, th, 7), M(x, base + th / 2, z, 0, rot, 0), fill, 'ink', 25, true)
    if (opts.snow !== false) {
      const sh = th * 0.42
      ink.solid(new THREE.ConeGeometry(tr * 0.6, sh, 7), M(x, base + th - sh / 2 + 0.015, z, 0, rot, 0, 1.04), 'snow', 'faint', 70, false)
    }
  }
  return y + h
}

function windowAt(c: Ctx, m: THREE.Matrix4, w: number, h: number, shutters: boolean) {
  const { ink } = c
  // glowing pane with a soft vertical gradient (brighter low, like lamplight)
  const pg = new THREE.PlaneGeometry(w, h, 1, 2)
  const pp = pg.getAttribute('position')
  const cols = new Float32Array(pp.count * 3)
  for (let i = 0; i < pp.count; i++) {
    const t = pp.getY(i) / h + 0.5
    const k = 1.12 - 0.42 * t
    cols[i * 3] = c.glowCol.r * k; cols[i * 3 + 1] = c.glowCol.g * k; cols[i * 3 + 2] = c.glowCol.b * k
  }
  pg.setAttribute('color', new THREE.BufferAttribute(cols, 3))
  pg.deleteAttribute('uv')
  pg.applyMatrix4(at(m, 0, 0, 0.014))
  c.glow.push(pg)
  const fw = 0.085
  box(ink, w + fw * 2, fw, 0.1, at(m, 0, h / 2 + fw / 2, 0.03), 'wood')
  box(ink, w + fw * 2, fw, 0.1, at(m, 0, -h / 2 - fw / 2, 0.03), 'wood')
  box(ink, fw, h, 0.1, at(m, -w / 2 - fw / 2, 0, 0.03), 'wood')
  box(ink, fw, h, 0.1, at(m, w / 2 + fw / 2, 0, 0.03), 'wood')
  // sill with snow, snow on the lintel
  box(ink, w + 0.34, 0.07, 0.24, at(m, 0, -h / 2 - 0.12, 0.1), 'wood')
  box(ink, w + 0.28, 0.08, 0.2, at(m, 0, -h / 2 - 0.045, 0.11), 'snow', 'ink', false)
  box(ink, w + 0.22, 0.07, 0.12, at(m, 0, h / 2 + fw + 0.035, 0.05), 'snow', 'faint', false)
  // mullions (dark strokes over the glow)
  seg(ink, m, [0, -h / 2, 0.03], [0, h / 2, 0.03], 'dark')
  seg(ink, m, [-w / 2, h * 0.08, 0.03], [w / 2, h * 0.08, 0.03], 'dark')
  if (shutters) {
    for (const s of [-1, 1]) {
      const sx = s * (w / 2 + fw + 0.2)
      box(ink, 0.34, h + 0.06, 0.04, at(m, sx, 0, 0.03), 'red')
      for (let k = 1; k < 6; k++) {
        const y = -h / 2 + (k / 6) * h
        seg(ink, m, [sx - 0.13, y, 0.055], [sx + 0.13, y, 0.055], 'faint')
      }
    }
  }
  c.halos.push({ p: V(0, 0, 0.25).applyMatrix4(m), s: Math.max(w, h) * 2.6 })
}

/** horizontal siding strokes across a wall, skipping openings. intervals: [from,to] along the wall axis */
function siding(ink: InkBuilder, m: THREE.Matrix4, y0: number, y1: number, step: number, extent: (y: number) => number, holes: { a: number; b: number; y0: number; y1: number }[]) {
  for (let y = y0; y < y1; y += step) {
    const half = extent(y) - 0.05
    if (half <= 0.1) continue
    let cuts: [number, number][] = [[-half, half]]
    for (const ho of holes) {
      if (y < ho.y0 || y > ho.y1) continue
      const next: [number, number][] = []
      for (const [a, b] of cuts) {
        if (ho.b <= a || ho.a >= b) { next.push([a, b]); continue }
        if (ho.a > a) next.push([a, ho.a])
        if (ho.b < b) next.push([ho.b, b])
      }
      cuts = next
    }
    for (const [a, b] of cuts) if (b - a > 0.08) seg(ink, m, [a, y, 0.006], [b, y, 0.006], 'faint')
  }
}

export type ExteriorBuild = {
  glow: THREE.BufferGeometry[]
  halos: Halo[]
  groundGlow: { x: number; z: number; sx: number; sz: number }[]
  fairy: FairySet
  smokeBase: THREE.Vector3
  lantern: THREE.Vector3
}

export function buildExterior(ink: InkBuilder, doorInk: InkBuilder, r: Rng, pal: Palette): ExteriorBuild {
  const { W, D, H, R } = HOUSE
  const c: Ctx = { ink, glow: [], halos: [], groundGlow: [], glowCol: new THREE.Color(pal.glow) }

  /* ---------- ground ---------- */
  const gg = new THREE.PlaneGeometry(230, 230, 115, 115)
  gg.rotateX(-Math.PI / 2)
  gg.translate(0, 0, -45)
  const gp = gg.getAttribute('position')
  for (let i = 0; i < gp.count; i++) gp.setY(i, groundH(gp.getX(i), gp.getZ(i)))
  gg.computeVertexNormals()
  ink.solid(gg, M(), 'ground', 'none')

  // pen strokes on the snow: drifts
  for (let i = 0; i < 110; i++) {
    const x = -34 + r() * 72, z = -34 + r() * 50
    if (Math.abs(x) < W + 1.4 && z > -D - 1.4 && z < D + 1.6) continue
    const len = 1.2 + r() * 4.2 * (z < -14 ? 1.6 : 1)
    const ang = (r() - 0.5) * 0.5
    const curv = (r() - 0.5) * 0.5
    const pts: THREE.Vector3[] = []
    for (let k = 0; k <= 8; k++) {
      const u = (k / 8 - 0.5) * len
      const bend = curv * (u * u) / len
      const px = x + Math.cos(ang) * u - Math.sin(ang) * bend
      const pz = z + Math.sin(ang) * u + Math.cos(ang) * bend
      pts.push(V(px, groundH(px, pz) + 0.03, pz))
    }
    ink.polyline(pts, 'faint', false, false)
  }
  // drifts hugging the cottage walls
  for (const [x0, z0, x1, z1] of [[-W - 0.2, D + 0.5, -0.9, D + 0.62], [0.9, D + 0.62, W + 0.25, D + 0.45], [W + 0.5, D, W + 0.42, -D], [-W - 0.45, -D, -W - 0.5, D]] as const) {
    const pts: THREE.Vector3[] = []
    for (let k = 0; k <= 10; k++) {
      const t = k / 10
      pts.push(V(x0 + (x1 - x0) * t, 0.03 + Math.sin(t * Math.PI) * 0.05, z0 + (z1 - z0) * t))
    }
    ink.polyline(pts, 'faint', false, true)
  }
  // a trodden path from the door, drawn as dashes
  for (const side of [-1, 1]) {
    for (let k = 0; k < 18; k++) {
      const t0 = k / 18, t1 = t0 + 0.6 / 18
      const p = (t: number) => {
        const z = D + 0.7 + t * 11
        const x = side * (0.55 + t * 0.35) + Math.sin(t * 2.4) * 1.6 * t
        return V(x, groundH(x, z) + 0.03, z)
      }
      ink.polyline([p(t0), p(t1)], 'faint', false, false)
    }
  }
  // far horizon crest line
  {
    const pts: THREE.Vector3[] = []
    for (let x = -70; x <= 90; x += 2.5) pts.push(V(x, groundH(x, -46) + 0.05, -46))
    ink.polyline(pts, 'faint', false, false)
  }

  /* ---------- walls ---------- */
  const fs = new THREE.Shape()
  fs.moveTo(-W, 0); fs.lineTo(-DOOR.halfW, 0); fs.lineTo(-DOOR.halfW, DOOR.h); fs.lineTo(DOOR.halfW, DOOR.h); fs.lineTo(DOOR.halfW, 0)
  fs.lineTo(W, 0); fs.lineTo(W, H); fs.lineTo(0, R); fs.lineTo(-W, H); fs.closePath()
  ink.solid(new THREE.ShapeGeometry(fs), M(0, 0, D), 'wall')
  const bs = new THREE.Shape()
  bs.moveTo(-W, 0); bs.lineTo(W, 0); bs.lineTo(W, H); bs.lineTo(0, R); bs.lineTo(-W, H); bs.closePath()
  ink.solid(new THREE.ShapeGeometry(bs), M(0, 0, -D, 0, Math.PI, 0), 'wall')
  ink.solid(new THREE.PlaneGeometry(D * 2, H), M(W, H / 2, 0, 0, Math.PI / 2, 0), 'wall')
  ink.solid(new THREE.PlaneGeometry(D * 2, H), M(-W, H / 2, 0, 0, -Math.PI / 2, 0), 'wall')
  // corner boards
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(ink, 0.16, H, 0.16, M(sx * (W - 0.04), H / 2, sz * (D - 0.04)), 'wood')
  // stone foundation strip strokes
  for (const sx of [-1, 1]) seg(ink, M(), [sx * W, 0.32, D + 0.01], [sx * 1.0, 0.32, D + 0.01], 'faint')

  // siding (front gable, sides)
  const winY0 = 1.0, winY1 = 2.32
  siding(ink, M(0, 0, D), 0.34, R - 0.25, 0.3, y => (y <= H ? W : (W * (R - y)) / (R - H)), [
    { a: -0.7, b: 0.7, y0: 0, y1: 2.25 },
    { a: -2.45, b: -1.25, y0: winY0 - 0.12, y1: winY1 },
    { a: 1.25, b: 2.45, y0: winY0 - 0.12, y1: winY1 },
    { a: -0.62, b: 0.62, y0: 3.55, y1: 4.78 },
  ])
  siding(ink, M(W, 0, 0, 0, Math.PI / 2, 0), 0.34, H - 0.1, 0.3, () => D, [
    { a: -1.65, b: -0.55, y0: winY0 - 0.12, y1: winY1 },
    { a: 0.55, b: 1.65, y0: winY0 - 0.12, y1: winY1 },
  ])
  siding(ink, M(-W, 0, 0, 0, -Math.PI / 2, 0), 0.34, H - 0.1, 0.3, () => D, [{ a: -0.55, b: 0.55, y0: winY0 - 0.12, y1: winY1 }])

  /* ---------- windows ---------- */
  windowAt(c, M(-1.85, 1.62, D), 0.92, 1.12, true)
  windowAt(c, M(1.85, 1.62, D), 0.92, 1.12, true)
  windowAt(c, M(W, 1.62, -1.1, 0, Math.PI / 2, 0), 0.86, 1.08, false)
  windowAt(c, M(W, 1.62, 1.1, 0, Math.PI / 2, 0), 0.86, 1.08, false)
  windowAt(c, M(-W, 1.62, 0, 0, -Math.PI / 2, 0), 0.86, 1.08, false)
  c.groundGlow.push({ x: -1.85, z: D + 1.3, sx: 2.6, sz: 2.4 }, { x: 1.85, z: D + 1.3, sx: 2.6, sz: 2.4 }, { x: W + 1.2, z: 0, sx: 2.2, sz: 5.0 })
  // round gable window
  {
    const m = M(0, 4.15, D)
    const cg = new THREE.CircleGeometry(0.4, 28)
    const cp = cg.getAttribute('position')
    const cols = new Float32Array(cp.count * 3)
    for (let i = 0; i < cp.count; i++) { const k = 1.0 - 0.25 * (cp.getY(i) / 0.4); cols[i * 3] = c.glowCol.r * k; cols[i * 3 + 1] = c.glowCol.g * k; cols[i * 3 + 2] = c.glowCol.b * k }
    cg.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    cg.deleteAttribute('uv')
    cg.applyMatrix4(at(m, 0, 0, 0.014))
    c.glow.push(cg)
    ink.solid(new THREE.RingGeometry(0.4, 0.5, 28), at(m, 0, 0, 0.02), 'wood', 'none')
    ink.circle(0.4, at(m, 0, 0, 0.03), 'ink')
    ink.circle(0.5, at(m, 0, 0, 0.03), 'ink')
    seg(ink, m, [0, -0.4, 0.035], [0, 0.4, 0.035], 'dark')
    seg(ink, m, [-0.4, 0, 0.035], [0.4, 0, 0.035], 'dark')
    c.halos.push({ p: V(0, 4.15, D + 0.25), s: 2.0 })
  }

  /* ---------- door frame, step, porch canopy, lantern ---------- */
  box(ink, 0.12, DOOR.h + 0.12, 0.14, M(-DOOR.halfW - 0.06, (DOOR.h + 0.12) / 2, D + 0.04), 'wood')
  box(ink, 0.12, DOOR.h + 0.12, 0.14, M(DOOR.halfW + 0.06, (DOOR.h + 0.12) / 2, D + 0.04), 'wood')
  box(ink, DOOR.halfW * 2 + 0.36, 0.14, 0.16, M(0, DOOR.h + 0.12, D + 0.05), 'wood')
  box(ink, 1.6, 0.1, 0.62, M(0, 0.05, D + 0.33), 'dark')
  box(ink, 1.5, 0.06, 0.55, M(0, 0.12, D + 0.32), 'snow', 'faint', false)
  {
    const ay = 3.0, ey = 2.42, ex = 0.92, dz = 0.9, zc = D + dz / 2
    slab(ink, 0, ay, ex, ey, 0, 0.08, 0.08, dz, zc, 0.04, 'wood')
    slab(ink, 0, ay, -ex, ey, 0, 0.08, 0.08, dz, zc, 0.04, 'wood')
    slab(ink, 0, ay, ex, ey, 0, 0.12, 0.14, dz + 0.06, zc + 0.02, 0.15, 'snow')
    slab(ink, 0, ay, -ex, ey, 0, 0.12, 0.14, dz + 0.06, zc + 0.02, 0.15, 'snow')
    box(ink, 0.2, 0.2, dz + 0.06, M(0, ay + 0.2, zc + 0.02, 0, 0, Math.PI / 4), 'snow')
    for (const s of [-1, 1]) seg(ink, M(), [s * 0.78, 2.0, D + 0.02], [s * 0.78, 2.5, D + dz - 0.05], 'ink', true)
  }
  const lantern = V(0.98, 1.98, D + 0.17)
  box(ink, 0.15, 0.22, 0.15, M(lantern.x, lantern.y, lantern.z), null, 'ink')
  box(ink, 0.2, 0.05, 0.2, M(lantern.x, lantern.y + 0.135, lantern.z), 'dark')
  ink.solid(new THREE.ConeGeometry(0.14, 0.12, 4), M(lantern.x, lantern.y + 0.22, lantern.z, 0, Math.PI / 4, 0), 'dark', 'ink', 20)
  seg(ink, M(), [lantern.x, lantern.y + 0.28, lantern.z], [lantern.x, lantern.y + 0.28, D + 0.01], 'ink')
  {
    const lg = new THREE.BoxGeometry(0.11, 0.17, 0.11)
    lg.deleteAttribute('uv'); lg.deleteAttribute('normal')
    const n = lg.getAttribute('position').count
    const cols = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { cols[i * 3] = c.glowCol.r; cols[i * 3 + 1] = c.glowCol.g; cols[i * 3 + 2] = c.glowCol.b }
    lg.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    lg.translate(lantern.x, lantern.y, lantern.z)
    c.glow.push(lg.toNonIndexed())
    lg.dispose()
    c.halos.push({ p: lantern.clone(), s: 1.3 })
  }

  /* ---------- roof ---------- */
  const depth = D * 2 + 0.7
  for (const s of [-1, 1]) {
    slab(ink, 0, R, s * W, H, 0.06, 0.45, 0.16, depth, 0, 0.08, 'dark')
    slab(ink, 0, R, s * W, H, 0.0, 0.52, 0.3, depth + 0.1, 0, 0.31, 'snow')
  }
  box(ink, 0.46, 0.46, depth + 0.1, M(0, R + 0.32, 0, 0, 0, Math.PI / 4), 'snow')
  // icicles under both eaves
  const Ls = Math.hypot(W, R - H)
  for (const s of [-1, 1]) {
    const ex = s * (W + (W / Ls) * 0.45), ey = H - ((R - H) / Ls) * 0.45
    for (let k = 0; k < 18; k++) {
      const z = -D - 0.25 + ((k + 0.5) / 18) * (D * 2 + 0.5) + (r() - 0.5) * 0.1
      const len = 0.12 + r() * 0.32
      ink.solid(new THREE.ConeGeometry(0.035, len, 5), M(ex - s * 0.03, ey - len / 2, z, Math.PI, 0, 0), 'snow', 'ink', 40, false)
    }
  }

  /* ---------- chimney ---------- */
  const chx = 1.7, chz = -0.7
  box(ink, 0.7, 2.9, 0.7, M(chx, 5.05, chz), 'wall')
  box(ink, 0.88, 0.16, 0.88, M(chx, 6.55, chz), 'dark')
  box(ink, 0.82, 0.16, 0.82, M(chx, 6.7, chz), 'snow')
  for (let y = 4.95, row = 0; y < 6.4; y += 0.2, row++) {
    seg(ink, M(), [chx - 0.35, y, chz + 0.352], [chx + 0.35, y, chz + 0.352], 'faint')
    seg(ink, M(), [chx + 0.352, y, chz - 0.35], [chx + 0.352, y, chz + 0.35], 'faint')
    for (let k = 0; k < 3; k++) {
      const off = (k + (row % 2 ? 0.5 : 0)) * 0.233 - 0.233
      if (Math.abs(off) < 0.34) seg(ink, M(), [chx + off, y, chz + 0.352], [chx + off, y + 0.2, chz + 0.352], 'faint')
    }
  }
  const smokeBase = V(chx, 6.95, chz)

  /* ---------- fairy lights along the gable and eaves ---------- */
  const fairy: FairySet = { pos: [], cols: [], phases: [] }
  const palette = [new THREE.Color(pal.gold), new THREE.Color(pal.accent), new THREE.Color(pal.glow)]
  const addLight = (p: THREE.Vector3) => {
    const i = fairy.phases.length
    const cc = palette[i % 3]
    fairy.pos.push(p.x, p.y, p.z)
    fairy.cols.push(cc.r, cc.g, cc.b)
    fairy.phases.push(r())
  }
  const wire = (pts: THREE.Vector3[]) => ink.polyline(pts, 'faint', false, false)
  for (const s of [-1, 1]) {
    const ux = (s * W) / Ls, uy = -(R - H) / Ls
    const nx = s * -uy, ny = s * ux
    const z = D + 0.37
    const pts: THREE.Vector3[] = []
    for (let d = 0.25; d <= Ls + 0.38; d += 0.21) {
      const droop = 0.08 * Math.sin(Math.PI * ((d / 0.84) % 1))
      pts.push(V(ux * d - nx * 0.07, R + uy * d - ny * 0.07 - droop, z))
    }
    pts.forEach(addLight)
    wire(pts)
    const ex = s * (W + (W / Ls) * 0.4) , ey = H - ((R - H) / Ls) * 0.4 - 0.1
    const side: THREE.Vector3[] = []
    for (let zz = D + 0.3; zz >= -D - 0.3; zz -= 0.22) {
      const droop = 0.08 * Math.sin(Math.PI * (((D + 0.3 - zz) / 0.88) % 1))
      side.push(V(ex + s * 0.02, ey - droop, zz))
    }
    side.forEach(addLight)
    wire(side)
  }

  /* ---------- trees ---------- */
  const trees: [number, number, number, number][] = [
    [5.7, -0.9, 6.6, 1.9], [8.1, 1.9, 4.4, 1.45], [4.9, 3.7, 2.3, 0.85], [10.6, -3.6, 7.6, 2.1], [8.4, -6.8, 5.6, 1.7],
    [-0.3, -8.8, 7.4, 2.1], [2.0, -7.6, 6.2, 1.8], [-4.5, -3.8, 5.0, 1.55], [12.8, 1.2, 3.4, 1.15], [5.6, -10.5, 7.8, 2.2],
  ]
  for (const [x, z, h, rad] of trees) pine(ink, r, x, groundH(x, z), z, h, rad)
  // distant forest (no snow tips, cheaper), only right of the cottage to keep the left calm
  for (let i = 0; i < 26; i++) {
    const x = -2 + r() * 46, z = -18 - r() * 22
    const h = 4 + r() * 5
    pine(ink, r, x, groundH(x, z) - 0.2, z, h, h * 0.28, { tiers: 3, snow: false, trunk: false })
  }

  /* ---------- fence ---------- */
  const fence = (path: [number, number][]) => {
    for (let i = 0; i < path.length - 1; i++) {
      const [x0, z0] = path[i], [x1, z1] = path[i + 1]
      const len = Math.hypot(x1 - x0, z1 - z0)
      const ang = Math.atan2(-(z1 - z0), x1 - x0)
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2
      box(ink, 0.13, 1.05, 0.13, M(x0, 0.5, z0), 'wood')
      if (i === path.length - 2) box(ink, 0.13, 1.05, 0.13, M(x1, 0.5, z1), 'wood')
      box(ink, len, 0.07, 0.05, M(mx, 0.35, mz, 0, ang, 0), 'wood', 'ink', false)
      box(ink, len, 0.07, 0.05, M(mx, 0.72, mz, 0, ang, 0), 'wood', 'ink', false)
      box(ink, len, 0.06, 0.09, M(mx, 0.79, mz, 0, ang, 0), 'snow', 'faint', false)
      const n = Math.floor(len / 0.3)
      for (let k = 1; k < n; k++) {
        const t = k / n
        const px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t
        box(ink, 0.07, 0.86, 0.035, M(px, 0.43, pz, 0, ang, 0), 'wood', 'ink', false)
      }
    }
  }
  fence([[3.5, 4.7], [5.3, 5.0], [7.1, 4.6], [8.8, 3.7]])
  fence([[-1.4, 4.8], [-2.9, 4.65], [-4.1, 4.1]])

  /* ---------- the door (in its own builder, hinge at origin) ---------- */
  {
    const dw = DOOR.halfW * 2 - 0.02, dh = DOOR.h - 0.02
    box(doorInk, dw, dh, 0.07, M(dw / 2, dh / 2, -0.03), 'red')
    for (const x of [0.27, 0.54, 0.81]) seg(doorInk, M(), [x, 0.05, 0.008], [x, dh - 0.05, 0.008], 'faint')
    seg(doorInk, M(), [0.06, 0.38, 0.01], [dw - 0.06, 0.38, 0.01], 'faint')
    seg(doorInk, M(), [0.06, 1.72, 0.01], [dw - 0.06, 1.72, 0.01], 'faint')
    seg(doorInk, M(), [0.08, 0.42, 0.01], [dw - 0.08, 1.68, 0.01], 'faint')
    doorInk.solid(new THREE.IcosahedronGeometry(0.045, 0), M(0.94, 1.02, 0.03), 'gold', 'gold', 20, false)
    const wm = M(dw / 2, 1.48, 0.012)
    doorInk.solid(new THREE.RingGeometry(0.12, 0.2, 22), wm, 'green', 'none')
    doorInk.circle(0.2, at(wm, 0, 0, 0.004), 'gold')
    doorInk.circle(0.12, at(wm, 0, 0, 0.004), 'gold')
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.4
      doorInk.circle(0.022, at(wm, Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.006), 'accent', 8, false)
    }
    const bow: THREE.Vector3[] = [V(0, -0.17, 0.02), V(-0.09, -0.12, 0.02), V(-0.09, -0.22, 0.02), V(0, -0.17, 0.02), V(0.09, -0.12, 0.02), V(0.09, -0.22, 0.02), V(0, -0.17, 0.02)]
    doorInk.polyline(bow.map(p => p.applyMatrix4(wm)), 'accent', false, false)
  }

  return { glow: c.glow, halos: c.halos, groundGlow: c.groundGlow, fairy, smokeBase, lantern }
}
