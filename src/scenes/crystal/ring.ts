import * as THREE from 'three'

/**
 * The curved word ring: phrases + a small snowflake glyph, drawn into canvas
 * textures and mapped onto arcs of one open cylinder seen from just outside:
 * the near arc reads left-to-right in front of the crystals, the far arc is the
 * same band seen through from behind (mirrored, dimmer) behind them.
 * Each phrase is its own arc + texture so text stays sharp without a giant atlas.
 */

export type RingFont = {
  family: string
  weight: string
  /** horizontal squeeze applied to fake a condensed cut on wide fonts */
  squeeze: number
  /** cap height / font size */
  capRatio: number
}

const CANDIDATES: Array<[string, string]> = [
  ['Anton', '400'],
  ['Impact', '400'],
  ['Haettenschweiler', '400'],
  ['Bebas Neue', '400'],
  ['Oswald', '700'],
  ['Arial Narrow', '700'],
  ['Arial Black', '900'],
  ['Helvetica Neue', '900'],
  ['Arial', '900'],
]

function scratchCtx(): CanvasRenderingContext2D {
  const c = document.createElement('canvas')
  c.width = c.height = 8
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2d canvas unavailable')
  return ctx
}

function familyAvailable(ctx: CanvasRenderingContext2D, family: string, weight: string): boolean {
  const sample = 'WMIHGAOSQ0123'
  for (const base of ['monospace', 'serif']) {
    ctx.font = `${weight} 72px ${base}`
    const w0 = ctx.measureText(sample).width
    ctx.font = `${weight} 72px "${family}", ${base}`
    const w1 = ctx.measureText(sample).width
    if (Math.abs(w0 - w1) > 0.5) return true
  }
  return false
}

function antonDeclared(): boolean {
  let found = false
  document.fonts.forEach((f) => {
    if (f.family.replace(/["']/g, '').trim().toLowerCase() === 'anton') found = true
  })
  return found
}

/** Pick the heaviest condensed face that is actually usable right now. */
export function detectRingFont(): RingFont {
  const ctx = scratchCtx()
  let family = 'sans-serif'
  let weight = '900'
  for (const [f, w] of CANDIDATES) {
    if (f === 'Anton' && !antonDeclared()) continue
    if (familyAvailable(ctx, f, w)) {
      family = f
      weight = w
      break
    }
  }
  const css = family === 'sans-serif' ? 'sans-serif' : `"${family}", sans-serif`
  ctx.font = `${weight} 100px ${css}`
  const ratio = ctx.measureText('ABCDEFGHIJKLMNOPQRSTUVWXYZ').width / 26 / 100
  const squeeze = Math.min(1, Math.max(0.6, 0.53 / ratio))
  const capRatio = ctx.measureText('H').actualBoundingBoxAscent / 100 || 0.72
  return { family: css, weight, squeeze, capRatio }
}

/** Resolves once fonts are ready; loads Anton first if the document declares it. */
export async function resolveRingFont(): Promise<RingFont> {
  try {
    if (antonDeclared()) await document.fonts.load('400 64px "Anton"')
    await document.fonts.ready
  } catch {
    /* font loading is best-effort */
  }
  return detectRingFont()
}

function drawGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, lw: number) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 3
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    ctx.moveTo(0, 0)
    ctx.lineTo(dx * r, dy * r)
    // little V branch two thirds out
    const bx = dx * r * 0.58
    const by = dy * r * 0.58
    for (const s of [-1, 1]) {
      const b = a + s * 0.75
      ctx.moveTo(bx, by)
      ctx.lineTo(bx + Math.cos(b) * r * 0.34, by + Math.sin(b) * r * 0.34)
    }
  }
  ctx.stroke()
  ctx.restore()
}

type Segment = { canvas: HTMLCanvasElement; aspect: number }

function drawSegment(text: string, font: RingFont, hc: number, maxW: number): Segment {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2d canvas unavailable')
  const capPx = hc * 0.8
  const fontPx = capPx / font.capRatio
  const fontCss = `${font.weight} ${fontPx.toFixed(1)}px ${font.family}`
  ctx.font = fontCss
  const tw = ctx.measureText(text).width * font.squeeze
  const gap = hc * 0.36
  const glyphW = hc * 0.62
  const logicalW = tw + gap * 2 + glyphW
  const sx = logicalW > maxW ? maxW / logicalW : 1
  canvas.width = Math.ceil(logicalW * sx)
  canvas.height = hc
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  ctx.font = fontCss
  const baseline = hc / 2 + capPx / 2
  ctx.save()
  ctx.translate((gap / 2) * sx, 0)
  ctx.scale(sx * font.squeeze, 1)
  ctx.fillText(text, 0, baseline)
  ctx.restore()
  const gx = (gap / 2 + tw + gap + glyphW / 2) * sx
  drawGlyph(ctx, gx, hc / 2, hc * 0.3, hc * 0.07)
  return { canvas, aspect: logicalW / hc }
}

