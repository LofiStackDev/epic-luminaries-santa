import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { Palette } from '../theme'

/*
 * Santa's voice orb: Epic Luminaries' Lumen core, dressed in Christmas red and gold.
 *  - a translucent, noise-displaced shell with a fresnel rim
 *  - a bright core that breathes with Santa's voice
 *  - a halo of snow-like particles that drifts, gathers (listening) or swirls (thinking)
 *  - wave rings and a ring of frequency bars while he speaks
 * The canvas clears to black and is composited with `mix-blend-mode: screen`,
 * so it floats over the cottage interior while keeping real bloom.
 */

export type OrbMode = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking'

export type Orb = {
  setMode(m: OrbMode): void
  /** a short energy kick, e.g. on every spoken word */
  pulse(amount?: number): void
  /** live input level 0..1 (microphone), optional */
  setInput(level: number): void
  setActive(on: boolean): void
  dispose(): void
}

const NOISE = /* glsl */ `
  vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x,289.0);}
  vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
  float snoise(vec3 v){
    const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
    vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
    vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
    vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+2.0*C.xxx;vec3 x3=x0-1.0+3.0*C.xxx;
    i=mod(i,289.0);
    vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
    float n_=1.0/7.0;vec3 ns=n_*D.wyz-D.xzx;
    vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
    vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
    vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
    vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
    vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
    vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
    vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
    p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
    vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
    return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
  }
`

const shellVert = /* glsl */ `
  uniform float uTime; uniform float uAmp; uniform float uFreq; uniform float uSpeed;
  varying vec3 vN; varying vec3 vP; varying float vD;
  ${NOISE}
  void main(){
    float t = uTime * uSpeed;
    float d = snoise(normal * uFreq + vec3(t, t * 0.7, -t * 0.4));
    d += 0.5 * snoise(normal * uFreq * 2.3 - vec3(t * 0.6));
    vD = d;
    vec3 p = position + normal * d * uAmp;
    vP = p;
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`
const shellFrag = /* glsl */ `
  uniform float uTime; uniform float uGlow;
  uniform vec3 cHi; uniform vec3 cMid; uniform vec3 cDeep; uniform vec3 cRim; uniform vec3 cAccent;
  varying vec3 vN; varying vec3 vP; varying float vD;
  void main(){
    float fres = pow(1.0 - abs(dot(normalize(vN), vec3(0.0, 0.0, 1.0))), 2.3);
    float band = 0.5 + 0.5 * sin(vP.y * 5.0 + vD * 5.0 + uTime * 0.9);
    vec3 col = mix(cDeep, cMid, smoothstep(-0.6, 0.9, vD));
    col = mix(col, cAccent, band * 0.22 * fres);
    col += cRim * fres * (0.9 + uGlow * 0.8);
    col += cHi * pow(max(vD, 0.0), 2.0) * 0.6 * uGlow;
    float a = 0.18 + fres * 0.82;
    gl_FragColor = vec4(col * a, a);
  }
`
const haloVert = /* glsl */ `
  attribute float aSeed; attribute float aR;
  uniform float uTime; uniform float uSpin; uniform float uSpread; uniform float uLevel;
  varying float vA;
  void main(){
    vec3 p = position * (aR * uSpread);
    float a = uTime * uSpin * (0.4 + aSeed);
    float c = cos(a), s = sin(a);
    p.xz = mat2(c, -s, s, c) * p.xz;
    p.y -= mod(uTime * 0.08 * (0.3 + aSeed), 0.6) * step(0.55, aSeed); // a few flakes drift down
    p += normalize(position) * sin(uTime * 2.0 + aSeed * 30.0) * 0.04;
    p += normalize(position) * uLevel * 0.35 * aSeed;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (2.0 + aSeed * 3.5) * (8.0 / -mv.z);
    vA = 0.35 + 0.65 * aSeed;
    gl_Position = projectionMatrix * mv;
  }
`
const haloFrag = /* glsl */ `
  uniform vec3 cParticle; varying float vA;
  void main(){
    float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.0, d) * vA;
    gl_FragColor = vec4(cParticle * a, a);
  }
`

type Targets = { amp: number; freq: number; speed: number; glow: number; spin: number; spread: number; rings: number; bars: number; core: number }
const STATES: Record<OrbMode, Targets> = {
  idle: { amp: 0.075, freq: 1.7, speed: 0.32, glow: 0.4, spin: 0.12, spread: 1, rings: 0.12, bars: 0, core: 0.6 },
  connecting: { amp: 0.05, freq: 2.6, speed: 1.1, glow: 0.3, spin: 0.9, spread: 0.78, rings: 0.4, bars: 0, core: 0.45 },
  listening: { amp: 0.13, freq: 2.0, speed: 0.75, glow: 0.85, spin: 0.25, spread: 1.12, rings: 1, bars: 0.35, core: 0.8 },
  thinking: { amp: 0.06, freq: 3.4, speed: 1.6, glow: 0.6, spin: 1.5, spread: 0.86, rings: 0.18, bars: 0, core: 0.9 },
  speaking: { amp: 0.11, freq: 2.4, speed: 1.05, glow: 1, spin: 0.35, spread: 1.05, rings: 0.75, bars: 1, core: 1 },
}

