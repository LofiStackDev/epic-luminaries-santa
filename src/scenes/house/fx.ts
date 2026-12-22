/** Shader-driven atmosphere: sky dome, stars, falling snow, fairy lights, screen overlay. */
import * as THREE from 'three'
import type { Rng } from './ink'

const C = (hex: string) => new THREE.Color(hex)

/* ---------------- sky dome (follows the camera) ---------------- */
export function makeSky(bg: string, fog: string, glow: string, moonDir: THREE.Vector3): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uBg: { value: C(bg) }, uFog: { value: C(fog) }, uGlow: { value: C(glow) }, uMoon: { value: moonDir.clone() } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uBg; uniform vec3 uFog; uniform vec3 uGlow; uniform vec3 uMoon;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 c = mix(uFog, uBg, smoothstep(-0.04, 0.42, h));
        float m = max(dot(d, uMoon), 0.0);
        c += uGlow * (pow(m, 120.0) * 0.05 + pow(m, 12.0) * 0.012);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  })
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat)
  m.renderOrder = -10
  m.frustumCulled = false
  return m
}

/* ---------------- stars ---------------- */
export function makeStars(r: Rng, count: number, color: string, moonDir: THREE.Vector3, px: number) {
  const pos = new Float32Array(count * 3)
  const rnd = new Float32Array(count)
  const v = new THREE.Vector3()
  let i = 0
  while (i < count) {
    const az = r() * Math.PI * 2
    const el = Math.asin(0.08 + r() * 0.9)
    v.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az))
    if (v.dot(moonDir) > 0.985) continue
    pos[i * 3] = v.x * 220; pos[i * 3 + 1] = v.y * 220; pos[i * 3 + 2] = v.z * 220
    rnd[i] = r()
    i++
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aR', new THREE.BufferAttribute(rnd, 1))
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: C(color) }, uPx: { value: px }, uTw: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uPx; uniform float uTw;
      attribute float aR;
      varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.65 + 0.35 * sin(uTime * (0.6 + aR * 2.2) + aR * 40.0) * uTw;
        float big = step(0.93, aR);
        gl_PointSize = (1.1 + aR * 1.3 + big * 1.6) * uPx;
        float el = normalize(position).y;
        vA = tw * smoothstep(0.06, 0.3, el) * (0.35 + 0.65 * aR);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = (1.0 - smoothstep(0.2, 1.0, d)) * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  })
  const pts = new THREE.Points(g, mat)
  pts.frustumCulled = false
  pts.renderOrder = -9
  return pts
}

/* ---------------- falling snow (wraps around the camera) ---------------- */
export const SNOW_BOX = new THREE.Vector3(30, 19, 30)
export function makeSnow(r: Rng, count: number, color: string, px: number, houseMin: THREE.Vector3, houseMax: THREE.Vector3) {
  const pos = new Float32Array(count * 3)
  const rnd = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    pos[i * 3] = r(); pos[i * 3 + 1] = r(); pos[i * 3 + 2] = r()
    rnd[i * 4] = r(); rnd[i * 4 + 1] = r(); rnd[i * 4 + 2] = Math.pow(r(), 2.2); rnd[i * 4 + 3] = r()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aR', new THREE.BufferAttribute(rnd, 4))
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uScale: { value: 400 }, uPx: { value: px }, uDensity: { value: 0.72 },
      uCam: { value: new THREE.Vector3() }, uBox: { value: SNOW_BOX.clone() },
      uHMin: { value: houseMin.clone() }, uHMax: { value: houseMax.clone() },
      uColor: { value: C(color) }, uOpacity: { value: 0.9 }, uSize: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uScale; uniform float uPx; uniform float uDensity; uniform float uSize;
      uniform vec3 uCam; uniform vec3 uBox; uniform vec3 uHMin; uniform vec3 uHMax;
      attribute vec4 aR;
      varying float vA; varying float vBlur;
      void main() {
        float speed = 0.45 + aR.x * 0.75;
        vec3 w = position * uBox;
        w.y -= uTime * speed;
        w.x += sin(uTime * (0.35 + aR.y * 0.6) + aR.y * 20.0) * 0.5 - uTime * 0.16;
        w.z += cos(uTime * (0.3 + aR.y * 0.5) + aR.y * 13.0) * 0.4;
        vec3 base = uCam - vec3(uBox.x * 0.5, 5.0, uBox.z * 0.5);
        w = base + mod(w - base, uBox);
        float hide = step(uDensity, aR.w);
        if (all(greaterThan(w, uHMin)) && all(lessThan(w, uHMax))) hide = 1.0;
        if (w.y < -0.4) hide = 1.0;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mv;
        float s = (0.03 + aR.z * 0.075) * uSize * uScale / max(-mv.z, 0.05);
        vBlur = smoothstep(5.0 * uPx, 22.0 * uPx, s);
        gl_PointSize = hide > 0.5 ? 0.0 : clamp(s, 1.0 * uPx, 46.0 * uPx);
        float dist = length(mv.xyz);
        vA = (1.0 - smoothstep(11.0, 15.0, dist)) * smoothstep(0.15, 0.6, dist) * (1.0 - hide);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity;
      varying float vA; varying float vBlur;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float crisp = 1.0 - smoothstep(0.45, 1.0, d);
        float soft = pow(max(1.0 - d, 0.0), 2.0);
        float a = mix(crisp, soft, vBlur) * vA * uOpacity * mix(0.9, 0.38, vBlur);
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  })
  const pts = new THREE.Points(g, mat)
  pts.frustumCulled = false
  pts.renderOrder = 5
  return pts
}

