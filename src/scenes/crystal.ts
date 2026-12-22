import * as THREE from 'three'
import { renderScale, type Palette } from '../theme'
import { buildEnvironment } from './crystal/env'
import { createRing, detectRingFont, resolveRingFont, type RingFont, type RingHandle } from './crystal/ring'
import { buildFormation, mulberry32 } from './crystal/shards'
import { createSparkles } from './crystal/sparkles'

export type CrystalRing = {
  /** 0..1 scroll progress through the section (the page drives this from GSAP ScrollTrigger) */
  setProgress(p: number): void
  /** normalized pointer -1..1, gentle tilt */
  setPointer(x: number, y: number): void
  /** pause/resume render loop */
  setActive(on: boolean): void
  dispose(): void
}

type Tier = 'low' | 'mid' | 'high'

// ---- composition (world units) -------------------------------------------
const RING_RADIUS = 6
const RING_TARGET_H = 1.15
const RING_Y = 0
const RING_TILT_X = 0.07
const RING_TILT_Z = -0.18 // ~10 degrees
const CAM_POS = new THREE.Vector3(0, 2.4, 10.8)
const CAM_LOOK = new THREE.Vector3(0, -0.85, 0)
const BASE_FOV = 40
const FLAKE_SCALE = 1.15
const DPR_CAP: Record<Tier, number> = { low: 1, mid: 1.5, high: 1.75 }
const TEX_H: Record<Tier, number> = { low: 128, mid: 208, high: 256 }

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** frame-rate independent damping factor */
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt)

/** 0 = scattered, 1 = locked snowflake. In between 0.2..0.46, loosen 0.64..1 (not fully). */
function assembleCurve(p: number, reduced: boolean): number {
  if (reduced) return p > 0.3 && p < 0.7 ? 1 : 0
  return smooth(0.2, 0.46, p) * (1 - 0.72 * smooth(0.64, 1.0, p))
}

/** HSV saturation of a hex colour, used to decide how strong the gold rim reads. */
function saturation(hex: string): number {
  const c = new THREE.Color(hex)
  const max = Math.max(c.r, c.g, c.b)
  const min = Math.min(c.r, c.g, c.b)
  return max <= 0 ? 0 : (max - min) / max
}

