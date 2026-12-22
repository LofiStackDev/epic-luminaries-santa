/**
 * "Talk to Santa" cottage scene: an ink drawing in 3D.
 * Exterior (snowy night, cottage, pines, fairy lights, smoke, moon) -> enter() flies through the front door into a
 * warm room (fireplace, tree, armchair) whose calm chimney breast sits behind the DOM voice orb -> leave() pulls back
 * out and rises into the sky while a tiny sleigh crosses the moon.
 * Everything is procedural; colours come only from the theme Palette.
 */
import * as THREE from 'three'
import gsap from 'gsap'
import { renderScale } from '../theme'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import type { Palette } from '../theme'
import {
  InkBuilder, makeFillMaterial, makeHaloTexture, makeLineMaterial, makePuffTexture, makeRng, makeSketchMaterial, makeSwatches,
} from './house/ink'
import { DOOR, HOUSE, buildExterior, type Halo } from './house/exterior'
import { ROOM, buildInterior } from './house/interior'
import { makeFairyMaterial, makeFairyPoints, makeOverlay, makeSky, makeSnow, makeStars } from './house/fx'

export type HouseScene = {
  /** camera flies to the door, door swings open, camera passes inside; resolves when settled inside (~2.6 s; reducedMotion: ~0.6 s crossfade-style) */
  enter(): Promise<void>
  /** from inside: camera pulls back out through the door and rises into the snowy sky; resolves when done (~2.4 s) */
  leave(): Promise<void>
  /** normalized pointer -1..1 for subtle parallax */
  setPointer(x: number, y: number): void
  /** pause/resume the render loop (offscreen or tab hidden) */
  setActive(on: boolean): void
  dispose(): void
}

