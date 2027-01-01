/** The same last as the closed shoe, with a shaped outsole, a separate tongue, stays and flat crossed laces. */
import { LAST_SHAPE, SHOE_VERTICES } from '../body/shoe.ts'
import type { JoinedPerson } from '../person/join.ts'
import type { Vec3 } from '../person/vec.ts'
import { fair, spaceEvenly } from './edges.ts'
import { at, smooth, type Anchors } from './drape.ts'

export interface Layer {
  boot?: boolean
  /** worn with shorts, so that the whole opening is in sight */
  short?: boolean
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

/** Surface rows per station, from the tread to the lining. */
export const upperRows = (boot: boolean) => boot ? 18 : 14
type Point = [x: number, y: number, z: number, shin: number]
const mix = (a: number, b: number, w: number) => a + (b - a) * w
const between = (a: Point, b: Point, w: number) => a.map((v, k) => mix(v, b[k], w)) as Point

// Each shaft is sized from the same last as its upper, including on a
// wearer whose foot length and leg length vary in opposite directions.
export function shaftHeight(skin: Float32Array, rest: Vec3[], side: number, short: boolean) {
  const { sole, ring, toe } = LAST_SHAPE
  const heel = (skin.length / 3 - (side > 0 ? 2 : 1) * SHOE_VERTICES + sole * ring) * 3 + 2
  const size = (skin[heel + toe * 3] - skin[heel]) / 0.275
  return rest[at(side > 0 ? 'foot_l' : 'foot_r')][1] + (short ? 0.106 : 0.048) * size
}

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
      const toe = smooth(rest[ball][2] - 0.041 * size, rest[ball][2] + 0.041 * size, z) * (1 - shin)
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
    const around = ring
    const ankle = rest[foot], height = shaftHeight(skin, rest, side, short)
    // Fit the top to the actual calf. A shoe opening projected upwards gapes behind the leg.
    const section: number[] = []
    if (boot) for (let v = 0; v < skin.length - 6 * SHOE_VERTICES; v += 3) {
      if (side * skin[v] > 0 && Math.abs(skin[v + 1] - height) < 0.022) section.push(v)
    }
    const center = (k: number) => section.length ? section.reduce((s, v) => s + skin[v + k], 0) / section.length : ankle[k]
    const cx = center(0), cz = center(2)
    const cut = Array.from({ length: around }, (_, i) => {
      const k = i, z = p(sole, k, 2), t = (z - heel) / (tip - heel)
      const back = smooth(0.5, 0.05, t), front = smooth(0.72, 1, t)
      const soleY = (boot ? 0.025 + 0.012 * back : 0.021 + 0.009 * back) * size
      const outline = (y: number, out: number): Point => [
        rest[foot][0] + (p(sole, k, 0) - rest[foot][0]) * out, y,
        mix(heel + 0.46 * (tip - heel), z, out), 0,
      ]
      const body = (row: number, flare: number, lift: number): Point => [
        mix(rest[foot][0], p(row, k, 0), flare), p(row, k, 1) + lift * size,
        p(row, k, 2) * (1 + (flare - 1) * (row === collar ? (p(row, k, 2) < 0 ? 0.4 : 1) : 0.16)), 0,
      ]
      const lip = body(collar, boot ? 1.13 : 1.25, boot ? 0.015 : 0.012 + 0.008 * back + 0.007 * front)
      lip[2] += size * (0.004 * front - 0.006 * back)
      // The padded heel follows the shin while the toe stays with the foot.
      lip[3] = boot ? 0.37 : 0.24 + 0.36 * back
      const rows: Point[] = [
        outline(0, 0.99), outline(0.004 * size, 1.027), outline(soleY - 0.004 * size, 1.027),
        outline(soleY, 1.018), outline(soleY + 0.002 * size, 1.004), body(7, 1.06, 0.004),
        body(9, 1.085, 0.007), body(10, 1.11, 0.009), body(11, 1.13, 0.01), body(12, 1.14, 0.012), lip,
      ]
      const shades = boot ? [0.14, 0.16, 0.18, 0.48, 0.92, 0.8, 0.92, 1, 1, 0.97, 0.86] : [0.56, 0.62, 0.96, 1, 0.8, 1, 1, 0.9, 1, 1, 0.92]
      const cream = boot ? [0, 0, 0, 0.05, 0, 0, 0, 0, 0, 0, 0] : [0.95, 0.95, 0.95, 0.93, 0, 0, 0, 0, 0, 0, 0]
      for (let j = 5; j < 10; j++) {
        // A firm counter covers the heel. It wraps a little further at sole level.
        rows[j][2] -= 0.006 * back * size
        rows[j][3] = lip[3] * smooth(6, 10, j)
        const counter = smooth(0.39 - j * 0.017, 0.28 - j * 0.017, t)
        shades[j] *= 1 - 0.38 * counter
      }
      // A curved transition from the welt into the toe box. The rear counter also
      // turns into the padded rim gradually instead of ending at a single corner.
      const roll = between(rows[4], rows[6], 0.55)
      roll[2] += (0.008 * front - 0.003 * back) * size
      roll[1] += 0.004 * size
      rows[5] = roll
      rows[6] = between(rows[6], between(roll, rows[7], 0.5), 0.32)
      rows[9] = between(rows[8], lip, 0.58)
      rows[9][0] += (lip[0] - ankle[0]) * 0.055
      rows[9][2] -= 0.004 * size * back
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
      // A bare heel turns outwards when the ankle bends on stairs.
      // Extend the padding up the counter and blend it into the sides.
      for (let j = 6; j < rows.length; j++) {
        const rear = smooth(0.35, 0.04, t) * smooth(5, 8, j)
        rows[j][2] -= rear * size * (boot ? 0.0025 : 0.0038)
      }
      const end = rows.at(-1)!, last = rows[rows.length - 2]
      last[1] = mix(last[1], end[1] - 0.006 * size, boot ? 1 : 0.65)
      const midX = boot ? cx : ankle[0], midZ = boot ? cz : ankle[2]
      for (const [width, down, dark] of [[0.84, boot ? 0.003 : 0.0004, 0.51], [0.58, 0.019, 0.16]]) {
        rows.push([mix(midX, end[0], width), end[1] - down * size, mix(midZ, end[2], width), end[3]])
        shades.push(dark)
        cream.push(0)
      }
      // One more section around the turn into the toe. Round the counter into
      // the shaft without changing the footprint or the position of the ankle.
      if (boot) for (let j = 7; j <= 10; j++) {
        rows[j] = between(rows[j], between(rows[j - 1], rows[j + 1], 0.5), back * 0.82)
      }
      const toeRoll = between(rows[4], rows[5], 0.6)
      toeRoll[2] += 0.0025 * size * front
      toeRoll[1] += 0.001 * size * front
      rows[5] = between(rows[5], between(toeRoll, rows[6], 0.5), 0.56 * front)
      rows.splice(5, 0, toeRoll)
      shades.splice(5, 0, mix(shades[4], shades[5], 0.6))
      cream.splice(5, 0, 0)
      return { rows, shades, cream, soleY }
    })
    // The last is sampled densely over the toes and sparsely at the heel. Work
    // by arc length so both sides of the rounded opening have the same finish.
    const loop = cut.map((_, i) => i)
    for (let j = 0; j < cut[0].rows.length; j++) {
      const p = Float32Array.from(cut.flatMap(({ rows }) => rows[j].slice(0, 3)))
      // Space the opening uniformly. Along the ground keep more points on
      // the tight curves at the toe and heel, fewer along the flat sides.
      const by = j < 5 ? 0.27 : smooth(4, 10, j)
      spaceEvenly(p, loop, 22, by)
      for (const span of [0.018, 0.014, 0.01, 0.008]) fair(p, loop, span)
      if (j >= 8) for (const span of [0.012, 0.009]) fair(p, loop, span)
      for (let i = 0; i < cut.length; i++) for (let c = 0; c < 3; c++) cut[i].rows[j][c] = p[i * 3 + c]
    }
    const sections = cut.map(({ rows, shades, cream, soleY }) => {
      // The thin rows at the heel bunch up when the foot points down.
      // Spread the bend by height over the entire flexible upper, after
      // smoothing. Keep the tread on the foot and the lining on the lip.
      if (!boot) {
        const lip = rows[rows.length - 3], welt = rows[4][1]
        for (let j = 5; j < rows.length - 3; j++) {
          const rise = (rows[j][1] - welt) / (lip[1] - welt)
          rows[j][3] = lip[3] * Math.max(0, Math.min(1, rise))
        }
      }
      const ids = rows.map((q, j) => {
        const toe = (q[2] - heel) / (tip - heel)
        const seam = j < 4 ? (q[1] - soleY) : j <= 9 ? (toe - 0.77) * 0.275 : 1
        return point(q, shades[j], cream[j], seam)
      })
      return { rows, ids }
    })
    for (let l = 0; l < 3; l++) {
      const by = [1, 3, 4][l], rows = sections[0].rows.length
      const draw = l === 0 ? Array.from({ length: rows }, (_, i) => i) :
        [0, 2, ...(l === 1 ? [3] : []), 4, 7, 9, 11, ...(boot ? (l === 1 ? [13, 14, 15] : [13, 15]) : []), rows - 1]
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
      const row = Math.floor(v), along = (i: number) => between(sections[i].rows[row + 1], sections[i].rows[row + 2], v - row)
      const center = along(around / 2), width = (0.027 - 0.009 * smooth(7, 11, v)) * size, target = center[0] + side * u * width
      const sign = Math.sign(u) || 1
      let a = center, b = center
      for (let i = 1; i <= 14; i++) {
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
        return [-1, 1].map((side) => point(surface(tape ? u : u + side * half, tape ? v + side * half * Math.sign(to - from) : v, tape ? rise * (0.84 + 0.16 * Math.sin(Math.PI * w)) : rise), shade, cream))
      })
      for (let l = 0; l < 3; l++) {
        const by = [1, 2, 4][l]
        for (let i = by; i <= steps; i += by) {
          const [a, b] = rows[i - by], [d, c] = rows[i]
          if (tape) quad(l, a, b, c, d)
          else quad(l, d, c, b, a)
        }
      }
    }
    const high = boot ? 12 : 10
    // A separate fabric tongue under the tapes, with a free end above the last crossing.
    const tongue: number[][] = []
    for (let i = 0; i <= 2 * (high - 6); i++) {
      const v = Math.min(high - 0.01, 6.65 + i / 2), top = i === 2 * (high - 6)
      const row = [-1, -0.5, 0, 0.5, 1].map((u) => {
        const p = surface(u, v, 0.0012)
        if (top) p[1] += (0.009 - u * u * 0.003) * size
        return point(p, top ? 0.48 : 0.69, boot ? 0.012 : 0.074)
      })
      tongue.push(row)
      for (let l = 0; l < 2; l++) {
        const by = l + 1
        if (!i || i % by) continue
        const before = tongue[i - by]
        for (let k = by; k < row.length; k += by) quad(l, row[k - by], row[k], before[k], before[k - by])
      }
    }
    for (const s of [-1, 1]) strip(s, s, 6.75, high, 0.25, 0.0022, 0.4, boot ? 0.012 : 0.068)
    for (let i = 7; i < high; i++) {
      strip(-1, 1, i, i + 0.87, 0.105, 0.0036, 1, boot ? 0.24 : 0.95)
      strip(1, -1, i, i + 0.87, 0.105, 0.0044, 1, boot ? 0.24 : 0.95)
    }
    strip(-1, 1, 7, 7, 0.116, 0.0036, 1, boot ? 0.24 : 0.95)
  }
  return { slot: 'shoes', boot, short, positions: Float32Array.from(positions), skinIndex: Uint16Array.from(bones), skinWeight: Float32Array.from(weights), trim: Float32Array.from(trims), lists: lists.map((idx) => Uint32Array.from(idx)) }
}