export function createOrb(host: HTMLElement, opts: { palette: Palette; tier: 'low' | 'mid' | 'high'; reducedMotion: boolean }): Orb {
  const P = opts.palette.orb
  const small = opts.tier === 'low' || window.innerWidth < 760
  const noop: Orb = { setMode() {}, pulse() {}, setInput() {}, setActive() {}, dispose() {} }

  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: !small, alpha: false, powerPreference: 'high-performance' })
  } catch {
    host.classList.add('orb-fallback')
    return noop
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1 : opts.tier === 'mid' ? 1.25 : 1.6))
  renderer.setClearColor(0x000000, 1)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.domElement.className = 'orb-canvas'
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50)
  camera.position.set(0, 0, 7)
  const rig = new THREE.Group()
  scene.add(rig)
  const col = (h: string) => new THREE.Color(h)

  const shellMat = new THREE.ShaderMaterial({
    vertexShader: shellVert,
    fragmentShader: shellFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAmp: { value: 0.1 },
      uFreq: { value: 1.3 },
      uSpeed: { value: 0.3 },
      uGlow: { value: 0.4 },
      cHi: { value: col(P.hi) },
      cMid: { value: col(P.mid) },
      cDeep: { value: col(P.deep) },
      cRim: { value: col(P.rim) },
      cAccent: { value: col(P.accent) },
    },
  })
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, small ? 28 : 52), shellMat)
  rig.add(shell)

  const glowTex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.25, 'rgba(255,255,255,0.55)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 128, 128)
    return new THREE.CanvasTexture(c)
  })()
  const sprite = (color: string, opacity: number) =>
    new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col(color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }))
  const core = sprite(P.core, 0.7)
  core.scale.setScalar(1.3)
  rig.add(core)
  const aura = sprite(P.mid, 0.34)
  aura.scale.setScalar(4.2)
  rig.add(aura)

  const HALO = small ? 900 : 2200
  const hGeo = new THREE.BufferGeometry()
  const hPos = new Float32Array(HALO * 3)
  const hSeed = new Float32Array(HALO)
  const hR = new Float32Array(HALO)
  const v = new THREE.Vector3()
  for (let i = 0; i < HALO; i++) {
    v.randomDirection()
    hPos.set([v.x, v.y * 0.85, v.z], i * 3)
    hSeed[i] = Math.random()
    hR[i] = 1.45 + Math.pow(Math.random(), 1.8) * 1.3
  }
  hGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3))
  hGeo.setAttribute('aSeed', new THREE.BufferAttribute(hSeed, 1))
  hGeo.setAttribute('aR', new THREE.BufferAttribute(hR, 1))
  const haloMat = new THREE.ShaderMaterial({
    vertexShader: haloVert,
    fragmentShader: haloFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSpin: { value: 0.1 }, uSpread: { value: 1 }, uLevel: { value: 0 }, cParticle: { value: col(P.particle) } },
  })
  rig.add(new THREE.Points(hGeo, haloMat))

  const waves = new THREE.Group()
  scene.add(waves)
  const ringMats: THREE.MeshBasicMaterial[] = []
  const ringMeshes: THREE.Mesh[] = []
  for (let i = 0; i < 4; i++) {
    const m = new THREE.MeshBasicMaterial({ color: col(P.rim), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
    const mesh = new THREE.Mesh(new THREE.RingGeometry(1, 1.012, 160), m)
    ringMats.push(m)
    ringMeshes.push(mesh)
    waves.add(mesh)
  }
  const phase = [0, 0.25, 0.5, 0.75]

  const BARS = 96
  const barGeo = new THREE.PlaneGeometry(0.018, 1)
  barGeo.translate(0, 0.5, 0)
  const barMat = new THREE.MeshBasicMaterial({ color: col(P.bars), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  const bars = new THREE.InstancedMesh(barGeo, barMat, BARS)
  waves.add(bars)
  const dummy = new THREE.Object3D()
  const barH = new Float32Array(BARS)

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), small ? 0.5 : 0.62, 0.5, 0.42)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  const resize = () => {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    bloom.resolution.set(w * 0.5, h * 0.5)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    camera.position.z = camera.aspect < 1 ? 6.6 / Math.max(camera.aspect, 0.55) : 7
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()
  try {
    renderer.compile(scene, camera)
  } catch {
    /* optimisation only */
  }

  const mouse = new THREE.Vector2()
  const onMove = (e: PointerEvent) => mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1)
  window.addEventListener('pointermove', onMove, { passive: true })

  let mode: OrbMode = 'idle'
  let active = true
  let kick = 0
  let input = 0
  let level = 0.1
  const still = opts.reducedMotion
  const cur: Targets = { ...STATES.idle }
  const clock = new THREE.Clock()
  let raf = 0

  const frame = () => {
    raf = requestAnimationFrame(frame)
    if (!active || document.hidden) return
    const dt = Math.min(clock.getDelta(), 0.05)
    const t = still ? 1.5 : clock.elapsedTime
    // a smoothed voice envelope: simulated while speaking, the mic while listening
    let target: number
    if (mode === 'speaking') target = 0.3 + 0.4 * kick + 0.22 * (0.5 + 0.5 * Math.sin(t * 11) * Math.sin(t * 4.3 + 1.2))
    else if (mode === 'listening') target = Math.min(1, 0.14 + input * 1.6 + 0.16 * Math.abs(Math.sin(t * 5.1) * Math.sin(t * 2.3 + 0.7)))
    else if (mode === 'thinking') target = 0.22 + 0.08 * Math.sin(t * 6)
    else target = 0.1 + 0.05 * Math.sin(t * 1.3)
    kick *= 0.9
    level += (target - level) * 0.14
    const lv = Math.max(0, level - 0.1)

    const tgt = STATES[mode]
    ;(Object.keys(cur) as (keyof Targets)[]).forEach((k) => (cur[k] += (tgt[k] - cur[k]) * Math.min(1, dt * 3.2)))

    shellMat.uniforms.uTime.value = t
    shellMat.uniforms.uAmp.value = cur.amp + (mode === 'speaking' || mode === 'listening' ? lv * 0.2 : 0)
    shellMat.uniforms.uFreq.value = cur.freq
    shellMat.uniforms.uSpeed.value = cur.speed
    shellMat.uniforms.uGlow.value = cur.glow + lv * 0.6
    haloMat.uniforms.uTime.value = t
    haloMat.uniforms.uSpin.value = cur.spin
    haloMat.uniforms.uSpread.value = cur.spread
    haloMat.uniforms.uLevel.value = mode === 'idle' || mode === 'connecting' ? 0 : lv

    const throb = mode === 'thinking' ? 0.12 * Math.sin(t * 7) : mode === 'connecting' ? 0.1 * Math.sin(t * 4) : 0
    core.scale.setScalar(0.75 + cur.core * 0.35 + lv * 0.6 + throb)
    core.material.opacity = 0.3 + cur.core * 0.4
    aura.scale.setScalar(2.7 + cur.glow * 0.8 + lv * 1.1)

    if (!still) {
      rig.rotation.y += dt * (0.12 + cur.spin * 0.25)
      rig.rotation.x += (mouse.y * 0.3 - rig.rotation.x) * 0.04
      rig.position.x += (mouse.x * 0.16 - rig.position.x) * 0.04
      rig.position.y = Math.sin(t * 0.8) * 0.07 - mouse.y * 0.08
    }
    waves.position.copy(rig.position)

    ringMeshes.forEach((m, i) => {
      const p = (t * (0.18 + cur.rings * 0.32) + phase[i]) % 1
      m.scale.setScalar(1.3 + p * 1.9)
      ringMats[i].opacity = (1 - p) * (0.04 + cur.rings * 0.5) * (0.7 + lv)
    })

    for (let i = 0; i < BARS; i++) {
      const a = (i / BARS) * Math.PI * 2
      const n = 0.5 + 0.5 * Math.sin(t * 9 + i * 0.9) * Math.sin(t * 3.7 + i * 0.37)
      const h = cur.bars * (0.05 + n * (0.15 + lv * 0.75))
      barH[i] += (h - barH[i]) * 0.3
      dummy.position.set(Math.cos(a) * 1.62, Math.sin(a) * 1.62, 0)
      dummy.rotation.set(0, 0, a - Math.PI / 2)
      dummy.scale.set(1, Math.max(0.001, barH[i]), 1)
      dummy.updateMatrix()
      bars.setMatrixAt(i, dummy.matrix)
    }
    bars.instanceMatrix.needsUpdate = true
    barMat.opacity = Math.min(0.85, cur.bars * 0.9)

    composer.render()
  }
  raf = requestAnimationFrame(frame)

  return {
    setMode(m) {
      mode = m
    },
    pulse(amount = 1) {
      kick = Math.min(1.4, kick + amount)
    },
    setInput(l) {
      input = l
    },
    setActive(on) {
      active = on
      if (on) clock.getDelta()
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        const mat = m.material as THREE.Material | THREE.Material[] | undefined
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
        else mat?.dispose()
      })
      glowTex.dispose()
      composer.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