type Pose = { pos: THREE.Vector3; tgt: THREE.Vector3; fov: number; ox: number; oy: number }
const pose = (pos: THREE.Vector3, tgt: THREE.Vector3, fov: number, ox = 0.5, oy = 0.5): Pose => ({ pos, tgt, fov, ox, oy })
const clonePose = (p: Pose): Pose => pose(p.pos.clone(), p.tgt.clone(), p.fov, p.ox, p.oy)
function lerpPose(out: Pose, a: Pose, b: Pose, t: number) {
  out.pos.lerpVectors(a.pos, b.pos, t)
  out.tgt.lerpVectors(a.tgt, b.tgt, t)
  out.fov = a.fov + (b.fov - a.fov) * t
  out.ox = a.ox + (b.ox - a.ox) * t
  out.oy = a.oy + (b.oy - a.oy) * t
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const LANDSCAPE = 1.15
const DOOR_POINT = new THREE.Vector3(0, 1.4, HOUSE.D)

/** where the camera sits outside, per viewport aspect */
function exteriorPose(aspect: number): Pose {
  const tgt = V(0.7, 2.75, 0.2)
  const dir = V(0.36, 0.2, 1).normalize()
  if (aspect > LANDSCAPE) {
    const fov = 36
    const dist = 21 * Math.min(1.12, Math.max(0.94, Math.sqrt(1.6 / aspect)))
    return pose(tgt.clone().addScaledVector(dir, dist), tgt, fov, aspect > 1.45 ? 0.71 : 0.66, 0.52)
  }
  const fov = 46
  const halfW = 5.6
  const dist = Math.min(36, Math.max(17, halfW / (Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect)))
  return pose(tgt.clone().addScaledVector(dir, dist), tgt, fov, 0.57, 0.33)
}

/** inside the room: the chimney breast (calm) lands at ~50% x, ~44% y */
function interiorPose(aspect: number): Pose {
  const fov = aspect > LANDSCAPE ? 55 : Math.min(70, 55 + (LANDSCAPE - aspect) * 20)
  return pose(V(0, 1.45, 2.33), V(0, 1.82, ROOM.Z0 + 0.42), fov, 0.5, 0.44)
}

const doorPose = (): Pose => pose(V(0, 1.45, HOUSE.D + 4.2), V(0, 1.3, 0), 46)

export function createHouseScene(
  canvas: HTMLCanvasElement,
  opts: { palette: Palette; tier: 'low' | 'mid' | 'high'; reducedMotion: boolean; onProgress?: (p: number) => void },
): HouseScene {
  const { palette: pal, tier, reducedMotion: reduced } = opts
  const progress = (v: number) => { try { opts.onProgress?.(v) } catch { /* caller's problem */ } }
  const bloomOn = tier !== 'low'
  const dprCap = tier === 'high' ? 1.75 : tier === 'mid' ? 1.5 : 1
  const px = renderScale(tier, dprCap)
  const r = makeRng(1225)

  /* ---------------- renderer ---------------- */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !bloomOn, alpha: false, stencil: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(px)
  renderer.setClearColor(new THREE.Color(pal.bg), 1)
  renderer.info.autoReset = false

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(pal.bg)
  scene.fog = new THREE.Fog(new THREE.Color(pal.fog), 24, 82)
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 700)

  /* ---------------- shared materials ---------------- */
  const lineW = tier === 'low' ? 1.15 : 1.3
  const outFill = makeFillMaterial(false)
  const inFill = makeFillMaterial(true)
  const outLine = makeLineMaterial(lineW, 0.92)
  const inLine = makeLineMaterial(lineW, 0.85)
  const outSketch = makeSketchMaterial(0.32)
  const inSketch = makeSketchMaterial(0.22)
  const lineMats: LineMaterial[] = [outLine, inLine]
  const haloTex = makeHaloTexture()
  const puffTex = makePuffTexture()
  const glowK = bloomOn ? 1.35 : 1.05
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(glowK, glowK, glowK), toneMapped: false })
  const haloMat = new THREE.SpriteMaterial({ map: haloTex, color: new THREE.Color(pal.glow), transparent: true, opacity: bloomOn ? 0.45 : 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
  const fairyMat = makeFairyMaterial(px, bloomOn)
  const light = V(0.45, 0.8, 0.55).normalize()

  /* ---------------- exterior ---------------- */
  const outInk = new InkBuilder(makeSwatches(pal, false), r, { bake: true, jitter: 0.03, overshoot: 0.06, light })
  const doorInk = new InkBuilder(makeSwatches(pal, false), r, { bake: true, jitter: 0.02, overshoot: 0.05, light })
  const ext = buildExterior(outInk, doorInk, r, pal)
  const exterior = new THREE.Group()
  scene.add(exterior)
  const addAll = (g: THREE.Object3D, objs: (THREE.Object3D | null)[]) => { for (const o of objs) if (o) g.add(o) }
  addAll(exterior, [outInk.buildFill(outFill), ...outInk.buildLines(outLine, outSketch)])
  const doorPivot = new THREE.Group()
  doorPivot.position.set(-DOOR.halfW, 0, HOUSE.D)
  addAll(doorPivot, [doorInk.buildFill(outFill), ...doorInk.buildLines(outLine, outSketch)])
  exterior.add(doorPivot)

  // window glow (merged, emissive)
  const glowMesh = mergeGlow(ext.glow, glowMat)
  if (glowMesh) exterior.add(glowMesh)
  addHalos(exterior, ext.halos, haloMat)
  // warm pools of light on the snow under the windows
  const poolMat = new THREE.MeshBasicMaterial({ map: haloTex, color: new THREE.Color(pal.glow), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
  for (const g of ext.groundGlow) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(g.sx, g.sz), poolMat)
    m.rotation.x = -Math.PI / 2
    m.position.set(g.x, 0.035, g.z)
    m.renderOrder = 3
    exterior.add(m)
  }
  exterior.add(makeFairyPoints(ext.fairy.pos, ext.fairy.cols, ext.fairy.phases, fairyMat))

  // door light spill (doorway haze + a pool on the snow), animated by enter/leave
  const spillMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.glow), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  const spillPoolMat = new THREE.MeshBasicMaterial({ map: haloTex, color: new THREE.Color(pal.glow), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(DOOR.halfW * 2, DOOR.h), spillMat)
  spill.position.set(0, DOOR.h / 2, HOUSE.D - 0.08)
  spill.renderOrder = 6
  const spillPool = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 5.0), spillPoolMat)
  spillPool.rotation.x = -Math.PI / 2
  spillPool.position.set(0, 0.04, HOUSE.D + 2.2)
  spillPool.renderOrder = 3
  exterior.add(spill, spillPool)

  // chimney smoke
  const smokeMat: THREE.SpriteMaterial[] = []
  const smoke: THREE.Sprite[] = []
  const smokeCol = new THREE.Color(pal.line).lerp(new THREE.Color(pal.fog), 0.25)
  for (let i = 0; i < 7; i++) {
    const m = new THREE.SpriteMaterial({ map: puffTex, color: smokeCol, transparent: true, opacity: 0, depthWrite: false, rotation: r() * Math.PI * 2 })
    smokeMat.push(m)
    const s = new THREE.Sprite(m)
    s.renderOrder = 4
    smoke.push(s)
    exterior.add(s)
  }
  progress(0.3)

  /* ---------------- interior ---------------- */
  const inInk = new InkBuilder(makeSwatches(pal, true), r, { bake: true, jitter: 0.016, overshoot: 0.04, light: V(0.1, 0.6, 0.8).normalize() })
  const inn = buildInterior(inInk, r, pal)
  const interior = new THREE.Group()
  scene.add(interior)
  addAll(interior, [inInk.buildFill(inFill), ...inInk.buildLines(inLine, inSketch)])
  interior.add(makeFairyPoints(inn.fairy.pos, inn.fairy.cols, inn.fairy.phases, fairyMat))
  const inHaloMat = haloMat.clone()
  inHaloMat.opacity = bloomOn ? 0.35 : 0.65
  addHalos(interior, inn.halos, inHaloMat)
  // lights (only the interior uses lit materials)
  const glowC = new THREE.Color(pal.glow)
  const ambient = new THREE.AmbientLight(glowC, 0.6)
  const hemi = new THREE.HemisphereLight(new THREE.Color(pal.line), new THREE.Color(pal.bg), 0.35)
  const fireLight = new THREE.PointLight(glowC, 14, 10, 1.55)
  fireLight.position.copy(inn.fire).add(V(0, 0.45, 0.55))
  const treeLight = new THREE.PointLight(new THREE.Color(pal.gold), 2.2, 4, 1.5)
  treeLight.position.set(1.7, 1.3, -0.9)
  interior.add(ambient, hemi, fireLight, treeLight)
  // flames
  const flameMat = new THREE.MeshBasicMaterial({ color: glowC.clone().multiplyScalar(bloomOn ? 2.4 : 1.2), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  const flameCore = new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.accent).multiplyScalar(bloomOn ? 1.8 : 1.1), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  const flameGeo = new THREE.ConeGeometry(1, 1, 7, 1, true)
  flameGeo.translate(0, 0.5, 0)
  const flames = inn.flames.map((f, i) => {
    const m = new THREE.Mesh(flameGeo, i === 0 ? flameMat : i % 2 ? flameCore : flameMat)
    m.position.set(f.x, inn.fire.y, f.z)
    m.scale.set(f.r, f.h, f.r)
    m.renderOrder = 6
    interior.add(m)
    return { m, h: f.h, r: f.r, ph: r() * 10 }
  })
  const fireHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: glowC, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }))
  fireHalo.position.copy(inn.fire).add(V(0, 0.28, 0.2))
  fireHalo.scale.setScalar(1.6)
  fireHalo.renderOrder = 7
  interior.add(fireHalo)
  progress(0.55)

  /* ---------------- sky, moon, sleigh, stars, snow ---------------- */
  const moonDir = computeMoonDir()
  const sky = new THREE.Group()
  scene.add(sky)
  const skyMesh = makeSky(pal.bg, pal.fog, pal.glow, moonDir)
  sky.add(skyMesh)
  const stars = makeStars(r, tier === 'low' ? 160 : 280, pal.snow, moonDir, px)
  sky.add(stars)
  const moon = new THREE.Group()
  moon.position.copy(moonDir).multiplyScalar(170)
  sky.add(moon)
  const moonR = 6.5
  const moonFill = new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.snow).lerp(new THREE.Color(pal.fog), 0.12), transparent: true, opacity: 0.62, fog: false, depthWrite: false })
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(moonR, 48), moonFill)
  moonDisc.renderOrder = -8
  moon.add(moonDisc)
  const moonLineMat = new THREE.LineBasicMaterial({ color: new THREE.Color(pal.fill).lerp(new THREE.Color(pal.line), 0.45), transparent: true, opacity: 0.55, fog: false, depthWrite: false })
  const craters = new THREE.BufferGeometry().setFromPoints(circleSegs([[1.9, 1.4, 1.35], [-2.2, -0.9, 1.0], [0.6, -3.0, 0.7], [-0.9, 2.7, 0.5], [3.1, -1.4, 0.55]]))
  const craterLines = new THREE.LineSegments(craters, moonLineMat)
  craterLines.renderOrder = -7
  moon.add(craterLines)
  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: new THREE.Color(pal.glow), transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
  moonHalo.scale.setScalar(moonR * 5)
  moonHalo.renderOrder = -9
  moon.add(moonHalo)
  const sleigh = makeSleigh(pal)
  sleigh.visible = false
  moon.add(sleigh)

  const houseMin = V(-HOUSE.W - 0.05, -1, -HOUSE.D - 0.05)
  const houseMax = V(HOUSE.W + 0.05, HOUSE.H + 0.1, HOUSE.D + 0.05)
  const snowCount = tier === 'high' ? 2200 : tier === 'mid' ? 1100 : 500
  const snow = makeSnow(r, snowCount, pal.snow, px, houseMin, houseMax)
  scene.add(snow)

  const overlay = makeOverlay(pal.bg)
  scene.add(overlay)

  /* ---------------- post ---------------- */
  let composer: EffectComposer | null = null
  let bloom: UnrealBloomPass | null = null
  if (bloomOn) {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: tier === 'high' ? 4 : 2 })
    composer = new EffectComposer(renderer, rt)
    composer.addPass(new RenderPass(scene, camera))
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.5, 0.9)
    composer.addPass(bloom)
    composer.addPass(new OutputPass())
  }
  progress(0.7)

  /* ---------------- state ---------------- */
  let W = 1, H = 1, aspect = 1
  type Mode = 'outside' | 'entering' | 'inside' | 'leaving' | 'sky'
  let mode: Mode = 'outside'
  const state: Pose = exteriorPose(1.6)
  const fx = { idle: 1, inside: 0, spill: 0, fade: 0, snow: 0.72, sleigh: 0 }
  const pointer = new THREE.Vector2()
  const pointerS = new THREE.Vector2()
  let t = 0
  let last = performance.now()
  let active = true
  let ready = false
  let disposed = false
  let firstFrame = false
  let tl: gsap.core.Timeline | null = null
  let pending: Promise<void> | null = null
  let pendingResolve: (() => void) | null = null

  const tmpPos = new THREE.Vector3(), tmpTgt = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
  const UP = V(0, 1, 0)

  function skyPose(): Pose {
    const pos = V(1.2, 12.5, 15.5)
    return pose(pos, pos.clone().addScaledVector(moonDir, 60), 50, 0.5, 0.46)
  }

  function resize() {
    const parent = canvas.parentElement
    const w = Math.max(1, Math.round(canvas.clientWidth || parent?.clientWidth || window.innerWidth))
    const h = Math.max(1, Math.round(canvas.clientHeight || parent?.clientHeight || window.innerHeight))
    if (w === W && h === H) return
    W = w; H = h; aspect = w / h
    renderer.setSize(w, h, false)
    composer?.setSize(w, h)
    for (const m of lineMats) m.resolution.set(w, h)
    camera.aspect = aspect
    if (mode === 'outside') Object.assign(state, clonePose(exteriorPose(aspect)))
    else if (mode === 'inside') Object.assign(state, clonePose(interiorPose(aspect)))
    else if (mode === 'sky') Object.assign(state, clonePose(skyPose()))
    if (!ready || !active) renderFrame(0)
  }

  /* ---------------- per-frame ---------------- */

  function applyCamera() {
    const idle = reduced ? 0 : fx.idle
    tmpPos.copy(state.pos)
    tmpTgt.copy(state.tgt)
    if (idle > 0) {
      fwd.subVectors(tmpTgt, tmpPos).normalize()
      right.crossVectors(fwd, UP).normalize()
      up.crossVectors(right, fwd)
      const amp = 1 - fx.inside * 0.8
      const dx = (Math.sin(t * 0.21) * 0.32 + Math.sin(t * 0.083 + 2) * 0.18 + pointerS.x * 0.75) * amp * idle
      const dy = (Math.sin(t * 0.17 + 1) * 0.14 - pointerS.y * 0.38) * amp * idle
      tmpPos.addScaledVector(right, dx).addScaledVector(up, dy)
      tmpTgt.addScaledVector(right, dx * 0.35).addScaledVector(up, dy * 0.35)
    }
    camera.position.copy(tmpPos)
    camera.lookAt(tmpTgt)
    camera.fov = state.fov
    camera.setViewOffset(W, H, (0.5 - state.ox) * W, (0.5 - state.oy) * H, W, H)
    camera.updateProjectionMatrix()
  }

  function renderFrame(dt: number) {
    t += dt
    pointerS.lerp(pointer, 1 - Math.exp(-dt * 2.2))
    applyCamera()
    sky.position.copy(camera.position)
    moon.lookAt(camera.position)

    const bufH = H * px
    const scale = bufH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))
    const su = snow.material.uniforms
    su.uTime.value = t * (reduced ? 0.5 : 1)
    su.uScale.value = scale
    su.uCam.value.copy(camera.position)
    su.uDensity.value = fx.snow
    fairyMat.uniforms.uTime.value = t
    fairyMat.uniforms.uScale.value = scale
    fairyMat.uniforms.uTw.value = reduced ? 0.25 : 1
    stars.material.uniforms.uTime.value = t

    // smoke
    for (let i = 0; i < smoke.length; i++) {
      const ph = (t * (reduced ? 0.04 : 0.075) + i / smoke.length) % 1
      const s = smoke[i]
      s.position.set(ext.smokeBase.x - ph * 1.5 + Math.sin(t * 0.5 + i) * 0.12 * ph, ext.smokeBase.y + ph * 3.4, ext.smokeBase.z + ph * 0.4)
      s.scale.setScalar(0.55 + ph * 2.1)
      smokeMat[i].opacity = Math.sin(Math.min(1, ph * 1.15) * Math.PI) * 0.45 * (1 - fx.inside)
      smokeMat[i].rotation += dt * 0.08
    }
    // fire flicker
    const fl = 0.78 + 0.12 * Math.sin(t * 11.3) + 0.07 * Math.sin(t * 7.1 + 1.3) + 0.05 * Math.sin(t * 23.7)
    const flk = reduced ? 0.9 : fl
    fireLight.intensity = 14 * flk
    fireHalo.material.opacity = 0.38 + 0.22 * flk
    for (const f of flames) {
      const n = reduced ? 1 : 0.82 + 0.18 * Math.sin(t * (8 + f.ph) + f.ph) + 0.1 * Math.sin(t * 17.3 + f.ph * 3)
      f.m.scale.set(f.r * (1.05 - 0.15 * n), f.h * n, f.r * (1.05 - 0.15 * n))
    }
    // door spill
    spillMat.opacity = fx.spill * 0.3
    spillPoolMat.opacity = fx.spill * 0.55
    // sleigh crossing the moon
    sleigh.visible = fx.sleigh > 0 && fx.sleigh < 1
    if (sleigh.visible) {
      const s = fx.sleigh
      sleigh.position.set(-34 + 68 * s, -5.5 + 9 * s + Math.sin(s * Math.PI) * 1.5, 2)
      sleigh.rotation.z = 0.12
    }
    // overlay
    const ou = overlay.material.uniforms
    const land = aspect > LANDSCAPE
    ou.uAspect.value = aspect
    ou.uFade.value = fx.fade
    ou.uVig.value = 0.32 + fx.inside * 0.3
    ou.uCenterDark.value = fx.inside * 0.3
    ou.uCenterR.value = land ? 0.32 : 0.36
    ou.uCenter.value.set(0.5, 0.56)
    ou.uBottom.value = fx.inside * 0.55
    ou.uLeft.value = land ? (1 - fx.inside) * 0.16 : 0
    if (bloom) {
      // ease bloom off as the camera nears the glowing facade, so the windows never blow out
      const near = THREE.MathUtils.smoothstep(camera.position.distanceTo(DOOR_POINT), 4, 13)
      bloom.strength = THREE.MathUtils.lerp(0.5 * (0.35 + 0.65 * near), 0.56, fx.inside)
    }

    renderer.info.reset()
    if (composer) composer.render(dt)
    else renderer.render(scene, camera)
    if (!firstFrame && ready) { firstFrame = true; progress(1) }
  }

  function loop(now: number) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    renderFrame(dt)
  }

  function updateLoop() {
    if (disposed) return
    const run = ready && active && !document.hidden
    if (run) last = performance.now()
    renderer.setAnimationLoop(run ? loop : null)
  }
  const onVis = () => updateLoop()
  document.addEventListener('visibilitychange', onVis)

  const ro = new ResizeObserver(() => resize())
  ro.observe(canvas)
  if (canvas.parentElement) ro.observe(canvas.parentElement)
  resize()

  // compile programs up front, then start
  applyCamera()
  const start = () => { if (disposed) return; ready = true; progress(0.92); updateLoop() }
  try {
    // compileAsync only pays off (and only stays silent) where parallel shader compile exists
    if (renderer.extensions.has('KHR_parallel_shader_compile')) renderer.compileAsync(scene, camera).then(start, start)
    else { renderer.compile(scene, camera); start() }
  } catch {
    start()
  }

  if (import.meta.env.DEV) {
    ;(window as unknown as { __houseStats?: () => object }).__houseStats = () => ({
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, lines: renderer.info.render.lines,
      points: renderer.info.render.points, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
      programs: renderer.info.programs?.length ?? 0, dpr: px, tier, mode,
    })
  }

  /* ---------------- transitions ---------------- */
  function run(build: (done: () => void) => gsap.core.Timeline): Promise<void> {
    tl?.kill()
    return (pending = new Promise<void>(res => {
      pendingResolve = res
      const done = () => { pending = null; pendingResolve = null; res() }
      tl = build(done)
    }))
  }

  function enter(): Promise<void> {
    if (disposed || mode === 'inside') return Promise.resolve()
    if (mode === 'entering' && pending) return pending
    mode = 'entering'
    const from = clonePose(state)
    const inside = interiorPose(aspect)
    if (reduced) {
      return run(done => gsap.timeline({ onComplete: () => { mode = 'inside'; done() } })
        .to(fx, { fade: 1, duration: 0.25, ease: 'power1.in' })
        .add(() => { Object.assign(state, clonePose(inside)); fx.inside = 1; fx.idle = 0; doorPivot.rotation.y = -1.72 })
        .to(fx, { fade: 0, duration: 0.35, ease: 'power1.out' }))
    }
    const door = doorPose()
    const a = { t: 0 }, b = { t: 0 }
    return run(done => {
      const g = gsap.timeline({ onComplete: () => { mode = 'inside'; done() } })
      g.to(fx, { idle: 0, duration: 0.5, ease: 'power1.out' }, 0)
      g.to(a, { t: 1, duration: 1.25, ease: 'power2.inOut', onUpdate: () => lerpPose(state, from, door, a.t) }, 0)
      g.to(doorPivot.rotation, { y: -1.72, duration: 0.95, ease: 'power2.out' }, 0.5)
      g.to(fx, { spill: 1, duration: 0.6, ease: 'power1.out' }, 0.6)
      g.to(b, { t: 1, duration: 1.35, ease: 'power2.inOut', onUpdate: () => lerpPose(state, door, inside, b.t) }, 1.25)
      g.to(fx, { inside: 1, duration: 0.9, ease: 'power1.inOut' }, 1.7)
      g.to(fx, { spill: 0, duration: 0.5, ease: 'power1.in' }, 1.95)
      g.to(fx, { idle: 1, duration: 0.6, ease: 'power1.inOut' }, 2.0)
      return g
    })
  }

  function leave(): Promise<void> {
    if (disposed) return Promise.resolve()
    if (mode === 'leaving' && pending) return pending
    mode = 'leaving'
    const from = clonePose(state)
    const skyP = skyPose()
    if (reduced) {
      return run(done => gsap.timeline({ onComplete: () => { mode = 'sky'; done() } })
        .to(fx, { fade: 1, duration: 0.3, ease: 'power1.in' })
        .add(() => { Object.assign(state, clonePose(skyP)); fx.inside = 0; fx.idle = 0; fx.snow = 1 })
        .to(fx, { fade: 0, duration: 0.4, ease: 'power1.out' }))
    }
    const out1 = pose(V(0, 1.7, HOUSE.D + 5.2), V(0, 1.5, 0), 48)
    const a = { t: 0 }, b = { t: 0 }
    return run(done => {
      const g = gsap.timeline()
      g.to(fx, { idle: 0, duration: 0.3 }, 0)
      g.to(doorPivot.rotation, { y: -1.72, duration: 0.4, ease: 'power2.out' }, 0)
      g.to(fx, { spill: 1, duration: 0.4 }, 0.1)
      g.to(fx, { inside: 0, duration: 0.8, ease: 'power1.inOut' }, 0.2)
      g.to(a, { t: 1, duration: 1.05, ease: 'power2.in', onUpdate: () => lerpPose(state, from, out1, a.t) }, 0)
      g.to(b, { t: 1, duration: 1.35, ease: 'power2.out', onUpdate: () => lerpPose(state, out1, skyP, b.t) }, 1.05)
      g.to(fx, { spill: 0, duration: 0.8 }, 1.2)
      g.to(fx, { snow: 1, duration: 1.2, ease: 'power1.in' }, 0.9)
      g.to(snow.material.uniforms.uSize, { value: 1.35, duration: 1.2 }, 0.9)
      g.fromTo(fx, { sleigh: 0.001 }, { sleigh: 0.999, duration: 1.7, ease: 'none', immediateRender: false }, 1.0)
      g.call(() => { mode = 'sky'; done() }, [], 2.4)
      return g
    })
  }

  return {
    enter,
    leave,
    setPointer(x: number, y: number) {
      if (reduced) return
      pointer.set(Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y)))
    },
    setActive(on: boolean) {
      active = on
      updateLoop()
    },
    dispose() {
      if (disposed) return
      disposed = true
      renderer.setAnimationLoop(null)
      tl?.kill()
      pendingResolve?.()
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      const mats = new Set<THREE.Material>()
      scene.traverse(o => {
        const m = o as THREE.Mesh
        if (m.geometry) m.geometry.dispose()
        if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) mats.add(x)
      })
      for (const m of mats) m.dispose()
      haloTex.dispose()
      puffTex.dispose()
      composer?.dispose()
      renderer.dispose()
      if (import.meta.env.DEV) delete (window as unknown as { __houseStats?: unknown }).__houseStats
    },
  }

  /* ---------------- helpers (hoisted) ---------------- */
  /** pick the moon direction so it hangs upper-right of the cottage in the landscape composition */
  function computeMoonDir(): THREE.Vector3 {
    const p = exteriorPose(1.6)
    const cam = new THREE.PerspectiveCamera(p.fov, 1.6, 0.1, 100)
    cam.position.copy(p.pos)
    cam.lookAt(p.tgt)
    cam.setViewOffset(1600, 1000, (0.5 - p.ox) * 1600, (0.5 - p.oy) * 1000, 1600, 1000)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    return V(0.74, 0.78, 0.5).unproject(cam).sub(cam.position).normalize()
  }
}

