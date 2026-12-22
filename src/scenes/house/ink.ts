/**
 * "Ink drawing in 3D" toolkit.
 * Every solid becomes: a faint fill (vertex-coloured, merged into one mesh per builder)
 * + crisp edge strokes (one fat-line LineSegments2 per builder)
 * + a hairline "sketch" pass (jittered, slightly overshooting copies of the strokes).
 * All colours are derived from the theme Palette.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import type { Palette } from '../../theme'

export type Rng = () => number
export function makeRng(seed: number): Rng {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type FillKind = 'base' | 'ground' | 'wall' | 'snow' | 'dark' | 'void' | 'warm' | 'wood' | 'red' | 'gold' | 'green' | 'cream'
export type StrokeKind = 'ink' | 'faint' | 'accent' | 'gold' | 'dark'
export type LineKind = StrokeKind | 'none'

export type Swatches = { fill: Record<FillKind, THREE.Color>; line: Record<StrokeKind, THREE.Color> }

const col = (hex: string) => new THREE.Color(hex)
const _ca = { r: 0, g: 0, b: 0 }, _cb = { r: 0, g: 0, b: 0 }
/** perceptual (sRGB-space) mix, so small factors stay small */
export const mix = (a: THREE.Color, b: THREE.Color, t: number) => {
  a.getRGB(_ca, THREE.SRGBColorSpace)
  b.getRGB(_cb, THREE.SRGBColorSpace)
  return new THREE.Color().setRGB(_ca.r + (_cb.r - _ca.r) * t, _ca.g + (_cb.g - _ca.g) * t, _ca.b + (_cb.b - _ca.b) * t, THREE.SRGBColorSpace)
}

export function makeSwatches(p: Palette, inside: boolean): Swatches {
  const fill = col(p.fill), bg = col(p.bg), line = col(p.line), snow = col(p.snow)
  const glow = col(p.glow), accent = col(p.accent), gold = col(p.gold)
  if (!inside) {
    return {
      fill: {
        base: fill.clone(),
        ground: mix(fill, snow, 0.075),
        wall: mix(fill, line, 0.045),
        snow: mix(fill, snow, 0.16),
        dark: mix(fill, bg, 0.6),
        void: bg.clone().multiplyScalar(0.55),
        warm: mix(fill, glow, 0.2),
        wood: mix(fill, gold, 0.12),
        red: mix(fill, accent, 0.5),
        gold: mix(fill, gold, 0.45),
        green: mix(fill, bg, 0.15),
        cream: mix(fill, snow, 0.4),
      },
      line: {
        ink: mix(fill, line, 0.9),
        faint: mix(fill, line, 0.3),
        accent: mix(accent, line, 0.15),
        gold: gold.clone(),
        dark: mix(bg, fill, 0.25),
      },
    }
  }
  // interior: warmer, lower contrast (fills are lit by Lambert + firelight)
  const warmLine = mix(line, glow, 0.3)
  return {
    fill: {
      base: mix(fill, glow, 0.08),
      ground: mix(fill, snow, 0.1),
      wall: mix(fill, glow, 0.14),
      snow: mix(fill, snow, 0.45),
      dark: mix(fill, bg, 0.45),
      void: bg.clone().multiplyScalar(0.35),
      warm: mix(fill, glow, 0.22),
      wood: mix(fill, gold, 0.26),
      red: mix(fill, accent, 0.62),
      gold: mix(fill, gold, 0.6),
      green: mix(fill, line, 0.05),
      cream: mix(fill, snow, 0.55),
    },
    line: {
      ink: mix(fill, warmLine, 0.58),
      faint: mix(fill, warmLine, 0.22),
      accent: mix(accent, warmLine, 0.2),
      gold: mix(fill, gold, 0.85),
      dark: mix(bg, fill, 0.3),
    },
  }
}

const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
/** compose a transform: position, euler rotation (XYZ), scale */
export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz))
}

type InkOpts = { bake: boolean; jitter: number; overshoot: number; light: THREE.Vector3 }

export class InkBuilder {
  private fills: THREE.BufferGeometry[] = []
  private seg: number[] = []
  private segCol: number[] = []
  private sk: number[] = []
  private skCol: number[] = []
  private readonly sw: Swatches
  private readonly r: Rng
  private readonly o: InkOpts

  constructor(sw: Swatches, r: Rng, o: InkOpts) {
    this.sw = sw
    this.r = r
    this.o = o
  }

  get swatches() { return this.sw }