const vert = /* glsl */ `
varying vec2 vUv;
varying float vDepth;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`

const frag = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uNear;
uniform float uFar;
uniform float uFarAlpha;
uniform float uInnerAlpha;
varying vec2 vUv;
varying float vDepth;
void main() {
  float m = texture2D(uMap, vUv).a;
  float depthK = mix(1.0, uFarAlpha, smoothstep(uNear, uFar, vDepth));
  // outward face = near arc, full strength; inward face = far arc seen through the band
  float face = gl_FrontFacing ? 1.0 : uInnerAlpha;
  float a = m * depthK * face * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}
`

export type RingParams = {
  radius: number
  /** wished-for band height; adjusted so whole phrases tile the circumference */
  targetHeight: number
  texHeight: number
  words: string[]
  font: RingFont
  color: THREE.Color
  anisotropy: number
  maxTexWidth: number
  radialDetail: number
}

export type RingUniforms = {
  uColor: { value: THREE.Color }
  uOpacity: { value: number }
  uNear: { value: number }
  uFar: { value: number }
  uFarAlpha: { value: number }
  uInnerAlpha: { value: number }
}

export type RingHandle = {
  group: THREE.Group
  height: number
  /** arc (radians) of the first phrase incl. its glyph */
  firstArc: number
  uniforms: RingUniforms
  dispose(): void
}

export function createRing(p: RingParams): RingHandle {
  const words = p.words.map((w) => w.trim().toUpperCase()).filter(Boolean)
  if (!words.length) words.push('MERRY CHRISTMAS')
  const segs = words.map((w) => drawSegment(w, p.font, p.texHeight, p.maxTexWidth))
  const sum = segs.reduce((s, g) => s + g.aspect, 0)
  const C = Math.PI * 2 * p.radius
  let reps = Math.max(1, Math.round(C / (p.targetHeight * sum)))
  let H = C / (reps * sum)
  if (H > p.targetHeight * 1.45) {
    reps += 1
    H = C / (reps * sum)
  }

  const uniforms: RingUniforms = {
    uColor: { value: p.color },
    uOpacity: { value: 0 },
    uNear: { value: 7 },
    uFar: { value: 17 },
    uFarAlpha: { value: 0.8 },
    uInnerAlpha: { value: 0.35 },
  }

  const group = new THREE.Group()
  const textures: THREE.Texture[] = []
  const materials: THREE.Material[] = []
  const geometries: THREE.BufferGeometry[] = []
  const arcs: number[] = []

  segs.forEach((s) => {
    const tex = new THREE.CanvasTexture(s.canvas)
    tex.colorSpace = THREE.NoColorSpace
    tex.anisotropy = p.anisotropy
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.magFilter = THREE.LinearFilter
    tex.generateMipmaps = true
    textures.push(tex)
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMap: { value: tex } },
      vertexShader: vert,
      fragmentShader: frag,
      side: THREE.DoubleSide,
      // Kept in the OPAQUE list on purpose so transmissive crystals refract it,
      // but blended as premultiplied alpha.
      transparent: false,
      depthWrite: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    })
    materials.push(mat)
    const arc = (s.aspect * H) / p.radius
    arcs.push(arc)
    const radial = Math.max(8, Math.ceil((arc / (Math.PI * 2)) * p.radialDetail))
    geometries.push(new THREE.CylinderGeometry(p.radius, p.radius, H, radial, 1, true, 0, arc))
  })

  // Seen from outside, reading order runs toward increasing theta.
  let theta = 0
  for (let r = 0; r < reps; r++) {
    segs.forEach((_, i) => {
      const mesh = new THREE.Mesh(geometries[i], materials[i])
      mesh.rotation.y = theta
      mesh.frustumCulled = false
      group.add(mesh)
      theta += arcs[i]
    })
  }

  return {
    group,
    height: H,
    firstArc: arcs[0],
    uniforms,
    dispose() {
      group.removeFromParent()
      textures.forEach((t) => t.dispose())
      materials.forEach((m) => m.dispose())
      geometries.forEach((g) => g.dispose())
    },
  }
}
