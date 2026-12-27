import type { Measures } from './measure.ts'
import { clamp } from './person.ts'
import { cross, normalize, type Vec3 } from './vec.ts'

export const NECK_RING = 48

export interface NeckRing {
  /** 48 x 3, metres, rest pose. Vertex 0 is front centre, the order goes towards the person's left. */
  positions: Float32Array
  /** outward, unit */
  normals: Float32Array
  /** upward along the neck, unit, orthogonal to the normal */
  tangents: Float32Array
  /** 48 x 2: weights of neck_01 and neck_02 */
  weights: Float32Array
}

/** The plane of the ring: front below the larynx, back just above the seventh neck vertebra. */
export function neckPlane(m: Measures) {
  const s = m.stature / 1.7
  const back = m.heights.cervicale + 0.01 * s
  const front = Math.min(m.heights.suprasternale + 0.028 * s, m.head.chinY - 0.028 * s, back - 0.02 * s)
  return { front, back, y: (front + back) / 2, rise: (back - front) / 2, z: 0.012 * s }
}

/** Ramanujan's perimeter of an ellipse with half axes a and b. */
function perimeter(a: number, b: number) {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
}

export function neckRing(m: Measures): NeckRing {
  const plane = neckPlane(m)
  // Slightly wider than deep, and as long as the measured girth once tilted.
  const ratio = 0.94
  let a = m.girth.neck / (2 * Math.PI)
  for (let i = 0; i < 6; i++) {
    const depth = Math.hypot(a * ratio, plane.rise)
    a *= clamp(m.girth.neck / perimeter(a, depth), 0.8, 1.25)
  }
  const b = a * ratio
  const positions = new Float32Array(NECK_RING * 3)
  const normals = new Float32Array(NECK_RING * 3)
  const tangents = new Float32Array(NECK_RING * 3)
  const weights = new Float32Array(NECK_RING * 2)
  for (let i = 0; i <= NECK_RING / 2; i++) {
    const t = (2 * Math.PI * i) / NECK_RING
    const sin = i === NECK_RING / 2 ? 0 : Math.sin(t)
    const cos = Math.cos(t)
    const position: Vec3 = [a * sin, plane.y - plane.rise * cos, plane.z + b * cos]
    const normal = normalize([sin / a, 0.12 / a, cos / b])
    const axis = normalize([0, 1, 0.18])
    const side = cross(axis, normal)
    const tangent = normalize(cross(normal, side))
    const w2 = 0.2 - 0.08 * cos
    for (const [j, mirror] of [[i, 1], [(NECK_RING - i) % NECK_RING, -1]] as const) {
      positions.set([position[0] * mirror, position[1], position[2]], j * 3)
      normals.set([normal[0] * mirror, normal[1], normal[2]], j * 3)
      tangents.set([tangent[0] * mirror, tangent[1], tangent[2]], j * 3)
      weights.set([1 - w2, w2], j * 2)
    }
  }
  return { positions, normals, tangents, weights }
}
