import * as THREE from "three";
import { portrait } from "./faces";
import { stillMotion } from "./onScreen";

// A portrait as a cloud of light. Each picture is sampled into points (bright
// parts stand out in depth), and changing the face flies every point from the
// old one to the new. A band of light sweeps over it and the pointer tilts it.

const RES = 168;
const HEAD = 3.3;
const MID = new THREE.Color("#f4efe6");
const BRIGHT = new THREE.Color("#ffffff");
const SHADOW = new THREE.Color("#8fa89a");
const RADII = [2.15, 2.45, 2.8];

type Cloud = { pos: Float32Array; col: Float32Array };

export type Holo = {
  morph(id: string): void;
  setActive(on: boolean): void;
  dispose(): void;
};

/** How much this device can draw. Core counts say little about graphics, so ask for the GPU's name. */
function deviceTier(): "low" | "mid" | "high" {
  let gpu = "";
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    if (gl && info) gpu = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)).toLowerCase();
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {} // no WebGL
  const cores = navigator.hardwareConcurrency || 4;
  if (/swiftshader|llvmpipe|softpipe|basic render/.test(gpu)) return "low";
  if (window.innerWidth < 760 || matchMedia("(pointer: coarse)").matches) return cores >= 8 && !/mali|powervr/.test(gpu) ? "mid" : "low";
  if (!gpu || /intel|iris|uhd|radeon\(tm\) graphics|radeon \d{3,4}m|vega \d+|apple|mali|adreno|powervr|graphics$/.test(gpu)) return "mid";
  return cores >= 6 ? "high" : "mid";
}

const vert = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aFromC;
  attribute vec3 aToC;
  attribute vec3 aDir;
  attribute float aRand;
  uniform float uProgress;
  uniform float uTime;
  uniform float uScan;
  uniform float uSize;
  varying vec3 vColor;
  float ease(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
  void main() {
    float p = ease(clamp(uProgress * 1.55 - aRand * 0.55, 0.0, 1.0));
    vec3 pos = mix(aFrom, position, p);
    pos += aDir * sin(p * 3.14159) * (0.5 + aRand * 1.1);
    pos += aDir * 0.014 * sin(uTime * 1.4 + aRand * 50.0);
    float scan = smoothstep(0.11, 0.0, abs(pos.y - uScan));
    vColor = mix(aFromC, aToC, p) * (1.0 + scan * 2.2);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = uSize * (1.0 + scan * 0.9) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`
// Pure light: colour is added to the panel, so faint points never darken it.
const frag = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.0, d);
    vec3 c = vColor * a;
    gl_FragColor = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)) * 0.35);
  }
`

export function createHolo(host: HTMLElement): Holo {
  const tier = deviceTier()
  const still = stillMotion()
  const N = tier === 'low' ? 14000 : 24000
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
        if (lum > 0.62) tmp.copy(MID).lerp(BRIGHT, (lum - 0.62) / 0.38)
        else tmp.copy(SHADOW).lerp(MID, lum / 0.62)
        const b = 0.14 + Math.pow(lum, 1.25) * 0.9
        col[k * 3] = tmp.r * b
        col[k * 3 + 1] = tmp.g * b
        col[k * 3 + 2] = tmp.b * b
      }
      return { pos, col }
    })()
    cache.set(img, p)
    return p
  }

    let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' })
  } catch {
    host.classList.add('holo-fallback')
    return { morph() {}, setActive() {}, dispose() {} }
  }
  const dpr = Math.min(window.devicePixelRatio || 1, tier === 'low' ? 1 : tier === 'mid' ? 1.25 : 1.75)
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
    fromC.set([0.42, 0.46, 0.44], i * 3)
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
    fragmentShader: frag,
    premultipliedAlpha: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uProgress: { value: 0 }, uTime: { value: 0 }, uScan: { value: 2 }, uSize: { value: 19 * dpr } },
  })
  head.add(new THREE.Points(geo, mat))

  const ringMat = new THREE.LineBasicMaterial({ color: 0xe9f5ee, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending })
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
  rig.add(new THREE.Points(satGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })))

  const dustGeo = new THREE.BufferGeometry()
  const dust = new Float32Array(700 * 3)
  for (let i = 0; i < 700; i++) dust.set([(Math.random() - 0.5) * 16, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 8 - 2], i * 3)
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3))
  const dustPts = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: MID, size: 0.022, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }))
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
    rig.scale.setScalar(Math.min(viewH, viewW) / (HEAD * 1.3))
  }
  const ro = new ResizeObserver(layout)
  ro.observe(host)
  layout()

  let progress = 0
  let target = 0
  let current = ''
  let loaded = false
  let active = true
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute
  const fromAttr = geo.getAttribute('aFrom') as THREE.BufferAttribute
  const toCAttr = geo.getAttribute('aToC') as THREE.BufferAttribute
  const fromCAttr = geo.getAttribute('aFromC') as THREE.BufferAttribute

  const mouse = new THREE.Vector2()
  const onMove = (e: PointerEvent) => mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1)
  window.addEventListener('pointermove', onMove, { passive: true })

  let last = performance.now()
  let t = 0
  let raf = 0
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    if (!active || document.hidden) return
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    t += dt
    if (progress < target) progress = Math.min(target, progress + dt / 2.1)
    mat.uniforms.uProgress.value = progress
    mat.uniforms.uTime.value = still ? 0 : t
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
    setActive(on) {
      active = on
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
