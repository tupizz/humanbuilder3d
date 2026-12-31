/** The same last as the closed shoe, with a shaped outsole, a separate tongue, stays and flat crossed laces. */
import { LAST_SHAPE, SHOE_VERTICES } from '../body/shoe.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Vec3 } from '../person/vec.ts'
import { at, smooth, type Anchors } from './drape.ts'

export interface Layer {
  reduction?: 'ankles' | 'calves' | 'covered' | 'above'
  slot: 'socks' | 'shoes' | 'over'
  positions: Float32Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
  lists: Uint32Array[]
  /** Brightness, share of undyed yarn, distance to the edge. */
  trim: Float32Array
  from?: Anchors
}

type Point = [x: number, y: number, z: number, shin: number]
const mix = (a: number, b: number, w: number) => a + (b - a) * w
const between = (a: Point, b: Point, w: number) => a.map((v, k) => mix(v, b[k], w)) as Point

/** The boot runs under a long trouser leg. Only the lower part of its shaft can show there. */
export function footwear({ positions: skin }: JoinedPerson, rest: Vec3[], boot: boolean, short: boolean): Layer {
  const positions: number[] = [], bones: number[] = [], weights: number[] = [], trims: number[] = [], lists: number[][] = [[], [], []]
  const { ring, collar, sole, toe } = LAST_SHAPE
  for (const side of [1, -1]) {
    const base = skin.length / 3 - (side === 1 ? 2 : 1) * SHOE_VERTICES
    const p = (row: number, k: number, c: number) => skin[(base + row * ring + (k + ring) % ring) * 3 + c]
    const foot = at(side === 1 ? 'foot_l' : 'foot_r'), ball = at(side === 1 ? 'ball_l' : 'ball_r'), calf = at(side === 1 ? 'calf_l' : 'calf_r')
    const tip = p(sole, toe, 2), heel = p(sole, 0, 2), size = (tip - heel) / 0.275
    const point = ([x, y, z, shin]: Point, shade: number, cream: number, edge = 1) => {
      positions.push(x, y, z)
      const toe = smooth(rest[ball][2] - 0.023 * size, rest[ball][2] + 0.023 * size, z) * (1 - shin)
      bones.push(foot, ball, calf, 0)
      weights.push(1 - shin - toe, toe, shin, 0)
      trims.push(shade, cream, edge)
      return positions.length / 3 - 1
    }
    const quad = (level: number, a: number, b: number, c: number, d: number) => {
      if (side > 0) lists[level].push(a, c, b, a, d, c)
      else lists[level].push(a, b, c, a, c, d)
    }
    // Work from the actual shoe on this foot. Keep the sole at the same ground contact as the foot solver.
    const around = ring / 2
    const ankle = rest[foot], height = ankle[1] + (short ? 0.106 : 0.048) * size
    // Fit the top to the actual calf. A shoe opening projected upwards gapes behind the leg.
    const section: number[] = []
    if (boot) for (let v = 0; v < skin.length - 6 * SHOE_VERTICES; v += 3) {
      if (side * skin[v] > 0 && Math.abs(skin[v + 1] - height) < 0.022) section.push(v)
    }
    const center = (k: number) => section.length ? section.reduce((s, v) => s + skin[v + k], 0) / section.length : ankle[k]
    const cx = center(0), cz = center(2)
    const sections = Array.from({ length: around }, (_, i) => {
      const k = 2 * i, z = p(sole, k, 2), t = (z - heel) / (tip - heel)
      const back = smooth(0.5, 0.05, t), front = smooth(0.72, 1, t)
      const soleY = (boot ? 0.025 + 0.012 * back : 0.021 + 0.009 * back) * size
      const outline = (y: number, out: number): Point => [
        rest[foot][0] + (p(sole, k, 0) - rest[foot][0]) * out, y,
        mix(heel + 0.46 * (tip - heel), z, out), 0,
      ]
      const body = (row: number, flare: number, lift: number): Point => [
        mix(rest[foot][0], p(row, k, 0), flare), p(row, k, 1) + lift * size,
        p(row, k, 2) * (1 + (flare - 1) * (row === collar ? 1 : 0.16)), 0,
      ]
      const lip = body(collar, boot ? 1.13 : 1.16, boot ? 0.015 : 0.009 + 0.009 * back + 0.006 * front)
      lip[2] += size * (0.004 * front - 0.008 * back)
      lip[3] = boot ? 0.37 : 0.24
      const rows: Point[] = [
        outline(0, 0.98), outline(0.005 * size, 1.05), outline(soleY - 0.004 * size, 1.05),
        outline(soleY, 1.04), outline(soleY, 1), body(7, 1.06, 0.004),
        body(9, 1.085, 0.007), body(10, 1.11, 0.009), body(11, 1.13, 0.01), body(12, 1.14, 0.012), lip,
      ]
      const shades = boot ? [0.14, 0.16, 0.18, 0.48, 0.92, 0.8, 0.92, 1, 1, 0.97, 0.86] : [0.56, 0.62, 0.96, 1, 0.8, 1, 1, 0.9, 1, 1, 0.92]
      const cream = boot ? [0, 0, 0, 0.05, 0, 0, 0, 0, 0, 0, 0] : [0.18, 0.22, 0.95, 0.93, 0.06, 0, front * 0.25, front * 0.15, 0, 0, 0]
      for (let j = 5; j < 10; j++) {
        // A firm counter covers the heel. It wraps a little further at sole level.
        rows[j][2] -= 0.009 * back * size
        rows[j][3] = lip[3] * smooth(6, 10, j)
        const counter = smooth(0.39 - j * 0.017, 0.28 - j * 0.017, t)
        shades[j] *= 1 - 0.38 * counter
        if (!boot && j > 6) cream[j] += counter * 0.72
      }
      if (boot) {
        const angle = Math.atan2(lip[0] - ankle[0], lip[2] - ankle[2]), dx = Math.sin(angle), dz = Math.cos(angle)
        const reach = section.reduce((r, v) => Math.max(r, (skin[v] - cx) * dx + (skin[v + 2] - cz) * dz), 0.027)
        for (const [fraction, pad, shade] of [[0.46, 0.009, 0.88], [0.79, 0.009, 1], [0.83, 0.012, 0.39], [1, 0.011, 0.26]]) {
          const r = reach + (short ? pad : 0.008) * size
          const x = mix(lip[0], cx + dx * r, fraction), y = mix(lip[1], height, fraction), z = mix(lip[2], cz + dz * r, fraction)
          rows.push([x, y, z, mix(lip[3], 1, smooth(0, 0.85, fraction))])
          shades.push(shade)
          cream.push(0)
        }
      }
      const end = rows.at(-1)!
      for (const [width, down] of [[0.89, 0.001], [0.57, 0.022]]) {
        rows.push([mix(rest[foot][0], end[0], width), end[1] - down * size, end[2] * width, end[3]])
        shades.push(0.28)
        cream.push(0)
      }
      const ids = rows.map((q, j) => {
        const toe = (q[2] - heel) / (tip - heel)
        const seam = j < 4 ? (q[1] - soleY) : j <= 8 ? (toe - 0.77) * 0.275 : 1
        return point(q, shades[j], cream[j], seam)
      })
      return { rows, ids }
    })
    for (let l = 0; l < 3; l++) {
      const by = [1, 2, 3][l], rows = sections[0].rows.length
      const draw = l === 0 ? Array.from({ length: rows }, (_, i) => i) :
        [0, 2, ...(l === 1 ? [3] : []), 4, 6, 8, 10, ...(boot ? [12, 14] : []), rows - 1]
      for (let i = 0; i < around; i += by) {
        const a = sections[i].ids, b = sections[(i + by) % around].ids
        for (let j = 1; j < draw.length; j++) quad(l, a[draw[j - 1]], b[draw[j - 1]], b[draw[j]], a[draw[j]])
      }
      for (let i = 0; i < around / 2; i += by) {
        const bottom = (k: number) => sections[(k + around) % around].ids[0]
        const a = bottom(i), b = bottom(i + by), c = bottom(-i - by), d = bottom(-i)
        if (a !== d) lists[l].push(...(side > 0 ? [a, c, d] : [a, d, c]))
        if (b !== c) lists[l].push(...(side > 0 ? [a, b, c] : [a, c, b]))
      }
    }
    // Follow the last over the instep. Sampling each crossed tape on the surface keeps it on the tongue when the toe bends.
    const surface = (u: number, v: number, raised: number): Point => {
      const row = Math.floor(v), along = (i: number) => between(sections[i].rows[row], sections[i].rows[row + 1], v - row)
      const center = along(around / 2), width = (0.027 - 0.009 * smooth(7, 11, v)) * size, target = center[0] + side * u * width
      const sign = Math.sign(u) || 1
      let a = center, b = center
      for (let i = 1; i <= 7; i++) {
        b = along(around / 2 - sign * i)
        if ((b[0] - target) * side * sign >= 0) break
        a = b
      }
      const q = between(a, b, Math.min(1, Math.max(0, (target - a[0]) / (b[0] - a[0] || 1))))
      const slope = smooth(7.6, 10.7, v)
      q[1] += raised * size * (1 - slope)
      q[2] += raised * size * (0.22 + 0.78 * slope)
      return q
    }
    const strip = (from: number, to: number, start: number, end: number, half: number, rise: number, shade: number, cream: number) => {
      const tape = from !== to, steps = tape ? 8 : 16
      const rows = Array.from({ length: steps + 1 }, (_, i) => {
        const w = i / steps, u = mix(from, to, w), v = mix(start, end, w)
        return [-1, 1].map((side) => point(surface(tape ? u : u + side * half, tape ? v + side * half * Math.sign(to - from) : v, tape ? rise * (0.43 + 0.57 * Math.sin(Math.PI * w)) : rise), shade, cream))
      })
      for (let l = 0; l < 2; l++) {
        const by = l ? 2 : 1
        for (let i = by; i <= steps; i += by) {
          const [a, b] = rows[i - by], [d, c] = rows[i]
          if (tape) quad(l, a, b, c, d)
          else quad(l, d, c, b, a)
        }
      }
    }
    const high = boot ? 12 : 10
    for (const s of [-1, 1]) strip(s, s, 6.75, high, 0.25, 0.0018, 0.44, boot ? 0.015 : 0.26)
    for (let i = 7; i < high; i++) {
      strip(-1, 1, i, i + 0.87, 0.105, 0.0028, 1, boot ? 0.24 : 0.95)
      strip(1, -1, i, i + 0.87, 0.105, 0.0036, 1, boot ? 0.24 : 0.95)
    }
    strip(-1, 1, 7, 7, 0.116, 0.0023, 1, boot ? 0.24 : 0.95)
  }
  return { slot: 'shoes', positions: Float32Array.from(positions), skinIndex: Uint16Array.from(bones), skinWeight: Float32Array.from(weights), trim: Float32Array.from(trims), lists: lists.map((idx) => Uint32Array.from(idx)) }
}