/**
 * Use the four extremes of the closed sole as anchors during a drag.
 * One transform per foot keeps the tongue, laces and upper together,
 * including points much higher than the foot itself on the boot shaft.
 */
export function resizeShoes(rest: Float32Array, original: Float32Array, now: Float32Array, out: Float32Array) {
  const { ring, sole } = LAST_SHAPE
  function bounds(p: Float32Array, foot: number) {
    const first = p.length - 3 * (foot * SHOE_VERTICES - sole * ring)
    let left = Infinity, right = -Infinity, heel = Infinity, toe = -Infinity
    for (let i = first; i < first + ring * 3; i += 3) {
      left = Math.min(left, p[i]); right = Math.max(right, p[i])
      heel = Math.min(heel, p[i + 2]); toe = Math.max(toe, p[i + 2])
    }
    return { left, heel, width: right - left, length: toe - heel }
  }
  for (const foot of [2, 1]) {
    const a = bounds(original, foot), b = bounds(now, foot), length = b.length / a.length
    for (let i = 0; i < rest.length; i += 3) if ((rest[i] > 0) === (foot === 2)) {
      out[i] = b.left + (rest[i] - a.left) * b.width / a.width
      out[i + 1] = rest[i + 1] * length
      out[i + 2] = b.heel + (rest[i + 2] - a.heel) * length
    }
  }
}