/* ---------------- twinkling fairy lights (shared material) ---------------- */
export function makeFairyMaterial(px: number, bloom: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uScale: { value: 400 }, uPx: { value: px }, uSize: { value: 0.16 },
      uHalo: { value: bloom ? 0.32 : 0.75 }, uBoost: { value: bloom ? 2.4 : 1.25 }, uTw: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uScale; uniform float uPx; uniform float uSize; uniform float uTw;
      attribute vec3 color; attribute float aPhase;
      varying vec3 vColor; varying float vTw;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float f = 1.1 + fract(aPhase * 7.31) * 2.2;
        float tw = 0.62 + 0.38 * sin(uTime * f + aPhase * 6.2831);
        tw = mix(0.85, tw, uTw);
        vTw = tw; vColor = color;
        gl_PointSize = clamp(uSize * uScale / max(-mv.z, 0.05) * (0.8 + 0.4 * tw), 2.0 * uPx, 40.0 * uPx);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHalo; uniform float uBoost;
      varying vec3 vColor; varying float vTw;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float core = 1.0 - smoothstep(0.12, 0.34, d);
        float halo = pow(max(1.0 - d, 0.0), 2.4) * uHalo;
        float a = (core + halo) * vTw;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor * uBoost, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
}

/** points object for a set of fairy lights */
export function makeFairyPoints(pos: number[], cols: number[], phases: number[], mat: THREE.ShaderMaterial): THREE.Points {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1))
  g.computeBoundingSphere()
  const p = new THREE.Points(g, mat)
  p.renderOrder = 4
  return p
}

/* ---------------- full-screen overlay: vignette, calm centre, fades ---------------- */
export function makeOverlay(bg: string): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uBg: { value: C(bg) }, uFade: { value: 0 }, uVig: { value: 0.4 }, uCenterDark: { value: 0 },
      uBottom: { value: 0 }, uLeft: { value: 0 }, uAspect: { value: 1 }, uCenter: { value: new THREE.Vector2(0.5, 0.56) },
      uCenterR: { value: 0.3 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uBg; uniform float uFade; uniform float uVig; uniform float uCenterDark;
      uniform float uBottom; uniform float uLeft; uniform float uAspect; uniform vec2 uCenter; uniform float uCenterR;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv - 0.5;
        float vig = smoothstep(0.32, 0.95, length(p * vec2(1.0, 1.15)) * 1.25) * uVig;
        vec2 q = vUv - uCenter; q.x *= uAspect;
        float cd = (1.0 - smoothstep(uCenterR * 0.35, uCenterR, length(q))) * uCenterDark;
        float bottom = (1.0 - smoothstep(0.0, 0.3, vUv.y)) * uBottom;
        float left = (1.0 - smoothstep(0.0, 0.5, vUv.x)) * uLeft;
        float a = 1.0 - (1.0 - vig) * (1.0 - cd) * (1.0 - bottom) * (1.0 - left);
        a = mix(a, 1.0, uFade);
        gl_FragColor = vec4(uBg, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)
  m.frustumCulled = false
  m.renderOrder = 1000
  return m
}