  /** add a solid: fill (or null) + feature edges. The input geometry is consumed (disposed). */
  solid(geo: THREE.BufferGeometry, m: THREE.Matrix4, fill: FillKind | null, line: LineKind = 'ink', threshold = 20, sketch = true): this {
    if (fill) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone()
      if (!g.getAttribute('normal')) g.computeVertexNormals()
      g.applyMatrix4(m)
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
      g.morphAttributes = {}
      g.clearGroups()
      const n = g.getAttribute('normal')
      const c = new Float32Array(n.count * 3)
      const base = this.sw.fill[fill]
      const L = this.o.light
      for (let i = 0; i < n.count; i++) {
        const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i)
        const d = Math.max(0, nx * L.x + ny * L.y + nz * L.z)
        const shade = this.o.bake ? 0.74 + 0.36 * d + 0.08 * ny : 1
        c[i * 3] = base.r * shade
        c[i * 3 + 1] = base.g * shade
        c[i * 3 + 2] = base.b * shade
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3))
      this.fills.push(g)
    }
    if (line !== 'none') {
      const e = new THREE.EdgesGeometry(geo, threshold)
      e.applyMatrix4(m)
      this.pushSegs(e.getAttribute('position').array, line, sketch)
      e.dispose()
    }
    geo.dispose()
    return this
  }

  /** a polyline through points */
  polyline(pts: THREE.Vector3[], kind: StrokeKind, closed = false, sketch = true): this {
    const a: number[] = []
    const n = pts.length
    const last = closed ? n : n - 1
    for (let i = 0; i < last; i++) {
      const p = pts[i], q = pts[(i + 1) % n]
      a.push(p.x, p.y, p.z, q.x, q.y, q.z)
    }
    this.pushSegs(a, kind, sketch)
    return this
  }

  /** raw segments [x1,y1,z1,x2,y2,z2,...] already in builder space */
  segments(a: ArrayLike<number>, kind: StrokeKind, sketch = false): this {
    this.pushSegs(a, kind, sketch)
    return this
  }

  /** circle polyline in the XY plane of matrix m */
  circle(radius: number, m: THREE.Matrix4, kind: StrokeKind, steps = 28, sketch = true): this {
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2
      pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0).applyMatrix4(m))
    }
    return this.polyline(pts, kind, true, sketch)
  }

  private pushSegs(a: ArrayLike<number>, kind: StrokeKind, sketch: boolean) {
    const c = this.sw.line[kind]
    const r = this.r
    const j = this.o.jitter
    for (let i = 0; i + 5 < a.length; i += 6) {
      const x1 = a[i], y1 = a[i + 1], z1 = a[i + 2], x2 = a[i + 3], y2 = a[i + 4], z2 = a[i + 5]
      this.seg.push(x1, y1, z1, x2, y2, z2)
      this.segCol.push(c.r, c.g, c.b, c.r, c.g, c.b)
      if (sketch && j > 0) {
        const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1
        const len = Math.hypot(dx, dy, dz) || 1
        const ext = Math.min(this.o.overshoot * len, 0.09)
        const e1 = ext * (0.2 + 0.8 * r()), e2 = ext * (0.2 + 0.8 * r())
        const ux = dx / len, uy = dy / len, uz = dz / len
        this.sk.push(
          x1 - ux * e1 + (r() - 0.5) * j, y1 - uy * e1 + (r() - 0.5) * j, z1 - uz * e1 + (r() - 0.5) * j,
          x2 + ux * e2 + (r() - 0.5) * j, y2 + uy * e2 + (r() - 0.5) * j, z2 + uz * e2 + (r() - 0.5) * j,
        )
        this.skCol.push(c.r, c.g, c.b, c.r, c.g, c.b)
      }
    }
  }

  buildFill(mat: THREE.Material): THREE.Mesh | null {
    if (!this.fills.length) return null
    const g = mergeGeometries(this.fills, false)
    for (const f of this.fills) f.dispose()
    this.fills = []
    if (!g) return null
    g.computeBoundingSphere()
    return new THREE.Mesh(g, mat)
  }

  buildLines(lineMat: LineMaterial, sketchMat: THREE.LineBasicMaterial): THREE.Object3D[] {
    const out: THREE.Object3D[] = []
    if (this.seg.length) {
      const g = new LineSegmentsGeometry()
      g.setPositions(new Float32Array(this.seg))
      g.setColors(new Float32Array(this.segCol))
      const l = new LineSegments2(g, lineMat)
      l.renderOrder = 2
      out.push(l)
    }
    if (this.sk.length) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.sk, 3))
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.skCol, 3))
      g.computeBoundingSphere()
      const l = new THREE.LineSegments(g, sketchMat)
      l.renderOrder = 2
      out.push(l)
    }
    this.seg = []; this.segCol = []; this.sk = []; this.skCol = []
    return out
  }

  /** number of stroke segments queued (for perf notes) */
  get segmentCount() { return this.seg.length / 6 }
}

export function makeLineMaterial(width: number, opacity: number): LineMaterial {
  const m = new LineMaterial({ linewidth: width, vertexColors: true, transparent: opacity < 1, opacity, worldUnits: false })
  m.fog = true
  m.depthWrite = opacity >= 1
  return m
}

export function makeSketchMaterial(opacity: number): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false, fog: true })
}

/** fill material for the exterior: unlit, baked shading in vertex colours; pushed back so strokes sit on top */
export function makeFillMaterial(lit: boolean): THREE.Material {
  const params = { vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }
  return lit ? new THREE.MeshLambertMaterial(params) : new THREE.MeshBasicMaterial(params)
}

/** soft radial alpha mask (procedural, no network) */
export function makeHaloTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  if (g) {
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.18, 'rgba(255,255,255,0.55)')
    grd.addColorStop(0.45, 'rgba(255,255,255,0.16)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, size, size)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** an ink-outlined smoke puff */
export function makePuffTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  if (g) {
    const h = size / 2
    const grd = g.createRadialGradient(h, h, 0, h, h, h * 0.9)
    grd.addColorStop(0, 'rgba(255,255,255,0.3)')
    grd.addColorStop(0.55, 'rgba(255,255,255,0.14)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, size, size)
    g.strokeStyle = 'rgba(255,255,255,0.13)'
    g.lineWidth = size * 0.018
    g.lineCap = 'round'
    g.beginPath()
    g.arc(h, h, h * 0.62, Math.PI * 0.85, Math.PI * 2.05)
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
