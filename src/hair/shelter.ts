// Which locks keep the ear hidden while only the start of the list is drawn.
import type { V3 } from '../head/math.ts'
import { shareAt } from './far.ts'
import { isFlat, isLock, isRope, type Strand } from './strand.ts'

/** A lock as it is drawn: xyz per point and half its width there. */
export interface Drawn { points: number[]; half: number[] }

/** A point of the skin of an ear and its way out. */
export interface Spot { p: V3; n: V3 }

/** Degrees from straight ahead, to either side, from which the ear has to stay hidden. */
const SEEN = [35, 60, 90, 120]
/** How much wider than they are the locks stand when a share of the list ends; from each to the next the ear is closed by the locks drawn at its start. */
const WIDER = [3, 2.2, 1.6, 1.25, 1]
/** share of a lock's width that hides what is behind it: its outermost hairs lie by themselves */
const DENSE = 0.8
/** metres from one spot to the next */
const APART = 0.005

/** Spots all over both ears, some millimetres apart. */
export function spotsOf(positions: Float32Array, normals: Float32Array, isEar: (vertex: number) => boolean): Spot[] {
  const met = new Map<string, Spot>()
  for (let v = 0; v < positions.length / 3; v++) {
    if (!isEar(v)) continue
    const p: V3 = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]], key = p.map((x) => Math.floor(x / APART)).join()
    if (!met.has(key)) met.set(key, { p, n: [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]] })
  }
  return [...met.values()]
}

/** metres from a spot within which even the widest lock hides it */
const REACH = 0.02

/** How many times as wide a lock has to be to hide a spot from someone who looks from `to`; Infinity if it passes behind it or far from it. */
function needed({ points: P, half }: Drawn, p: V3, to: V3): number {
  let near = Infinity
  for (let i = 3; i < P.length; i += 3) {
    if (Math.min(P[i - 2], P[i + 1]) > p[1] + REACH || Math.max(P[i - 2], P[i + 1]) < p[1] - REACH) continue
    const ax = P[i - 3] - p[0], ay = P[i - 2] - p[1], az = P[i - 1] - p[2], bx = P[i] - P[i - 3], by = P[i + 1] - P[i - 2], bz = P[i + 2] - P[i - 1]
    // Seen along `to` only what lies across it counts.
    const a = ax * to[0] + az * to[2], b = bx * to[0] + bz * to[2], cx = ax - a * to[0], cz = az - a * to[2], dx = bx - b * to[0], dz = bz - b * to[2], long = dx * dx + by * by + dz * dz
    const t = long ? Math.max(0, Math.min(1, -(cx * dx + ay * by + cz * dz) / long)) : 0
    if (a + b * t > 0) near = Math.min(near, ((cx + dx * t) ** 2 + (ay + by * t) ** 2 + (cz + dz * t) ** 2) / (half[i / 3 - 1] + (half[i / 3] - half[i / 3 - 1]) * t) ** 2)
  }
  return Math.sqrt(near) / DENSE
}

/**
 * The order in which the locks are drawn, as places in `strands`: as they come, but those that hide an ear early enough that any start of the list hides what all of them hide.
 * Left to chance, the first lock over an ear may come after an eighth of the list, and on a screen of few pixels no more is drawn.
 * `size` is the share of the whole list that each takes.
 */
export function sheltered(strands: Strand[], size: (i: number) => number, drawn: (i: number) => Drawn, spots: Spot[]): number[] {
  const low = Math.min(...spots.map(({ p }) => p[1])) - REACH, high = Math.max(...spots.map(({ p }) => p[1])) + REACH, aside = Math.min(...spots.map(({ p }) => Math.abs(p[0])))
  const near = strands.flatMap((s, i) => {
    if (!isLock(s.column)) return []
    for (let k = 0; k < s.points.length; k += 3) if (s.points[k + 1] > low && s.points[k + 1] < high && Math.abs(s.points[k]) > aside) return [i]
    return []
  })
  const lines = near.map(drawn)
  /** for each spot from each direction: how much wider each of those locks has to be to hide it */
  const looks = SEEN.flatMap((angle) => spots.flatMap(({ p, n }) => {
    const a = (angle * Math.PI) / 180, to: V3 = [Math.sign(p[0]) * Math.sin(a), 0, Math.cos(a)]
    if (n[0] * to[0] + n[2] * to[2] < 0.1) return []
    const wide = lines.map((line) => (line.points[line.points.length - 3] * p[0] > 0 ? needed(line, p, to) : Infinity))
    // What all of them leave open is meant to be seen.
    return wide.some((w) => w <= 1) ? [wide] : []
  }))
  const taken: number[] = [], rounds: { from: number; picks: number[] }[] = []
  WIDER.forEach((wider, round) => {
    const picks: number[] = [], open = new Set(looks.filter((wide) => !taken.some((k) => wide[k] <= wider)))
    while (open.size) {
      let best = -1, most = 0
      near.forEach((_, k) => { let hides = 0; for (const wide of open) if (wide[k] <= wider) hides++; if (hides > most) (most = hides), (best = k) })
      if (best < 0) break
      for (const wide of open) if (wide[best] <= wider) open.delete(wide)
      taken.push(best)
      picks.push(near[best])
    }
    rounds.push({ from: round ? shareAt(WIDER[round - 1]) : 0, picks })
  })
  if (!taken.length) return strands.map((_, i) => i)
  const early = new Set(taken.map((k) => near[k])), out: number[] = []
  let done = 0
  const put = (i: number) => { out.push(i); done += size(i) }
  strands.forEach((_, i) => {
    if (early.has(i)) return
    while (rounds.length && done + size(i) > rounds[0].from && !isRope(strands[i].column) && !isFlat(strands[i].column)) rounds.shift()!.picks.forEach(put)
    put(i)
  })
  rounds.forEach((r) => r.picks.forEach(put))
  return out
}
