/**
 * The standing hip, waist to mid-thigh: where every cage vertex of that region lies. The pelvis is read as
 * level outlines and the thigh as outlines round its own axis; the two pass into each other between the crotch
 * and the hip bone. On them run the named lines: the groin from the hip bone to the pubis, the cleft, the roll
 * under the buttock and the fold it ends in.
 */
import type { Measures } from '../person/measure.ts'
import { clamp, mix, type Person } from '../person/person.ts'
import type { Vec3 } from '../person/vec.ts'
import { curve, ROUND, type Thigh, type Trunk, under } from './surface.ts'

type Keys = [number, number][]

export const ease = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

const DEG = Math.PI / 180

export interface Hip {
  /** trunk vertex of rows 0 to 4 at a column counted from the front, 0 to 18 */
  trunk(row: number, column: number): Vec3
  /** strip rows 1 to 13, from the middle (0) to the left edge (4) */
  strip(row: number, i: number): Vec3
  /** leg loops 1 to 9; `start` is the vertex of the groin line in the same column */
  leg(loop: number, k: number, start: Vec3): Vec3
}

export function drawHip(person: Person, m: Measures, trunk: Trunk, thigh0: Thigh, lowY: number): Hip {
  const s = m.stature / 1.7
  const h = m.heights
  const yCrotch = h.crotch, ySeat = h.buttock
  const yBone = h.iliocristale - 0.085 * s
  const yFold = yCrotch - (mix(0.016, 0.014, person.sex) - 0.03 * clamp(person.fat - mix(0.3, 0.16, person.sex), 0, 0.3)) * s
  const yEnd = thigh0.y

  const { x: cx, z: cz, wide: hw, deep: hd } = thigh0
  const zBack = cz - hd
  /** thighs that touch press flat against each other */
  const press = 0.008 * s * (1 - clamp((0.17 - person.fat) / 0.08, 0, 1) * person.sex)
  const outer = cx + hw

  /** distance from the thigh's axis to its skin, angle zero in front and ninety outwards */
  const thigh = (y: number, phi: number) => {
    const down = clamp((yCrotch - y) / (yCrotch - yEnd), 0, 1)
    const e = ROUND
    const sin = Math.abs(Math.sin(phi)), cos = Math.abs(Math.cos(phi))
    const wide = hw, deep = hd
    return under(phi, down) * ((sin / wide) ** e + (cos / deep) ** e) ** (-1 / e)
  }
  /** the same distance to the outline of the pelvis, found along the ray */
  const pelvis = (y: number, phi: number) => {
    const side = trunk.get(y)
    const sin = Math.sin(phi), cos = Math.cos(phi)
    let low = 0, high = 0.5
    for (let i = 0; i < 18; i++) {
      const r = (low + high) / 2
      const x = cx + r * sin, z = cz + r * cos
      const u = Math.abs(x) / side.a
      const inside = u < 1 && z < trunk.z(y, x, 1) && z > trunk.z(y, x, -1)
      if (inside) low = r
      else high = r
    }
    return low
  }
  const shell = (y: number, phi: number): Vec3 => {
    const outward = ease(-0.75, 0.1, Math.sin(phi))
    const behind = ease(0.3, -0.5, Math.cos(phi))
    const up = mix(ease(yCrotch, yCrotch + 0.06 * s, y), ease(yEnd, mix(yBone - 0.02 * s, ySeat + 0.005 * s, behind), y), outward)
    const t = thigh(y, phi)
    const r = up > 0 ? mix(t, pelvis(y, phi), up) : t
    return [cx + r * Math.sin(phi), y, cz + r * Math.cos(phi)]
  }

  // behind: from the fullest height the buttock rolls under in a quarter ellipse and ends in the valley of the fold
  const drop = ySeat - yFold
  /** the valley, deepest in by the cleft */
  const valley = (x: number) => mix(zBack + 0.03 * s, zBack + 0.006 * s, ease(0, 0.045 * s, x))
  const seatZ = (x: number) => trunk.z(ySeat, x, -1)
  const roll = (y: number, x: number) => {
    if (y >= ySeat) return trunk.z(y, x, -1)
    const f = clamp((ySeat - y) / drop, 0, 1)
    return valley(x) + (seatZ(x) - valley(x)) * Math.sqrt(1 - f * f)
  }

  const y0: Keys = [[0, yCrotch + 0.115 * s], [4, yBone], [9, h.trochanter + 0.06 * s], [14, ySeat + 0.065 * s], [18, ySeat + 0.085 * s]]
  const strip = (row: number, i: number): Vec3 => {
    if (row <= 5) {
      const t = row / 5
      const bone: Vec3 = at(0, 4)
      const pubis: [number, number] = [0.027 * s, yCrotch + 0.026 * s]
      const x = mix(bone[0], pubis[0], t), yEdge = mix(yBone, pubis[1], t ** 0.92)
      const yMiddle = mix(y0[0][1], yCrotch + 0.018 * s, t)
      const u = i / 4
      const y = yMiddle + (yEdge - yMiddle) * u ** 1.6
      return [x * u, y, trunk.z(y, x * u, 1)]
    }
    if (row <= 8) {
      const [z, x] = [[0.05, 0.015], [0.004, 0.01], [-0.045, 0.011]][row - 6]
      const u = i / 4
      return [x * s * u, yCrotch - 0.003 * s * u * u, z * s]
    }
    const n = row - 9
    const x = [0.018, 0.034, 0.057, 0.087, 0.12][n] * (outer / 0.17)
    const share = [0, 0.13, 0.38, 0.7, 1][i]
    const yEdge = yCrotch + [0.001, 0.021, 0.045, 0.071, 0.093][n] * s
    const yMiddle = yCrotch + [0.004, 0.026, 0.052, 0.079, 0.105][n] * s
    const y = mix(yMiddle, yEdge, share ** 1.5)
    return [x * share, y, roll(y, x * share)]
  }
  const at = (row: number, column: number): Vec3 => {
    const from = curve(y0, column)
    const { heavy, low } = trunk.belly
    const ahead = heavy * ease(10.5, 2, column)
    // under a heavy belly the rows go round the dome, from the crease it rests on to its fullest height
    const even = row / 4, round = 1 - Math.cos((row / 4) * (Math.PI / 2))
    const y = from + (lowY - from) * mix(even, round, ahead)
    const sin = Math.sin(column * 10 * DEG)
    const { a, e } = trunk.get(y)
    const x = column === 0 || column === 18 ? 0 : a * sin ** (2 / e)
    if (column > 9) return [x, y, trunk.z(y, x, -1)]
    const lift = mix(curve(y0, column) - y0[0][1], from - low, ahead)
    const hang = 0.014 * s * ahead * [0, 1, 0.8, 0.3, 0][row]
    return [x, y - hang, trunk.z(y, x, 1, lift * ease(0, 0.3, ahead + 0.0001))]
  }
  const leg = (loop: number, k: number, start: Vec3): Vec3 => {
    const t = loop / 9
    const target = 15 * (k + 1) * DEG
    let from = Math.atan2(start[0] - cx, start[2] - cz)
    while (from < target - Math.PI) from += 2 * Math.PI
    while (from > target + Math.PI) from -= 2 * Math.PI
    const phi = mix(from, target, ease(0, 0.75, t) * 0.7 + 0.3 * t)
    const y = mix(start[1], yEnd, t)
    // the thigh leaves the groin line where that line lies and finds its own outline further down
    const own = shell(start[1], from), keep = 1 - ease(0, mix(0.22, 0.6, ease(-0.8, 0, Math.sin(from))), t)
    const drawn = shell(y, phi)
    const plain: Vec3 = [drawn[0] + (start[0] - own[0]) * keep, y, drawn[2] + (start[2] - own[2]) * keep]
    const amount = [0, 0, 0.25, 0.8, 1, 1, 0.9, 0.35][k - 9] ?? 0
    if (amount <= 0) return plain
    // the rows here follow the roll: two on the buttock, upper lip, valley, lower lip, then the thigh
    const rise = yFold + 0.006 * s * clamp(12.5 - k, 0, 3)
    const f0 = Math.asin(clamp((ySeat - start[1]) / (ySeat - rise), -0.2, 0.95))
    const f = mix(f0, Math.PI / 2, [0, 0.36, 0.66, 0.86, 1][Math.min(loop, 4)])
    const fy = loop <= 4 ? ySeat - (ySeat - rise) * Math.sin(f) : mix(rise, yEnd, [0.17, 0.36, 0.56, 0.78, 1][loop - 5])
    const end = shell(rise - 0.02 * s, target)
    const x = loop <= 4 ? mix(start[0], end[0], loop / 4) : shell(fy, target)[0]
    let z: number
    if (loop <= 4) {
      const share = Math.cos(f) / Math.max(0.05, Math.cos(f0))
      const v = k >= 15 ? mix(valley(x), end[2] + 0.006 * s, k === 15 ? 0.6 : 1) : valley(x)
      z = v + (start[2] - v) * share
    } else z = shell(fy, target)[2] - (loop === 5 ? 0.0015 * s : 0)
    return [mix(plain[0], x, amount), mix(plain[1], fy, amount), mix(plain[2], z, amount)]
  }
  return { trunk: at, strip, leg: (loop, k, start) => {
    const p = leg(loop, k, start)
    const inner = ease(0.03 * s, 0, p[0]) * ease(0, 3, loop)
    return [Math.max(0.0013, p[0] - press * inner), p[1], p[2]]
  } }
}
