/** Pattern coordinates in metres of cloth, before a single joint turns. Sleeves have their own lengthwise grain. */
import type { Vec3 } from '../person/vec.ts'
import { at, smooth, type Garment } from './drape.ts'

export function grainOf(g: Garment, rest: Vec3[], full: boolean) {
  const shoulder = rest[at('upperarm_l')], elbow = rest[at('lowerarm_l')], wrist = rest[at('hand_l')]
  const along = (from: Vec3, to: Vec3) => {
    const d = to.map((x, i) => x - from[i]), length = Math.hypot(...d)
    return (x: number, y: number, z: number) => ((x - from[0]) * d[0] + (y - from[1]) * d[1] + (z - from[2]) * d[2]) / length
  }
  const upper = along(shoulder, elbow), lower = along(elbow, wrist)
  const lowerLength = lower(...wrist), span = upper(...elbow), out = new Float32Array(g.positions.length / 3 * 4)
  for (let v = 0; v < g.positions.length / 3; v++) {
    const i = 3 * v, x = Math.abs(g.positions[i]), y = g.positions[i + 1], z = g.positions[i + 2]
    const t = upper(x, y, z), away = lower(x, y, z), blend = smooth(-0.054, 0.054, (t - span + away) / 2)
    const length = t * (1 - blend) + (span + away) * blend
    // Both sets of coordinates reach the seam independently. Mixing their phases first draws a fan in the armpit.
    const arm = g.arm[v] ?? +(full && x > elbow[0])
    out[v * 4] = shoulder[1] - length
    const fore = away / lowerLength
    const axisZ = (1 - blend) * (shoulder[2] + (elbow[2] - shoulder[2]) * t / span) + blend * (elbow[2] + fore * (wrist[2] - elbow[2]))
    out[v * 4 + 1] = z - axisZ
    out[v * 4 + 2] = arm
    const cross = ((y - wrist[1]) * (wrist[0] - elbow[0]) - (x - wrist[0]) * (wrist[1] - elbow[1])) / lowerLength
    out[v * 4 + 3] = full ? (arm > 0.7 ? cross - 1 : +(v >= g.outer && g.band[v])) : 0
  }
  return out
}
