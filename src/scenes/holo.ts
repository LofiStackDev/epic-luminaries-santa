import * as THREE from 'three'
import type { Palette } from '../theme'

/*
 * Particle hologram of a luminary (ported from the Epic Luminaries site).
 * Each portrait is sampled into ~24k points (brightness becomes depth relief),
 * and switching luminaries flies every particle from the old face to the new one.
 * A scan band sweeps the face, a "voice" level ripples it, and the pointer tilts it.
 */

const RES = 168
const HEAD = 3.3
const CDN = 'https://res.cloudinary.com/dqomhqbxu/image/upload'
const portrait = (img: string, w: number) => `${CDN}/w_${w},h_${w},c_fill,g_face,f_auto,q_auto/${img}.png`

type Cloud = { pos: Float32Array; col: Float32Array }

export type Holo = {
  morph(img: string): void
  /** 0..1 voice energy (ripples the face) */
  setLevel(l: number): void
  setActive(on: boolean): void
  dispose(): void
}

const vert = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aFromC;
  attribute vec3 aToC;
  attribute vec3 aDir;
  attribute float aRand;
  uniform float uProgress;
  uniform float uTime;
  uniform float uLevel;
  uniform float uScan;
  uniform float uSize;
  varying vec3 vColor;
  float ease(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
  void main() {
    float p = ease(clamp(uProgress * 1.55 - aRand * 0.55, 0.0, 1.0));
    vec3 pos = mix(aFrom, position, p);
    pos += aDir * sin(p * 3.14159) * (0.5 + aRand * 1.1);
    pos += aDir * 0.014 * sin(uTime * 1.4 + aRand * 50.0);
    float r = length(pos.xy);
    pos.z += sin(r * 9.0 - uTime * 7.0) * uLevel * 0.16;
    float scan = smoothstep(0.11, 0.0, abs(pos.y - uScan));
    vColor = mix(aFromC, aToC, p) * (1.0 + scan * 2.2 + uLevel * 0.7);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = uSize * (1.0 + scan * 0.9) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`
const frag = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vColor * a, a * 0.9);
  }
`

/* White tint: pure light. Colour is added to the page and alpha stays low (only the brightest points hold a little
   body), so dim particles never darken the panel behind them. Used with premultipliedAlpha (ONE, ONE blending). */
const fragLight = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.0, d);
    vec3 c = vColor * a;
    gl_FragColor = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)) * 0.35);
  }
