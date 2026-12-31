/** The moves of the face as the page adds them up: one table for everybody, in the points of the skin as it is worn, sent once. */
import type { NeckPlan } from '../../person/join.ts'
import { MUSCLES } from '../moods.ts'
import { smoothstep } from '../math.ts'
import type { Base } from './face.ts'
import { jawMoves, type Inner } from './mouth.ts'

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
}

/** Less than this is not a move, metres. */
const LEAST = 1.5e-5
/** Rounds of evening out: the model tells a move in steps of up to a quarter of a millimetre, and light would show each of them. */
const ROUNDS = 12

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
  const place = new Map([...skin.vertices].map((v, i) => [v, worn[i]])), x = (v: number) => base.tables.template.data[v * 3] * base.tables.template.scale![0]
  const rim = [...new Map(base.seal.pairs.map((pair) => [Math.round(x(pair.upper) / 0.0008), pair])).values()].sort((a, b) => x(a.upper) - x(b.upper)).flatMap(({ upper, lower }) => [place.get(upper)!, place.get(lower)!])
  return { names: MUSCLES, start, at: Uint16Array.from(at), by: Int16Array.from(by), unit, jaw: jawMoves(base), rim: Uint16Array.from(rim) }
}
