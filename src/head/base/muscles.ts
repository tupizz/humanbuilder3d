/** The moves of the face as the page adds them up: one table for everybody, in the points of the skin as it is worn, sent once. */
import type { NeckPlan } from '../../person/join.ts'
import { MUSCLES } from '../moods.ts'
import { smoothstep } from '../math.ts'
import type { Base } from './face.ts'
import { jawMoves, rimOf, type Inner } from './mouth.ts'

export interface Muscles {
  names: string[]
  /** the first entry of each muscle, and one past the last */
  start: Uint32Array
  /** which point of the worn skin each entry moves, and by how many `unit`s of its muscle, 3 numbers each */
  at: Uint16Array
  by: Int16Array
  unit: Float32Array
  /** what a jaw that opens all the way does to the parts in the mouth */
  jaw: Record<Inner, Float32Array>
  /** the edges of the lips that touch when they are shut, from one corner to the other: upper and lower points of the worn skin */
  rim: Uint16Array
  /** For a lid that shuts while the face moves: points of the upper lid, the two on the edge of the lower one that each comes to lie on, how near it is to the second, and how much of its way it goes when the eye shuts */
  lids: { at: Uint16Array; on: Uint16Array; along: Float32Array; much: Float32Array }
}

/** Less than this is not a move, metres. */
const LEAST = 1.5e-5
/** Rounds of evening out: the model tells a move in steps of up to a quarter of a millimetre, and light would show each of them. */
const ROUNDS = 12

/** The upper lids, by what a shut eye does to them. */
function lidsOf({ surfaces: { skin }, tables: { template, expression: { data, scale, shape }, lines }, expressions, zone }: Base, worn: Int32Array): Muscles['lids'] {
  const at: number[] = [], on: number[] = [], along: number[] = [], much: number[] = [], place = new Map([...skin.vertices].map((v, i) => [v, i]))
  let from = 0
  const edges = lines.shape.map((n) => Array.from(lines.data.subarray(from, (from += n)), (v) => place.get(v)!))
  for (const [eye, side] of ['l', 'r'].entries()) {
    const row = expressions.indexOf(`eyes_closed_${side}`), rest = (v: number, k: number) => template.data[skin.vertices[v] * 3 + k] * template.scale![0], goes = (v: number, k: number) => data[(row * shape[1] + skin.vertices[v]) * 3 + k] * scale![row], way = (v: number) => Math.hypot(goes(v, 0), goes(v, 1), goes(v, 2))
    const upper = [...edges[eye * 2]].sort((a, b) => rest(a, 0) - rest(b, 0)), lower = [...edges[eye * 2 + 1]].sort((a, b) => rest(a, 0) - rest(b, 0)), below = new Set(lower)
    /** the two of an edge on both sides of a place, and how near it is to the second */
    const between = (edge: number[], x: number, where: (v: number) => number) => { const i = Math.max(1, edge.findIndex((v, n) => n > 0 && (where(v) >= x || n === edge.length - 1))), [a, b] = [edge[i - 1], edge[i]]; return { a, b, t: Math.min(1, Math.max(0, (x - where(a)) / (where(b) - where(a)))) } }
    for (let v = 0; v < zone.length; v++) {
      if (below.has(v) || way(v) < 0.0002 || goes(v, 1) > 0) continue
      const { a, b, t } = between(upper, rest(v, 0), (w) => rest(w, 0)), edge = rest(a, 1) + t * (rest(b, 1) - rest(a, 1))
      // the lower lid gives way a little when the eye shuts, and stays with itself
      if (rest(v, 1) < edge - 0.0005) continue
      const { a: c, b: d, t: s } = between(lower, rest(v, 0) + goes(v, 0), (w) => rest(w, 0) + goes(w, 0))
      at.push(worn[v]), on.push(worn[c], worn[d]), along.push(s)
      much.push(Math.min(1, way(v) / Math.max(0.0005, way(a) + t * (way(b) - way(a)))))
    }
  }
  return { at: Uint16Array.from(at), on: Uint16Array.from(on), along: Float32Array.from(along), much: Float32Array.from(much) }
}

export function muscles(base: Base, plan: NeckPlan): Muscles {
  const { surfaces: { skin }, tables: { expression: { data, scale, shape } }, expressions, zone } = base, count = zone.length, first = plan.cut.length
  const near: number[][] = Array.from({ length: count }, () => [])
  for (let t = 0; t < skin.indices.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) near[skin.indices[t + a]].push(skin.indices[t + b])
  // below the jaw the skin belongs more and more to the neck, which does not move with the face
  const worn = new Int32Array(count).fill(-1), free = new Float32Array(first + plan.own.length).fill(1)
  plan.own.forEach((v, i) => (worn[v] = first + i))
  for (const { vertex, rule } of plan.neck) if (vertex < free.length) free[vertex] = 1 - smoothstep(0, 1, rule)
  const start = new Uint32Array(MUSCLES.length + 1), at: number[] = [], by: number[] = [], unit = new Float32Array(MUSCLES.length)
  MUSCLES.forEach((name, m) => {
    const row = expressions.indexOf(name), grain = scale![row], from = row * shape[1] * 3
    if (row < 0) throw new Error(`the head knows no move ${name}`)
    const told = Float32Array.from({ length: count * 3 }, (_, i) => grain * data[from + skin.vertices[(i / 3) | 0] * 3 + (i % 3)]), stirs = new Uint8Array(count)
    for (let v = 0; v < count; v++) if (told[v * 3] || told[v * 3 + 1] || told[v * 3 + 2]) { stirs[v] = 1; for (const w of near[v]) stirs[w] = 1 }
    const points = [...stirs.keys()].filter((v) => stirs[v])
    let now = told.slice(), next = now.slice()
    // each point may go wherever the steps leave it, and goes to the middle of those around it
    for (let round = 0; round < ROUNDS; round++) {
      for (const v of points) for (let k = v * 3; k < v * 3 + 3; k++) {
        let sum = 0
        for (const w of near[v]) sum += now[w * 3 + k - v * 3]
        next[k] = Math.min(told[k] + grain / 2, Math.max(told[k] - grain / 2, (now[k] + sum / near[v].length) / 2))
      }
      ;[now, next] = [next, now]
    }
    let most = 0
    for (const v of points) for (let k = v * 3; k < v * 3 + 3; k++) most = Math.max(most, Math.abs(now[k]))
    unit[m] = most / 32767
    for (const v of points) {
      const to = worn[v], share = free[to]
      if (to < 0 || Math.hypot(now[v * 3], now[v * 3 + 1], now[v * 3 + 2]) * share < LEAST) continue
      at.push(to)
      for (let k = 0; k < 3; k++) by.push(Math.round((now[v * 3 + k] * share) / unit[m]))
    }
    start[m + 1] = at.length
  })
  return { names: MUSCLES, start, at: Uint16Array.from(at), by: Int16Array.from(by), unit, jaw: jawMoves(base), rim: Uint16Array.from(rimOf(base), (v) => worn[v]), lids: lidsOf(base, worn) }
}