/* ---------------- module helpers ---------------- */
function mergeGlow(geos: THREE.BufferGeometry[], mat: THREE.Material): THREE.Mesh | null {
  if (!geos.length) return null
  const pos: number[] = [], col: number[] = []
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0
    const p = g.getAttribute('position'), c = g.getAttribute('color')
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i))
      col.push(c.getX(i), c.getY(i), c.getZ(i))
    }
    if (g !== g0) g.dispose()
    g0.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeBoundingSphere()
  const m = new THREE.Mesh(g, mat)
  m.renderOrder = 1
  return m
}

function addHalos(group: THREE.Group, halos: Halo[], mat: THREE.SpriteMaterial) {
  for (const h of halos) {
    const s = new THREE.Sprite(mat)
    s.position.copy(h.p)
    s.scale.setScalar(h.s)
    s.renderOrder = 7
    group.add(s)
  }
}

function circleSegs(list: [number, number, number][]): THREE.Vector3[] {
  const out: THREE.Vector3[] = []
  for (const [cx, cy, rad] of list) {
    const n = 18
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2
      out.push(V(cx + Math.cos(a0) * rad, cy + Math.sin(a0) * rad, 0.05), V(cx + Math.cos(a1) * rad, cy + Math.sin(a1) * rad, 0.05))
    }
  }
  return out
}

