/** The two shapes of a quiet breath, belly and ribs: each is the way of the skin from breathed out to breathed in. */
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Person } from '../person/person.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Shape } from './live.ts'
import { bone, BONES } from './skeleton.ts'
import { signedVolume } from './topology.ts'

export type Breaths = Record<'belly' | 'ribs', Shape>

/** Share of the air that the ribs make room for in somebody standing, the mean of men and women (docs/SOURCES.md). */
const RIBS = 0.58
/** From the hip joints, 0, to the collarbones, 1: where each shape begins, is largest and ends; how much of it is left at the sides, as a power; how much it lifts. */
const PLACE = { belly: { heights: [0, 0.36, 0.72], round: 2, lift: 0 }, ribs: { heights: [0.28, 0.6, 1.08], round: 1, lift: 0.35 } } as const

/** Cubic metres of a quiet breath: 7 ml for each kilogram that the stature stands for (Devine 1974). */
const tidal = ({ sex, height }: Person) => 7e-6 * ((sex ? 50 : 45.5) + 0.91 * (height * 100 - 152.4))

const ease = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c) }
const trunk = BONES.map((n) => /^(pelvis|spine|clavicle|hip_half)/.test(n))

export function breaths(joined: JoinedPerson, rest: Vec3[], person: Person): Breaths {
  const { positions, normals, indices, skinIndex, skinWeight } = joined, count = positions.length / 3
  const low = rest[bone('thigh_l')][1], high = rest[bone('clavicle_l')][1], middle = rest[bone('spine_02')][2] + 0.04, trunkShare = new Float32Array(count)
  for (let k = 0; k < count * 4; k++) if (trunk[skinIndex[k]]) trunkShare[k >> 2] += skinWeight[k]
  const make = ({ heights: [from, most, to], round, lift }: (typeof PLACE)['belly' | 'ribs'], air: number): Shape => {
    const way = new Float32Array(count * 3), moved = positions.slice(), moving = new Uint8Array(count), touched = new Uint32Array(indices.length), ids: number[] = []
    for (let v = 0; v < count; v++) {
      const u = (positions[v * 3 + 1] - low) / (high - low), tall = ease((u - from) / (most - from)) * ease((to - u) / (to - most))
      if (!tall) continue
      const x = positions[v * 3], z = positions[v * 3 + 2] - middle, far = Math.hypot(x, z) || 1
      const much = tall * trunkShare[v] * ((1 + z / far) / 2) ** round
      if (much < 0.002) continue
      ids.push(v)
      way[v * 3] = (much * x) / far
      way[v * 3 + 1] = much * lift
      way[v * 3 + 2] = (much * z) / far
      moving[v] = 1
    }
    // only the triangles that move change the volume or a normal of theirs
    let n3 = 0
    for (let i = 0; i < indices.length; i += 3) if (moving[indices[i]] || moving[indices[i + 1]] || moving[indices[i + 2]]) for (let k = 0; k < 3; k++) touched[n3++] = indices[i + k]
    const near = touched.subarray(0, n3)
    // a millimetre of it tells how much air one metre would take
    for (const v of ids) for (let k = v * 3; k < v * 3 + 3; k++) moved[k] += way[k] * 0.001
    const size = (air * 0.001) / (signedVolume(moved, near) - signedVolume(positions, near))
    for (const v of ids) for (let k = v * 3; k < v * 3 + 3; k++) moved[k] = positions[k] + way[k] * size
    const turned = vertexNormals(moved, near), delta = new Float32Array(ids.length * 6)
    ids.forEach((v, i) => {
      for (let k = 0; k < 3; k++) {
        delta[i * 6 + k] = way[v * 3 + k] * size
        delta[i * 6 + 3 + k] = turned[v * 3 + k] - normals[v * 3 + k]
      }
    })
    return { ids: Uint32Array.from(ids), delta }
  }
  const air = tidal(person)
  return { belly: make(PLACE.belly, air * (1 - RIBS)), ribs: make(PLACE.ribs, air * RIBS) }
}
