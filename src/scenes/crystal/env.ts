import * as THREE from 'three'
import type { Palette } from '../../theme'

/**
 * A tiny procedural "studio" tinted by the palette, prefiltered with PMREM.
 * Gives the glass crisp softbox streaks without downloading an HDR.
 */
export function buildEnvironment(renderer: THREE.WebGLRenderer, palette: Palette): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene()
  const disposables: Array<{ dispose(): void }> = []

  const bg = new THREE.Color(palette.bg)
  const fog = new THREE.Color(palette.fog)
  const ice = new THREE.Color(palette.ice)
  const gold = new THREE.Color(palette.gold)
  const glow = new THREE.Color(palette.glow)

  // gradient dome
  const dome = new THREE.SphereGeometry(20, 32, 16)
  const pos = dome.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  const low = bg.clone().multiplyScalar(0.4)
  const mid = fog.clone().lerp(ice, 0.06).multiplyScalar(0.9)
  const high = ice.clone().multiplyScalar(0.3)
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / 20
    if (t < 0) c.copy(mid).lerp(low, Math.min(1, -t * 1.6))
    else c.copy(mid).lerp(high, Math.min(1, t * 1.3))
    colors.set([c.r, c.g, c.b], i * 3)
  }
  dome.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })
  scene.add(new THREE.Mesh(dome, domeMat))
  disposables.push(dome, domeMat)

  const panel = (w: number, h: number, color: THREE.Color, x: number, y: number, z: number) => {
    const g = new THREE.PlaneGeometry(w, h)
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
    disposables.push(g, m)
  }

  panel(10, 6, new THREE.Color(1, 1, 1).multiplyScalar(5), 0, 14, 2) // top softbox
  panel(3, 16, ice.clone().multiplyScalar(4), -13, 2, 3) // cool strip left
  panel(3, 16, gold.clone().multiplyScalar(3), 13, 1, -2) // warm strip right
  panel(1.2, 9, new THREE.Color(1, 1, 1).multiplyScalar(4), 7, 4, 12) // thin streaks behind the camera
  panel(0.8, 7, ice.clone().multiplyScalar(3.5), -8, 1, 11)
  panel(14, 2, glow.clone().multiplyScalar(1.4), 0, -4, -14) // low warm horizon at the back
  panel(16, 0.35, new THREE.Color(1, 1, 1).multiplyScalar(6), 0, 6, 13) // hard horizontal streak behind the camera

  const pmrem = new THREE.PMREMGenerator(renderer)
  const rt = pmrem.fromScene(scene, 0.03)
  pmrem.dispose()
  disposables.forEach((d) => d.dispose())
  return rt
}