/** a tiny silhouette: sleigh + four reindeer, drawn in the moon's plane (x = direction of travel) */
function makeSleigh(pal: Palette): THREE.Group {
  const g = new THREE.Group()
  const fillMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.bg), fog: false, transparent: true, opacity: 0.95, depthWrite: false })
  const lineMat = new THREE.LineBasicMaterial({ color: new THREE.Color(pal.bg), fog: false, transparent: true, opacity: 0.95, depthWrite: false })
  const shapes: THREE.Shape[] = []
  const body = new THREE.Shape()
  body.moveTo(0, 1.7); body.lineTo(0.35, 0.65); body.lineTo(2.7, 0.6); body.quadraticCurveTo(3.25, 0.75, 3.15, 1.35)
  body.lineTo(2.55, 1.3); body.lineTo(2.3, 0.95); body.lineTo(0.85, 0.95); body.lineTo(0.7, 1.75); body.closePath()
  shapes.push(body)
  const blob = (x: number, y: number, rx: number, ry: number) => { const s = new THREE.Shape(); s.absellipse(x, y, rx, ry, 0, Math.PI * 2, false, 0); return s }
  shapes.push(blob(1.35, 1.35, 0.42, 0.5), blob(1.38, 2.0, 0.2, 0.2), blob(2.05, 1.3, 0.38, 0.36))
  const segs: THREE.Vector3[] = []
  const L = (x1: number, y1: number, x2: number, y2: number) => segs.push(V(x1, y1, 0), V(x2, y2, 0))
  L(-0.3, 0.25, 3.3, 0.25); L(3.3, 0.25, 3.7, 0.65); L(0.6, 0.25, 0.6, 0.62); L(2.4, 0.25, 2.4, 0.6)
  for (let k = 0; k < 4; k++) {
    const x = 4.6 + k * 1.55, y = 1.25 + k * 0.18 + (k % 2) * 0.1
    shapes.push(blob(x, y, 0.55, 0.22), blob(x + 0.62, y + 0.33, 0.13, 0.1))
    L(x + 0.5, y + 0.1, x + 0.62, y + 0.3)
    L(x - 0.35, y - 0.1, x - 0.7, y - 0.5); L(x - 0.25, y - 0.12, x - 0.45, y - 0.55)
    L(x + 0.3, y - 0.12, x + 0.75, y - 0.38); L(x + 0.4, y - 0.1, x + 0.6, y - 0.55)
    L(x + 0.6, y + 0.42, x + 0.5, y + 0.75); L(x + 0.55, y + 0.6, x + 0.75, y + 0.72)
    L(x + 0.7, y + 0.42, x + 0.85, y + 0.72)
    L(3.1, 1.3, x + 0.55, y + 0.25)
  }
  const fill = new THREE.Mesh(new THREE.ShapeGeometry(shapes), fillMat)
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segs), lineMat)
  fill.renderOrder = lines.renderOrder = -6
  g.add(fill, lines)
  g.scale.setScalar(1.55)
  return g
}
