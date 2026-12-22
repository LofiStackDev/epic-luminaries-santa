import * as THREE from 'three'

/** Seeded PRNG so the scatter is identical on every load (stable screenshots). */
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Faceted hexagonal prism with pointed ends, axis along +Y, centred. */
export function prismGeometry(radius: number, body: number, tip: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0, -body / 2 - tip),
    new THREE.Vector2(radius, -body / 2),
    new THREE.Vector2(radius, body / 2),
    new THREE.Vector2(0, body / 2 + tip),
  ]
  const lathe = new THREE.LatheGeometry(pts, 6, Math.PI / 6)
  const flat = lathe.index ? lathe.toNonIndexed() : lathe
  if (flat !== lathe) lathe.dispose()
  flat.deleteAttribute('normal')
  flat.computeVertexNormals()
  return flat
}

/** Six-armed star plate (snowflake section), in the XY plane, extruded along Z. */
export function starPlateGeometry(R: number, depth: number, hex = false): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  const pts: THREE.Vector2[] = []
  for (let k = 0; k < 6; k++) {
    const phi = Math.PI / 2 + (k * Math.PI) / 3
    const polar = (a: number, r: number) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)
    if (hex) {
      pts.push(polar(phi, R))
      continue
    }
    pts.push(polar(phi - Math.PI / 6, R * 0.4))
    pts.push(polar(phi - 0.2, R * 0.58))
    pts.push(polar(phi - 0.09, R * 0.6))
    pts.push(polar(phi, R))
    pts.push(polar(phi + 0.09, R * 0.6))
    pts.push(polar(phi + 0.2, R * 0.58))
  }
  shape.setFromPoints(pts)
  const bevel = Math.min(depth * 0.45, R * 0.06)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 1,
  })
  geo.center()
  const flat = geo.index ? geo.toNonIndexed() : geo
  if (flat !== geo) geo.dispose()
  flat.deleteAttribute('normal')
  flat.computeVertexNormals()
  return flat
}

export type ShardSpec = {
  geometry: THREE.BufferGeometry
  /** pose inside the assembled snowflake (flake-frame units) */
  formPos: THREE.Vector3
  formQuat: THREE.Quaternion
  /** 0..1, order in which shards lock in */
  delay: number
  thickness: number
  /** flat plate (keeps its face roughly toward the viewer while scattered) */
  plate: boolean
  /** size multiplier while scattered (small pieces read bigger as loose shards) */
  scatterScale: number
}

/**
 * The assembled snowflake: a star plate + rotated hex plate at the heart,
 * six long prisms as arms, and (mid/high) six small star plates at the tips.
 * Total: 14 shards (8 on the low tier). Radius ~1.92 units.
 */
export function buildFormation(tier: 'low' | 'mid' | 'high'): { specs: ShardSpec[]; geometries: THREE.BufferGeometry[]; radius: number } {
  const star = starPlateGeometry(0.66, 0.07)
  const hex = starPlateGeometry(0.36, 0.06, true)
  const arm = prismGeometry(0.115, 0.92, 0.24)
  const geometries = [star, hex, arm]
  const z = new THREE.Vector3(0, 0, 1)
  const specs: ShardSpec[] = [
    { geometry: star, formPos: new THREE.Vector3(0, 0, 0), formQuat: new THREE.Quaternion(), delay: 0, thickness: 0.35, plate: true, scatterScale: 1.15 },
    {
      geometry: hex,
      formPos: new THREE.Vector3(0, 0, 0.085),
      formQuat: new THREE.Quaternion().setFromAxisAngle(z, Math.PI / 6),
      delay: 0.12,
      thickness: 0.3,
      plate: true,
      scatterScale: 1.5,
    },
  ]
  for (let k = 0; k < 6; k++) {
    const phi = Math.PI / 2 + (k * Math.PI) / 3
    const d = 0.98
    specs.push({
      geometry: arm,
      formPos: new THREE.Vector3(Math.cos(phi) * d, Math.sin(phi) * d, 0),
      formQuat: new THREE.Quaternion().setFromAxisAngle(z, phi - Math.PI / 2),
      delay: 0.25 + ((k * 0.37) % 1) * 0.45,
      thickness: 0.25,
      plate: false,
      scatterScale: 1.25,
    })
  }
  if (tier !== 'low') {
    const tipStar = starPlateGeometry(0.25, 0.05)
    geometries.push(tipStar)
    for (let k = 0; k < 6; k++) {
      const phi = Math.PI / 2 + (k * Math.PI) / 3
      const d = 1.7
      specs.push({
        geometry: tipStar,
        formPos: new THREE.Vector3(Math.cos(phi) * d, Math.sin(phi) * d, 0.02),
        formQuat: new THREE.Quaternion().setFromAxisAngle(z, phi - Math.PI / 2),
        delay: 0.6 + ((k * 0.53) % 1) * 0.4,
        thickness: 0.2,
        plate: true,
        scatterScale: 2.1,
      })
    }
  }
  return { specs, geometries, radius: 1.95 }
}