export function createCrystalRing(
  canvas: HTMLCanvasElement,
  opts: { palette: Palette; tier: Tier; reducedMotion: boolean; words: string[] },
): CrystalRing {
  const { palette, tier, reducedMotion: reduced } = opts
  const words = opts.words.length ? opts.words : ['MERRY CHRISTMAS']

  // ---- renderer --------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    premultipliedAlpha: true,
    antialias: tier !== 'low',
    powerPreference: tier === 'high' ? 'high-performance' : 'default',
  })
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.transmissionResolutionScale = tier === 'high' ? 1 : 0.5
  const dprCap = DPR_CAP[tier]
  renderer.setPixelRatio(renderScale(tier, dprCap))

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 60)
  camera.position.copy(CAM_POS)
  camera.lookAt(CAM_LOOK)

  const envRT = buildEnvironment(renderer, palette)
  scene.environment = envRT.texture

  const key = new THREE.DirectionalLight(0xffffff, 1.6)
  key.position.set(3, 5, 4)
  scene.add(key)

  // Writes transparent black first, so the transmission buffer behind the glass is
  // empty (three clears it to 50% white on alpha canvases, which turns glass milky).
  const backdropGeo = new THREE.SphereGeometry(40, 16, 8)
  const backdropMat = new THREE.ShaderMaterial({
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }',
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  })
  const backdrop = new THREE.Mesh(backdropGeo, backdropMat)
  backdrop.renderOrder = -100
  backdrop.frustumCulled = false
  scene.add(backdrop)

  // root carries the pointer tilt
  const root = new THREE.Group()
  scene.add(root)

  // ---- word ring -------------------------------------------------------------
  const ringTilt = new THREE.Group()
  ringTilt.position.y = RING_Y
  ringTilt.rotation.set(RING_TILT_X, 0, RING_TILT_Z)
  root.add(ringTilt)
  const ringSpin = new THREE.Group()
  ringTilt.add(ringSpin)
  const ringColor = new THREE.Color(palette.ringText)
  const maxAniso = renderer.capabilities.getMaxAnisotropy()
  let ring: RingHandle | null = null
  let ringFontKey = ''
  let ringOpacity = 0

  const buildRing = (font: RingFont) => {
    const keyStr = `${font.family}|${font.weight}`
    if (keyStr === ringFontKey) return
    ringFontKey = keyStr
    ring?.dispose()
    ring = createRing({
      radius: RING_RADIUS,
      targetHeight: RING_TARGET_H,
      texHeight: TEX_H[tier],
      words,
      font,
      color: ringColor,
      anisotropy: Math.min(tier === 'low' ? 2 : 8, maxAniso),
      maxTexWidth: Math.min(4096, renderer.capabilities.maxTextureSize),
      radialDetail: tier === 'low' ? 96 : 192,
    })
    ring.uniforms.uOpacity.value = reduced ? 1 : ringOpacity
    ringSpin.add(ring.group)
    invalidate()
  }

  // ---- crystals --------------------------------------------------------------
  const crystals = new THREE.Group()
  root.add(crystals)
  const flakeFrame = new THREE.Object3D()
  crystals.add(flakeFrame)

  const formation = buildFormation(tier)
  const ice = new THREE.Color(palette.ice)
  const goldSat = smooth(0.2, 0.5, saturation(palette.ringText))
  const rimOpacity = 0.22 + 0.33 * goldSat

  // icy facet glow: emissive scaled by a Fresnel term so faces stay clear and edges light up
  const iceGlow = (shader: { fragmentShader: string }) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float iceF = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      totalEmissiveRadiance *= 0.03 + 0.97 * iceF * iceF;`,
    )
  }
  const shardMaterials: THREE.Material[] = []
  const makeMaterial = (thickness: number): THREE.Material => {
    let m: THREE.Material
    if (tier !== 'high') { // refraction (a second full render) only on discrete GPUs
      const sm = new THREE.MeshStandardMaterial({
        color: ice.clone().multiplyScalar(0.22),
        metalness: 0,
        roughness: 0.1,
        envMapIntensity: 2.4,
        emissive: ice,
        emissiveIntensity: 0.5,
        transparent: true,
        opacity: 0.85,
      })
      sm.onBeforeCompile = iceGlow
      m = sm
    } else {
      const pm = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0,
        roughness: 0.05,
        transmission: 1,
        thickness,
        ior: 1.31,
        attenuationColor: ice,
        attenuationDistance: 1.6,
        iridescence: 0.2,
        iridescenceIOR: 1.3,
        iridescenceThicknessMinimum: 120,
        iridescenceThicknessMaximum: 420,
        specularIntensity: 1,
        envMapIntensity: 2,
        emissive: ice,
        emissiveIntensity: 0.42,
        clearcoat: 0.4,
        clearcoatRoughness: 0.05,
        dispersion: tier === 'high' ? 0.35 : 0,
        // premultiplied composite: refracted (already premultiplied) + additive glints
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      })
      pm.onBeforeCompile = iceGlow
      m = pm
    }
    shardMaterials.push(m)
    return m
  }

  // gilded: a gold filament on every edge; storybook: a faint icy one
  const rimColor = new THREE.Color(palette.ice).lerp(new THREE.Color(palette.gold), goldSat)
  const rimMat = new THREE.LineBasicMaterial({
    color: rimColor,
    transparent: true,
    opacity: rimOpacity,
    depthWrite: false,
  })
  const edgeGeos = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>()
  formation.geometries.forEach((g) => edgeGeos.set(g, new THREE.EdgesGeometry(g, 25)))

  type Shard = {
    mesh: THREE.Mesh
    formPos: THREE.Vector3
    formQuat: THREE.Quaternion
    delay: number
    scatter: THREE.Vector3 // normalized: x,y in -1..1 of view, z world
    scatterScale: number
    scatterQuat: THREE.Quaternion
    tumbleAxis: THREE.Vector3
    tumbleSpeed: number
    swirl: THREE.Vector3
    phase: number
  }
  const rnd = mulberry32(1225)
  const matByThickness = new Map<number, THREE.Material>()
  const shards: Shard[] = formation.specs.map((s, i) => {
    let mat = matByThickness.get(s.thickness)
    if (!mat) {
      mat = makeMaterial(s.thickness)
      matByThickness.set(s.thickness, mat)
    }
    const mesh = new THREE.Mesh(s.geometry, mat)
    const edges = edgeGeos.get(s.geometry)
    if (edges) mesh.add(new THREE.LineSegments(edges, rimMat))
    crystals.add(mesh)
    const ang = i * 2.39996 + (rnd() - 0.5) * 0.4 // golden angle: even spread, no rows
    const r = 0.5 + rnd() * 0.42
    return {
      mesh,
      formPos: s.formPos,
      formQuat: s.formQuat,
      delay: s.delay,
      scatterScale: s.scatterScale,
      scatter: new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r * 0.85, -1.8 + rnd() * 3.4),
      scatterQuat: new THREE.Quaternion().setFromEuler(
        s.plate
          ? new THREE.Euler((rnd() - 0.5) * 1.3, (rnd() - 0.5) * 1.5, rnd() * 6.28)
          : new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28),
      ),
      tumbleAxis: (s.plate
        ? new THREE.Vector3((rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, 1)
        : new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)
      ).normalize(),
      tumbleSpeed: 0.12 + rnd() * 0.22,
      swirl: new THREE.Vector3(-Math.sin(ang), Math.cos(ang), 0.6 * (rnd() - 0.5)).multiplyScalar(0.9),
      phase: rnd() * Math.PI * 2,
    }
  })

  // ---- sparkles ----------------------------------------------------------------
  const sparkleColor = new THREE.Color(palette.snow).lerp(new THREE.Color(palette.gold), 0.25 * goldSat + 0.1)
  const counts: Record<Tier, [number, number]> = { low: [36, 30], mid: [70, 60], high: [110, 90] }
  const flakeSparks = createSparkles('flake', counts[tier][0], sparkleColor, 7)
  flakeFrame.add(flakeSparks.points)
  const dust = createSparkles('dust', counts[tier][1], new THREE.Color(palette.snow), 11)
  root.add(dust.points)

  // ---- state -------------------------------------------------------------------
  let pTarget = 0
  let pSmooth = 0
  let pointerX = 0
  let pointerY = 0
  let tiltX = 0
  let tiltY = 0
  let time = 0
  let flash = 0
  let lastAssembled = 0
  let compScale = 1
  let halfW = 3
  let halfH = 2
  let active = true
  let disposed = false
  let contextLost = false
  let raf = 0
  let needsFrame = true
  let firstFrame = true
  let lastT = 0
  const delta = () => {
    const now = performance.now()
    const d = lastT ? (now - lastT) / 1000 : 0
    lastT = now
    return d
  }

  const tmpV = new THREE.Vector3()
  const tmpQ = new THREE.Quaternion()
  const tmpQ2 = new THREE.Quaternion()
  const targetPos = new THREE.Vector3()
  const targetQuat = new THREE.Quaternion()
  const flakeTilt = new THREE.Quaternion()
  const flakeSpin = new THREE.Quaternion()
  const zAxis = new THREE.Vector3(0, 0, 1)
  const xAxis = new THREE.Vector3(1, 0, 0)
  const yAxis = new THREE.Vector3(0, 1, 0)

  // ---- sizing ------------------------------------------------------------------
  const sizeTarget = canvas.parentElement ?? canvas
  const resize = () => {
    const rect = sizeTarget.getBoundingClientRect()
    const w = Math.max(1, Math.round(rect.width))
    const h = Math.max(1, Math.round(rect.height))
    renderer.setPixelRatio(renderScale(tier, dprCap, w * h))
    renderer.setSize(w, h, false)
    const aspect = w / h
    camera.aspect = aspect
    // portrait: open the lens a little so the ring still sweeps, then shrink the crystals to fit
    camera.fov = aspect >= 1 ? BASE_FOV : Math.min(56, BASE_FOV + (1 - aspect) * 30)
    camera.updateProjectionMatrix()
    const dist = CAM_POS.distanceTo(CAM_LOOK)
    halfH = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    halfW = halfH * aspect
    const flakeR = formation.radius * FLAKE_SCALE
    compScale = Math.min(1, (halfW * 0.8) / flakeR, (halfH * 0.86) / flakeR)
    crystals.scale.setScalar(compScale)
    const px = renderer.getPixelRatio() * h * 0.5
    flakeSparks.uniforms.uPx.value = px
    dust.uniforms.uPx.value = px
    invalidate()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(sizeTarget)
  resize()

  // ---- frame ---------------------------------------------------------------------
  function update(dt: number) {
    if (!reduced) time += dt
    const settle = reduced || firstFrame
    pSmooth = settle ? pTarget : pSmooth + (pTarget - pSmooth) * damp(3.2, dt)
    const A = assembleCurve(pSmooth, reduced)

    if (!reduced && !firstFrame && A > 0.96 && lastAssembled <= 0.96) flash = 1
    lastAssembled = A
    flash *= Math.exp(-1.4 * dt)

    // pointer tilt
    const tx = reduced ? 0 : pointerY * 0.05
    const ty = reduced ? 0 : pointerX * 0.07
    tiltX += (tx - tiltX) * (settle ? 1 : damp(2.5, dt))
    tiltY += (ty - tiltY) * (settle ? 1 : damp(2.5, dt))
    root.rotation.set(tiltX, tiltY, 0)

    // ring: one full turn across the section + a slow drift
    const firstArc = ring ? (ring as RingHandle).firstArc : 0
    // at p=0.5 the first phrase is centred on the near arc; text travels right-to-left as you scroll
    ringSpin.rotation.y = Math.PI - firstArc / 2 - pSmooth * Math.PI * 2 - (reduced ? 0 : time * 0.012)
    if (ring) {
      ringOpacity = reduced ? 1 : ringOpacity + (1 - ringOpacity) * damp(2.2, dt)
      ;(ring as RingHandle).uniforms.uOpacity.value = ringOpacity
    }

    // flake frame: grows a touch as it locks, faces the camera, turns slowly
    const grow = 0.86 + 0.14 * A
    flakeFrame.position.set(0, 0.02, 0)
    flakeTilt.setFromAxisAngle(xAxis, -0.24 + (reduced ? 0 : Math.sin(time * 0.31) * 0.06))
    tmpQ2.setFromAxisAngle(yAxis, reduced ? 0 : Math.sin(time * 0.23) * 0.16)
    flakeSpin.setFromAxisAngle(zAxis, reduced ? 0 : time * 0.05)
    flakeFrame.quaternion.copy(flakeTilt).multiply(tmpQ2).multiply(flakeSpin)
    flakeFrame.scale.setScalar(FLAKE_SCALE * grow)
    flakeFrame.updateMatrix()

    const k = settle ? 1 : damp(4.2, dt)
    const kr = settle ? 1 : damp(3.6, dt)
    const invS = 1 / compScale
    for (const s of shards) {
      const a = smooth(s.delay * 0.4, s.delay * 0.4 + 0.6, A)
      // scattered pose, mapped to the current view so it is responsive
      const sx = s.scatter.x * halfW * 0.92 + (reduced ? 0 : Math.sin(time * 0.21 + s.phase) * 0.22)
      const sy = s.scatter.y * halfH * 0.82 + (reduced ? 0 : Math.cos(time * 0.17 + s.phase * 1.3) * 0.18)
      const sz = s.scatter.z + (reduced ? 0 : Math.sin(time * 0.13 + s.phase * 0.7) * 0.25)
      tmpV.set(sx * invS, sy * invS, sz * invS)
      targetPos.copy(s.formPos).applyMatrix4(flakeFrame.matrix)
      targetPos.lerp(tmpV, 1 - a)
      // arc in rather than flying straight
      const arc = Math.sin(Math.PI * a) * (1 - a * 0.3)
      targetPos.addScaledVector(s.swirl, arc)

      tmpQ.setFromAxisAngle(s.tumbleAxis, time * s.tumbleSpeed)
      tmpQ.premultiply(s.scatterQuat)
      targetQuat.copy(flakeFrame.quaternion).multiply(s.formQuat)
      tmpQ.slerp(targetQuat, a * a * (3 - 2 * a))

      s.mesh.position.lerp(targetPos, k)
      s.mesh.quaternion.slerp(tmpQ, kr)
      const sc = FLAKE_SCALE * (s.scatterScale + (grow - s.scatterScale) * a)
      s.mesh.scale.setScalar(s.mesh.scale.x + (sc - s.mesh.scale.x) * k)
    }

    flakeSparks.uniforms.uTime.value = time
    flakeSparks.uniforms.uIntensity.value = reduced ? 0.3 * A : 0.45 * A + 0.8 * flash
    dust.uniforms.uTime.value = time
    dust.uniforms.uIntensity.value = 0.2 + 0.12 * A
    firstFrame = false
  }

  function render() {
    renderer.render(scene, camera)
  }

  function running() {
    return active && !disposed && !contextLost && !document.hidden
  }

  function loop() {
    raf = 0
    if (!running()) return
    const dt = Math.min(delta(), 1 / 20)
    update(dt)
    render()
    needsFrame = false
    // reduced motion renders on demand only, except while the ring fades in once
    if (!reduced || needsFrame) raf = requestAnimationFrame(loop)
  }

  function invalidate() {
    needsFrame = true
    if (!raf && running()) {
      lastT = 0
      raf = requestAnimationFrame(loop)
    }
  }

  const onVisibility = () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    } else invalidate()
  }
  document.addEventListener('visibilitychange', onVisibility)

  const onLost = (e: Event) => {
    e.preventDefault()
    contextLost = true
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }
  const onRestored = () => {
    contextLost = false
    invalidate()
  }
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  buildRing(detectRingFont())
  resolveRingFont().then((f) => {
    if (!disposed) buildRing(f)
  })
  invalidate()

  return {
    setProgress(p: number) {
      const v = clamp01(Number.isFinite(p) ? p : 0)
      if (v === pTarget) return
      pTarget = v
      if (reduced) invalidate()
    },
    setPointer(x: number, y: number) {
      pointerX = Math.max(-1, Math.min(1, x || 0))
      pointerY = Math.max(-1, Math.min(1, y || 0))
    },
    setActive(on: boolean) {
      if (active === on) return
      active = on
      if (on) invalidate()
      else if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      ;(ring as RingHandle | null)?.dispose()
      ring = null
      flakeSparks.dispose()
      dust.dispose()
      formation.geometries.forEach((g) => g.dispose())
      edgeGeos.forEach((g) => g.dispose())
      shardMaterials.forEach((m) => m.dispose())
      rimMat.dispose()
      backdropGeo.dispose()
      backdropMat.dispose()
      envRT.dispose()
      scene.clear()
      renderer.renderLists.dispose()
      renderer.dispose()
    },
  }
}
