import * as THREE from 'three'
import { mulberry32 } from './shards'

const vert = /* glsl */ `
attribute float aPhase;
attribute float aSize;
uniform float uTime;
uniform float uIntensity;
uniform float uPx;
uniform float uDrift;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.y += sin(uTime * 0.23 + aPhase * 6.2831) * uDrift;
  p.x += cos(uTime * 0.17 + aPhase * 4.0) * uDrift * 0.6;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.5 + 0.5 * sin(uTime * (1.1 + aPhase * 1.7) + aPhase * 6.2831);
  tw = tw * tw * tw;
  vAlpha = uIntensity * (0.2 + 0.8 * tw);
  gl_PointSize = aSize * uPx * (0.55 + 0.75 * tw) / max(0.5, -mv.z);
}
`

const frag = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float core = pow(max(0.0, 1.0 - d * 2.0), 3.0);
  float rx = max(0.0, 1.0 - abs(c.y) * 22.0) * max(0.0, 1.0 - abs(c.x) * 2.0);
  float ry = max(0.0, 1.0 - abs(c.x) * 22.0) * max(0.0, 1.0 - abs(c.y) * 2.0);
  float a = (core + (rx + ry) * 0.7) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, 0.0);
}
`

export type Sparkles = {
  points: THREE.Points
  uniforms: { uTime: { value: number }; uIntensity: { value: number }; uPx: { value: number } }
  dispose(): void
}

/**
 * Additive twinkles. kind 'flake' hugs the snowflake arms (lives in the flake frame);
 * kind 'dust' is a sparse, slowly floating field around the whole composition.
 */
export function createSparkles(kind: 'flake' | 'dust', count: number, color: THREE.Color, seed: number): Sparkles {
  const rnd = mulberry32(seed)
  const pos = new Float32Array(count * 3)
  const phase = new Float32Array(count)
  const size = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    if (kind === 'flake') {
      const k = Math.floor(rnd() * 6)
      const phi = Math.PI / 2 + (k * Math.PI) / 3
      const d = 0.15 + rnd() * 1.85
      const side = (rnd() - 0.5) * 0.34
      pos[i * 3] = Math.cos(phi) * d - Math.sin(phi) * side
      pos[i * 3 + 1] = Math.sin(phi) * d + Math.cos(phi) * side
      pos[i * 3 + 2] = (rnd() - 0.5) * 0.25
      size[i] = 0.08 + rnd() * 0.26
    } else {
      pos[i * 3] = (rnd() - 0.5) * 13
      pos[i * 3 + 1] = (rnd() - 0.5) * 7
      pos[i * 3 + 2] = -6 + rnd() * 8
      size[i] = 0.04 + rnd() * 0.12
    }
    phase[i] = rnd()
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  const uniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uPx: { value: 1 },
    uDrift: { value: kind === 'dust' ? 0.35 : 0.02 },
    uColor: { value: color },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    // premultiplied additive glow that leaves canvas alpha untouched
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = 10
  return {
    points,
    uniforms,
    dispose() {
      points.removeFromParent()
      geo.dispose()
      mat.dispose()
    },
  }
}