`

export type HoloOptions = {
  palette: Palette
  tier: 'low' | 'mid' | 'high'
  reducedMotion: boolean
  /** opt-in: 'white' draws the face in white / warm-white light (version 3, on a green panel). Default is the palette's gold. */
  tint?: 'gold' | 'white'
  /** opt-in: how much of the stage the head fills (default 0.86). */
  fill?: number
}

/* the white tint: white highlights, warm-white mids and pale mint-grey shadows */
const WHITE = { mid: '#f4efe6', hi: '#ffffff', shadow: '#8fa89a', ring: '#e9f5ee', dust: '#f4efe6', start: [0.42, 0.46, 0.44] as const }

export function createHolo(host: HTMLElement, opts: HoloOptions): Holo {
  const N = opts.tier === 'low' ? 14000 : 24000
  const white = opts.tint === 'white'
  const GOLD = new THREE.Color(white ? WHITE.mid : opts.palette.orb.rim)
  const GOLD_HI = new THREE.Color(white ? WHITE.hi : opts.palette.orb.hi)
  const UMBER = white ? new THREE.Color(WHITE.shadow) : new THREE.Color('#3a2408').lerp(GOLD, 0.35)
  // additive white on green saturates fast, so the white face is drawn a little dimmer with a steeper falloff
  const bright = (lum: number) => (white ? 0.14 + Math.pow(lum, 1.25) * 0.9 : 0.35 + lum * 0.85)
  const cache = new Map<string, Promise<Cloud>>()

  const sample = (img: string): Promise<Cloud> => {
    if (cache.has(img)) return cache.get(img)!
    const p = (async () => {
      const el = new Image()
      el.crossOrigin = 'anonymous'
      el.src = portrait(img, RES)
      await el.decode()
      const c = document.createElement('canvas')
      c.width = c.height = RES
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(el, 0, 0, RES, RES)
      const d = g.getImageData(0, 0, RES, RES).data
      const cand: number[] = []
      for (let y = 0; y < RES; y++) {
        for (let x = 0; x < RES; x++) {
          const i = (y * RES + x) * 4
          const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255
          const nx = (x / RES) * 2 - 1
          const ny = 1 - (y / RES) * 2
          const rad = Math.hypot(nx * 1.05, ny * 0.95)
          if (rad > 1) continue
          const mask = Math.min(1, Math.max(0, (1 - rad) / 0.32))
          const w = Math.pow(lum, 0.9) * mask
          if (w < 0.08) continue
          cand.push(nx, ny, lum, w)
        }
      }
      const pos = new Float32Array(N * 3)
      const col = new Float32Array(N * 3)
      const count = cand.length / 4
      const tmp = new THREE.Color()
      const half = HEAD / 2
      for (let k = 0; k < N; k++) {
        let j = 0
        for (let tries = 0; tries < 12; tries++) {
          j = Math.floor(Math.random() * count)
          if (Math.random() < cand[j * 4 + 3] * 1.15) break
        }
        const nx = cand[j * 4]
        const ny = cand[j * 4 + 1]
        const lum = cand[j * 4 + 2]
        pos[k * 3] = (nx + (Math.random() - 0.5) * (2 / RES)) * half
        pos[k * 3 + 1] = (ny + (Math.random() - 0.5) * (2 / RES)) * half
        pos[k * 3 + 2] = (lum - 0.45) * 0.75 + (Math.random() - 0.5) * 0.04
        if (lum > 0.62) tmp.copy(GOLD).lerp(GOLD_HI, (lum - 0.62) / 0.38)
        else tmp.copy(UMBER).lerp(GOLD, lum / 0.62)
        const b = bright(lum)
        col[k * 3] = tmp.r * b
        col[k * 3 + 1] = tmp.g * b
        col[k * 3 + 2] = tmp.b * b
      }
      return { pos, col }
    })()
    cache.set(img, p)
    return p
  }

  const noop: Holo = { morph() {}, setLevel() {}, setActive() {}, dispose() {} }
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' })
  } catch {
    host.classList.add('holo-fallback')
    return noop
  }
  const dpr = Math.min(window.devicePixelRatio || 1, opts.tier === 'low' ? 1 : opts.tier === 'mid' ? 1.25 : 1.75)
  renderer.setPixelRatio(dpr)
  renderer.setClearColor(0x000000, 0)
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
  camera.position.set(0, 0, 9)
  const rig = new THREE.Group()
  scene.add(rig)
  const head = new THREE.Group()
  rig.add(head)

  const geo = new THREE.BufferGeometry()
  const to = new Float32Array(N * 3)
  const from = new Float32Array(N * 3)
  const toC = new Float32Array(N * 3)
  const fromC = new Float32Array(N * 3)
  const dir = new Float32Array(N * 3)
  const rand = new Float32Array(N)
  const v = new THREE.Vector3()
  for (let i = 0; i < N; i++) {
    v.randomDirection()
    dir.set([v.x, v.y, v.z], i * 3)
    rand[i] = Math.random()
    const r = 3 + Math.random() * 4
    from.set([v.x * r, v.y * r * 0.7, v.z * r - 1], i * 3)
    if (white) fromC.set(WHITE.start, i * 3)
    else fromC.set([0.5, 0.36, 0.12], i * 3)
  }
  geo.setAttribute('position', new THREE.BufferAttribute(to, 3))
  geo.setAttribute('aFrom', new THREE.BufferAttribute(from, 3))
  geo.setAttribute('aToC', new THREE.BufferAttribute(toC, 3))
  geo.setAttribute('aFromC', new THREE.BufferAttribute(fromC, 3))
  geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3))
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1))
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10)
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: white ? fragLight : frag,
    premultipliedAlpha: white,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uProgress: { value: 0 }, uTime: { value: 0 }, uLevel: { value: 0 }, uScan: { value: 2 }, uSize: { value: (white ? 19 : 22) * dpr } },
  })
  head.add(new THREE.Points(geo, mat))

  const ringMat = new THREE.LineBasicMaterial({ color: white ? WHITE.ring : GOLD, transparent: true, opacity: white ? 0.18 : 0.22, blending: THREE.AdditiveBlending })
  const RADII = [2.15, 2.45, 2.8]
  const rings = (
    [
      [2.15, 1.25, 0.2],
      [2.45, 1.45, -0.35],
      [2.8, 1.32, 0.6],
    ] as const
  ).map(([r, tilt, yaw]) => {
    const pts = Array.from({ length: 160 }, (_, i) => {
      const a = (i / 160) * Math.PI * 2
      return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)
    })
    const loop = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), ringMat)
    loop.rotation.set(tilt, yaw, 0)
    rig.add(loop)
    return loop
  })
  const satGeo = new THREE.BufferGeometry()
  const sats = new Float32Array(9)
  satGeo.setAttribute('position', new THREE.BufferAttribute(sats, 3))
  rig.add(new THREE.Points(satGeo, new THREE.PointsMaterial({ color: white ? 0xffffff : 0xfff1c4, size: 0.09, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })))

  const dustGeo = new THREE.BufferGeometry()
  const dust = new Float32Array(700 * 3)
  for (let i = 0; i < 700; i++) dust.set([(Math.random() - 0.5) * 16, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 8 - 2], i * 3)
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3))
  const dustPts = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: white ? WHITE.dust : GOLD, size: 0.022, transparent: true, opacity: white ? 0.45 : 0.55, blending: THREE.AdditiveBlending, depthWrite: false }))
  scene.add(dustPts)

  const layout = () => {
    const W = host.clientWidth
    const H = host.clientHeight
    if (!W || !H) return
    renderer.setSize(W, H, false)
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z
    const viewW = viewH * camera.aspect
    rig.position.set(0, viewH * 0.02, 0)
    const fill = opts.fill ?? 0.86
    rig.scale.setScalar(Math.min(viewH * fill, viewW * fill) / (HEAD * 1.3))
  }
  const ro = new ResizeObserver(layout)
  ro.observe(host)
  layout()

  const still = opts.reducedMotion
  let progress = 0
  let target = 0
  let current = ''
  let loaded = false
  let level = 0
  let active = true
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute
  const fromAttr = geo.getAttribute('aFrom') as THREE.BufferAttribute
  const toCAttr = geo.getAttribute('aToC') as THREE.BufferAttribute
  const fromCAttr = geo.getAttribute('aFromC') as THREE.BufferAttribute

  const mouse = new THREE.Vector2()
  const onMove = (e: PointerEvent) => mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1)
  window.addEventListener('pointermove', onMove, { passive: true })

  const clock = new THREE.Clock()
  let raf = 0
  const frame = () => {
    raf = requestAnimationFrame(frame)
    if (!active || document.hidden) return
    const dt = Math.min(clock.getDelta(), 0.05)
    const t = clock.elapsedTime
    if (progress < target) progress = Math.min(target, progress + dt / 2.1)
    mat.uniforms.uProgress.value = progress
    mat.uniforms.uTime.value = still ? 0 : t
    mat.uniforms.uLevel.value += (level - mat.uniforms.uLevel.value) * 0.1
    mat.uniforms.uScan.value = still ? 9 : 1.9 - ((t * 0.42) % 1) * 3.8
    if (!still) {
      head.rotation.y += (mouse.x * 0.42 + Math.sin(t * 0.3) * 0.08 - head.rotation.y) * 0.05
      head.rotation.x += (mouse.y * 0.22 - head.rotation.x) * 0.05
      rings.forEach((r, i) => {
        r.rotation.y += dt * (0.08 + i * 0.05) * (i % 2 ? -1 : 1)
        const a = t * (0.5 + i * 0.22) + i * 2
        v.set(Math.cos(a) * RADII[i], 0, Math.sin(a) * RADII[i]).applyEuler(r.rotation)
        sats.set([v.x, v.y, v.z], i * 3)
      })
      satGeo.getAttribute('position').needsUpdate = true
      dustPts.rotation.y = t * 0.015
    }
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    morph(img) {
      if (img === current) return
      current = img
      sample(img)
        .then((cloud) => {
          if (img !== current) return
          if (loaded) {
            from.set(to)
            fromC.set(toC)
          }
          to.set(cloud.pos)
          toC.set(cloud.col)
          posAttr.needsUpdate = fromAttr.needsUpdate = toCAttr.needsUpdate = fromCAttr.needsUpdate = true
          progress = still ? 1 : 0
          target = 1
          loaded = true
        })
        .catch(() => host.classList.add('holo-fallback'))
    },
    setLevel(l) {
      level = l
    },
    setActive(on) {
      active = on
      if (on) clock.getDelta()
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      geo.dispose()
      mat.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
