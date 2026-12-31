/**
 * The inside of a mouth for somebody who opens it. At rest gums and teeth are fitted under a face that does nothing (`settle` in face.ts); a chin that comes down or a lip that is drawn
 * wide lies elsewhere, and they would come through it. Teeth belong to the bone, so they are not bent for each expression: once for a person the rows are drawn in to where no expression reaches them.
 */
import { MOODS, expressionOf, type MoodName } from '../moods.ts'
import { Region } from '../cage.ts'
import type { Part } from '../parts.ts'
import { smoothstep, type V3 } from '../math.ts'
import { compile, subdivide, type Matrix } from '../subdivide.ts'
import type { Base, Built, Expression } from './face.ts'

export const INNER = ['upper', 'lower', 'gums', 'tongue'] as const
export type Inner = (typeof INNER)[number]
/** What is seen between the lips, at rest; and how far each point of the lining goes in, by its place in the skin of the head. */
export interface Mouth { /** `along` is where on its tooth a point lies, 0 in the gum and 1 on the edge that bites */ parts: Record<Inner, Part & { along?: Float32Array }>; lining: { at: Uint16Array; by: Float32Array } }

/** How deep under the skin they lie at the least, and how far before it they can stand and still be meant, metres. */
const UNDER = 0.001, MOST = 0.006
/** An upper tooth may stand before the lower lip. One that only just does would lie half in it, and goes behind it. */
const BITTEN = UNDER + 0.0012
/** By how much a row of teeth is made narrower and set back at the most. */
const NARROW = 0.1, BACK = 0.003
/** The maps of the skin: metres from one place to the next, how far they reach from the middle of the lips, and the sides they are seen from, in degrees. */
const STEP = 0.0005, WIDE = 0.052, UP = 0.028, DOWN = 0.05, ACROSS = Math.round((2 * WIDE) / STEP), HIGH = Math.round((UP + DOWN) / STEP), VIEWS = [0, -50, 50, -25, 25]

/** Two expressions at once: of each move as much as the one that has more of it. While one goes over into the other nobody has more. */
export const together = (a: Expression, b: Expression): Expression => { const out = { ...a }; for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, v); return out }
/** Everything a face can come to: each expression at its full strength, and every two of them. */
export const reaches = (): Expression[] => { const all = (Object.keys(MOODS) as MoodName[]).map((name) => expressionOf(name)); return all.flatMap((a, i) => [a, ...all.slice(i + 1).map((b) => together(a, b))]) }

type Row = 'upper' | 'lower'
interface Tooth { points: number[]; /** where along the row, metres to the left, and how far forward, on the average head */ x: number; z: number }
interface Drawn { indices: Uint32Array; along?: Float32Array; canines?: number[][]; premolars?: number[][]; /** those behind the canines, with the ones before and behind each, and how much of them is laid bare */ covered?: { own: number[]; beside: [number[], number[]]; higher: number }[]; /** the points of each tooth as they are drawn, and what has become of each point of the model */ made?: number[][]; now?: number[]; /** makes the points of these triangles from those of the model */ from?: Matrix }
/** What is the same in every mouth. */
interface Plan { teeth: Record<Row, Tooth[]>; drawn: Record<Inner, Drawn>; lowGum: Uint8Array; /** the skin over each row, and the red of its lip */ skins: Record<Row, { outer: Uint32Array; lips: Uint32Array }>; lining: number[]; rim: number[]; /** the wall behind the edge of each lip: which of the lining, how much it listens, and how far it stays off that edge */ shelf: { i: number; v: number; low: boolean; much: number; under: number }[]; points: Uint32Array; /** where the edge of the gum meets a tooth: the point of the gum, the row, its tooth, and which of the points drawn it is */ hem: { gum: number; row: Row; own: number[]; point: number }[]; /** the neighbours of each point of the lining, and how far off they are */ liningNear: [number, number][][]; /** points and middles of edges, as pairs of places in the gums and in the lining, -1 for what does not go in */ gumEdges: Uint16Array; liningEdges: Int32Array }
/** How much higher than in the model the gum lies on the two upper premolars and the first molar, and over which height it gives way for that, metres. */
const HIGHER = [0.0018, 0.0015, 0.0009], OVER = 0.0065
const plans = new WeakMap<Base, Plan>()
/** How far behind the edge of a lip its wall stays out of sight, metres along the skin. */
const SHELF = 0.011
/** How far it goes back for each step out of the opening. */
const BEHIND = 1
/** The edges of the lips that touch when they are shut, from one corner to the other: upper and lower points of the skin by turns. */
export function rimOf({ seal, surfaces: { skin }, tables: { template: { data, scale } } }: Base): number[] {
  const x = (v: number) => data[v * 3] * scale![0], place = new Map([...skin.vertices].map((v, i) => [v, i]))
  return [...new Map(seal.pairs.map((pair) => [Math.round(x(pair.upper) / 0.0008), pair])).values()].sort((a, b) => x(a.upper) - x(b.upper)).flatMap(({ upper, lower }) => [place.get(upper)!, place.get(lower)!])
}

const neighbours = (count: number, indices: ArrayLike<number>): number[][] => {
  const near = Array.from({ length: count }, () => new Set<number>())
  for (let t = 0; t < indices.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) near[indices[t + a]].add(indices[t + b]), near[indices[t + b]].add(indices[t + a])
  return near.map((all) => [...all])
}
function planOf(base: Base): Plan {
  const known = plans.get(base)
  if (known) return known
  const { surfaces, zone, tables: { template: { data, scale } } } = base, at = (part: keyof Base['surfaces'], i: number, k: number) => data[surfaces[part].vertices[i] * 3 + k] * scale![0]
  // a tooth is a piece of its row that hangs together
  const teethOf = (row: Row): Tooth[] => {
    const { vertices, indices } = surfaces[row], root = [...vertices.keys()], find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])))
    for (let t = 0; t < indices.length; t += 3) for (const k of [1, 2]) root[find(indices[t + k])] = find(indices[t])
    const groups = new Map<number, number[]>()
    for (const i of root.keys()) (groups.get(find(i)) ?? groups.set(find(i), []).get(find(i))!).push(i)
    return [...groups.values()].map((points) => ({ points, x: points.reduce((sum, i) => sum + at(row, i, 0), 0) / points.length, z: Math.max(...points.map((i) => at(row, i, 2))) })).sort((a, b) => a.x - b.x)
  }
  const teeth = { upper: teethOf('upper'), lower: teethOf('lower') }
  // The model draws a tooth in some forty points. Those that a smile shows are drawn finer, so that their edges are round.
  const front = Math.max(...teeth.upper.map(({ z }) => z)) - 0.024
  const drawnOf = (row: Row): Drawn => {
    const { indices, vertices } = surfaces[row], fine = new Uint8Array(vertices.length)
    for (const { points, z } of teeth[row]) if (z > front) for (const i of points) fine[i] = 1
    const faces: number[][] = [], rest: number[] = [], place = new Map<number, number>(), old: number[] = []
    for (let t = 0; t < indices.length; t += 3) {
      const face = [...indices.subarray(t, t + 3)]
      if (fine[face[0]]) faces.push(face.map((v) => place.get(v) ?? place.set(v, old.push(v) - 1).get(v)!))
      else rest.push(...face)
    }
    const cut = subdivide({ faces, stencil: old.map((v) => new Map([[v, 1]])), region: old.map(() => 0) }), others = [...new Set(rest)], where = new Map(others.map((v, i) => [v, cut.stencil.length + i]))
    const along = new Float32Array(vertices.length * 3)
    for (const { points } of teeth[row]) {
      const heights = points.map((i) => at(row, i, 1) * (row === 'upper' ? -1 : 1)), low = Math.min(...heights), high = Math.max(...heights)
      points.forEach((i, k) => (along[i * 3] = (heights[k] - low) / (high - low)))
    }
    const from = compile([...cut.stencil, ...others.map((v) => new Map([[v, 1]]))])
    // the points that a tooth of the row has become
    const whose = new Int32Array(vertices.length).fill(-1), made: number[][] = teeth[row].map(() => [])
    teeth[row].forEach(({ points }, t) => { for (const i of points) whose[i] = t })
    for (let i = 0; i < from.start.length - 1; i++) made[whose[from.column[from.start[i]]]].push(i)
    const order = [-1, 1].map((side) => [...teeth[row].keys()].filter((t) => teeth[row][t].x * side > 0).sort((a, b) => Math.abs(teeth[row][a].x) - Math.abs(teeth[row][b].x)))
    return { made, now: Array.from(vertices, (_, i) => place.get(i) ?? where.get(i)!), canines: order.map((side) => made[side[2]]), premolars: order.flatMap((side) => [made[side[3]], made[side[4]]]), covered: order.flatMap((side) => HIGHER.map((higher, n) => ({ own: made[side[n + 3]], beside: [made[side[n + 2]], made[side[n + 4]]] as [number[], number[]], higher }))), along: finer(along, from).filter((_, i) => i % 3 === 0), indices: Uint32Array.from([...cut.faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]), ...rest.map((v) => where.get(v)!)]), from }
  }
  const gums = surfaces.gums, jaw = base.expressions.indexOf('jaw_drop') * data.length, moves = base.tables.expression.data
  const lowGum = Uint8Array.from(gums.vertices, (v) => +(Math.abs(moves[jaw + v * 3 + 1]) > 2)), skin = surfaces.skin, used = new Set<number>(), below = new Set(base.seal.below)
  const skins = { upper: { outer: [] as number[], lips: [] as number[] }, lower: { outer: [] as number[], lips: [] as number[] } }, mark = (m: number, k: number) => data[base.tables.marks.data[m * 3] * 3 + k] * scale![0]
  const middle = [0, 1, 2].map((k) => (mark(62, k) + mark(66, k)) / 2), corner = Math.abs(mark(54, 0))
  const close = (v: number) => Math.abs(at('skin', v, 1) - middle[1] + 0.01) < 0.07 && at('skin', v, 2) > middle[2] - 0.08
  // An upper tooth stands before the lower lip in many a smile, and does not go in for it: each row lies under its own lip, and beside the mouth under all of the cheek.
  for (let t = 0; t < skin.indices.length; t += 3) {
    const face = [...skin.indices.subarray(t, t + 3)]
    if (!face.every((v) => close(v) && (zone[v] === Region.skin || zone[v] === Region.lip))) continue
    const red = face.every((v) => zone[v] === Region.lip), low = face.some((v) => zone[v] === Region.lip) ? face.filter((v) => below.has(v)).length > 1 || (!red && face.every((v) => zone[v] !== Region.lip || below.has(v))) : at('skin', face[0], 1) < middle[1]
    const beside = face.some((v) => Math.abs(at('skin', v, 0)) > corner + 0.002)
    for (const row of ['upper', 'lower'] as const) if (beside || low === (row === 'lower')) skins[row][red ? 'lips' : 'outer'].push(...face)
    for (const v of face) used.add(v)
  }
  const lining = [...zone.keys()].filter((v) => zone[v] === Region.mouth), inside = new Set(lining), around = neighbours(zone.length, skin.indices)
  for (const v of lining) used.add(v)
  const place = new Map(lining.map((v, i) => [v, i])), edgesOf = (indices: ArrayLike<number>, keep = (_a: number, _b: number) => true) => {
    const seen = new Map<number, [number, number]>()
    for (let t = 0; t < indices.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = Math.min(indices[t + a], indices[t + b]), q = Math.max(indices[t + a], indices[t + b]); if (keep(p, q)) seen.set(p * 65536 + q, [p, q]) }
    return [...seen.values()]
  }
  // The wall right behind a lip belongs to it: how far along the skin it is from the edge of each lip.
  const rim = rimOf(base), reached = [0, 1].map((low) => {
    const far = new Map<number, number>(), line = [...rim.keys()].filter((i) => i % 2 === low).map((i) => rim[i])
    for (const v of line) far.set(v, 0)
    for (const v of line) for (const w of around[v]) {
      if (zone[w] !== Region.mouth && zone[w] !== Region.lip) continue
      const way = far.get(v)! + Math.hypot(...[0, 1, 2].map((k) => at('skin', v, k) - at('skin', w, k)))
      if (way < SHELF && way < (far.get(w) ?? Infinity) - 1e-6) far.set(w, way), line.push(w)
    }
    return far
  })
  const shelf = lining.flatMap((v, i) => { const [up, low] = reached.map((far) => far.get(v) ?? Infinity), far = Math.min(up, low); return far < SHELF && Math.abs(up - low) > 0.001 ? [{ i, v, low: low < up, much: smoothstep(SHELF, 0.7 * SHELF, far), under: 0.0003 + 0.12 * far }] : [] })
  const drawn = { upper: drawnOf('upper'), lower: drawnOf('lower') }
  // in the model each point on the edge of the gum lies on a point of a tooth
  const once = new Map<number, number>()
  for (let t = 0; t < gums.indices.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = gums.indices[t + a], q = gums.indices[t + b], edge = Math.min(p, q) * 65536 + Math.max(p, q); once.set(edge, (once.get(edge) ?? 0) + 1) }
  const hem = [...new Set([...once].flatMap(([edge, count]) => (count === 1 ? [Math.floor(edge / 65536), edge % 65536] : [])))].flatMap((gum) => {
    const row: Row = lowGum[gum] ? 'lower' : 'upper'
    for (const [t, { points }] of teeth[row].entries()) for (const i of points) if (Math.hypot(...[0, 1, 2].map((k) => at('gums', gum, k) - at(row, i, k))) < 0.0001) return [{ gum, row, own: drawn[row].made![t], point: drawn[row].now![i] }]
    return []
  })
  const made: Plan = {
    teeth, lowGum, lining, skins: Object.fromEntries(Object.entries(skins).map(([row, { outer, lips }]) => [row, { outer: Uint32Array.from(outer), lips: Uint32Array.from(lips) }])) as Plan['skins'],
    gumEdges: Uint16Array.from([...Array.from(gums.vertices, (_, i) => [i, i]), ...edgesOf(gums.indices)].flat()),
    liningEdges: Int32Array.from([...lining.map((v) => [v, v]), ...edgesOf(skin.indices, (a, b) => inside.has(a) || inside.has(b))].flatMap(([a, b]) => [a, b, place.get(a) ?? -1, place.get(b) ?? -1])),
    rim, shelf, points: Uint32Array.from(used), 
    liningNear: lining.map((v) => around[v].filter((w) => inside.has(w)).map((w) => [place.get(w)!, Math.hypot(...[0, 1, 2].map((k) => at('skin', v, k) - at('skin', w, k)))])),
    hem, drawn: { ...drawn, gums: { indices: gums.indices }, tongue: { indices: surfaces.tongue.indices } },
  }
  plans.set(base, made)
  return made
}

/** What a jaw that drops all the way does to these points of the model. */
function dropped({ tables: { expression }, expressions }: Base, vertices: Uint32Array): Float32Array {
  const row = expressions.indexOf('jaw_drop'), from = row * expression.shape[1] * 3, out = new Float32Array(vertices.length * 3)
  vertices.forEach((v, i) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = expression.scale![row] * expression.data[from + v * 3 + k] })
  return out
}
function finer(points: Float32Array, from?: Matrix): Float32Array {
  if (!from) return points
  const { start, column, weight } = from, out = new Float32Array((start.length - 1) * 3)
  for (let row = 0; row < start.length - 1; row++) for (let i = start[row]; i < start[row + 1]; i++) for (let k = 0; k < 3; k++) out[row * 3 + k] += weight[i] * points[column[i] * 3 + k]
  return out
}
/** The same for what is drawn of each part; the upper row and its gum stay with the skull. */
export function jawMoves(base: Base): Record<Inner, Float32Array> {
  const { drawn } = planOf(base)
  return Object.fromEntries(INNER.map((name) => [name, finer(dropped(base, base.surfaces[name].vertices), drawn[name].from)])) as Record<Inner, Float32Array>
}

/** An upper canine of the model hangs below the front teeth. It ends level with them. */
function trim(upper: Float32Array, teeth: Tooth[]): void {
  const low = ({ points }: Tooth) => Math.min(...points.map((i) => upper[i * 3 + 1])), high = ({ points }: Tooth) => Math.max(...points.map((i) => upper[i * 3 + 1]))
  // from the middle outwards: two incisors, and then the canine
  for (const side of [-1, 1]) {
    const [incisor, , canine] = teeth.filter(({ x }) => x * side > 0).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))
    const top = high(canine), tip = low(canine), end = Math.max(tip, low(incisor) + 0.0003), from = tip + 0.55 * (top - tip), by = (from - end) / (from - tip)
    for (const i of canine.points) if (upper[i * 3 + 1] < from) upper[i * 3 + 1] = from - (from - upper[i * 3 + 1]) * by
  }
}

/** How much of its width a canine keeps from the gum, where it fills its place, to the tip, which is soft; and how much of that tip is worn off, metres. */
const CANINE: [at: number, upper: number, lower: number][] = [[0, 1, 1], [0.3, 1, 1], [0.5, 0.94, 0.95], [0.7, 0.88, 0.88], [0.85, 0.8, 0.8], [0.95, 0.68, 0.7], [1, 0.56, 0.6]], SHORTER = { upper: 0.0013, lower: 0.0013 }, CUSP = 0.0012
/** The model draws a canine as a round shield, wider than any incisor. `points` are those of the teeth as they are drawn. */
function whittle(points: Float32Array, { canines, premolars, along }: Drawn, row: Row): void {
  // the cusps behind them are worn as well, or they would stand beside the canine like further ones
  for (const own of premolars!) for (const i of own) points[i * 3 + 1] += (row === 'upper' ? 1 : -1) * CUSP * smoothstep(0.55, 1, along![i])
  for (const own of canines!) {
    const x = own.reduce((sum, i) => sum + points[i * 3], 0) / own.length, z = own.reduce((sum, i) => sum + points[i * 3 + 2], 0) / own.length
    // the way along the row: towards the middle of the face it runs forward by about as much as it runs across
    const ax = 0.72 * Math.sign(x), az = -0.69, middle = x * ax + z * az
    for (const i of own) {
      const s = along![i], k = Math.max(1, CANINE.findIndex(([at]) => at >= s)), [a, ...from] = CANINE[k - 1], [b, ...to] = CANINE[k], n = row === 'upper' ? 0 : 1
      const by = (points[i * 3] * ax + points[i * 3 + 2] * az - middle) * (from[n] + ((to[n] - from[n]) * (s - a)) / (b - a) - 1)
      points[i * 3] += by * ax, points[i * 3 + 2] += by * az
      points[i * 3 + 1] += (n ? -1 : 1) * SHORTER[row] * smoothstep(0.62, 1, s)
    }
  }
}

const middleOf = (points: Float32Array, own: number[]): V3 => [0, 1, 2].map((k) => own.reduce((sum, i) => sum + points[i * 3 + k], 0) / own.length) as V3
/** The model covers half of each tooth behind an upper canine, and from in front only a slanted corner of it was left. Tooth and gum are drawn up on the side of the cheek, a little more towards the canine, so that the gum rises in an arch there as it does in front. */
function bare(upper: Float32Array, gums: Float32Array, { covered }: Drawn, lowGum: Uint8Array): void {
  const arches = covered!.map(({ own, beside, higher }) => {
    const [a, b] = beside.map((one) => middleOf(upper, one)), at = middleOf(upper, own), long = Math.hypot(a[0] - b[0], a[2] - b[2]), ax = (a[0] - b[0]) / long, az = (a[2] - b[2]) / long, out = Math.sign(az * at[0])
    /** how far towards the canine, and how far towards the cheek */
    const from = (x: number, z: number) => [(x - at[0]) * ax + (z - at[2]) * az, out * ((x - at[0]) * az - (z - at[2]) * ax)]
    let wide = 0, deep = 0, top = -Infinity, tip = Infinity
    for (const i of own) {
      const [u, o] = from(upper[i * 3], upper[i * 3 + 2]), y = upper[i * 3 + 1]
      wide = Math.max(wide, Math.abs(u)), deep = Math.max(deep, o), tip = Math.min(tip, y)
      if (o > 0) top = Math.max(top, y)
    }
    return { own, by: (p: Float32Array, i: number) => {
      const [u, o] = from(p[i * 3], p[i * 3 + 2]), y = p[i * 3 + 1], along = u / wide
      return higher * (1 + 0.3 * along) * Math.max(0, 1 - ((along - 0.25) / 1.25) ** 6) * smoothstep(-0.4, 0.2, o / deep) * smoothstep(tip + 0.2 * (top - tip), top, y) * smoothstep(top + OVER, top, y)
    } }
  })
  for (const { own, by } of arches) for (const i of own) upper[i * 3 + 1] += by(upper, i)
  for (let i = 0; i < gums.length / 3; i++) if (!lowGum[i]) gums[i * 3 + 1] += Math.max(...arches.map(({ by }) => by(gums, i)))
}

/** How far into the tooth the edge of its gum goes, metres. */
const INTO = 0.0002
/** A tooth that is drawn finer is rounder and so a little smaller, and gives way as one piece while its gum bends: the edge of the gum follows it, and no dark line opens around it. */
function close(drawn: Record<Inner, Float32Array>, { hem }: Plan): void {
  for (const { gum, row, own, point } of hem) {
    const teeth = drawn[row], mid = [0, 1, 2].map((k) => own.reduce((sum, i) => sum + teeth[i * 3 + k], 0) / own.length - teeth[point * 3 + k]), long = Math.hypot(...mid)
    for (let k = 0; k < 3; k++) drawn.gums[gum * 3 + k] = teeth[point * 3 + k] + (INTO * mid[k]) / long
  }
}

/** The tongue of the model fills the mouth like a dome that is split along its middle, a heart to whoever looks in. It lies lower, leaves room beside it and is round, with a shallow furrow that ends before the tip and before the back. */
function lay(tongue: Float32Array, [, y, z]: V3): void {
  for (let p = 0; p < tongue.length; p += 3) {
    const x = tongue[p], back = z - tongue[p + 2], top = smoothstep(y - 0.012, y - 0.001, tongue[p + 1])
    tongue[p] = 0.82 * x
    const full = 0.0028 * Math.exp(-((x / 0.0055) ** 2)) * smoothstep(0.02, 0.048, back), furrow = 0.0007 * Math.exp(-((x / 0.0022) ** 2)) * smoothstep(0.024, 0.032, back) * smoothstep(0.048, 0.038, back)
    const high = tongue[p + 1] + top * (full - 0.0035 - 0.0075 * smoothstep(0.022, 0.05, back)), roof = y - 0.0036 - 0.004 * Math.abs(tongue[p] / 0.0125) ** 2.6
    // its back goes no higher than an arch, or it would be seen as a gable
    tongue[p + 1] = roof - 0.0006 * Math.log1p(Math.exp((roof - high) / 0.0006)) - top * furrow
  }
}

/** From one side: how far towards the eye the skin lies at each place, and which triangle it is, those of the lips after the others. */
interface SkinMap { far: Float32Array; on: Uint32Array }
/** How far towards the eye the foremost skin lies that faces it, from one side, at every place of the map. */
function mapOf(skin: Float32Array, { outer, lips }: Plan['skins'][Row], middle: ArrayLike<number>, c: number, s: number, map: SkinMap): void {
  const { far, on } = map
  far.fill(-1)
  const lay = (indices: Uint32Array, first: number) => {
    for (let t = 0; t < indices.length; t += 3) {
      const p = indices[t] * 3, q = indices[t + 1] * 3, r = indices[t + 2] * 3
      const ax = (skin[p] * c - (skin[p + 2] - middle[2]) * s + WIDE) / STEP, bx = (skin[q] * c - (skin[q + 2] - middle[2]) * s + WIDE) / STEP, cx = (skin[r] * c - (skin[r + 2] - middle[2]) * s + WIDE) / STEP
      const ay = (skin[p + 1] - middle[1] + DOWN) / STEP, by = (skin[q + 1] - middle[1] + DOWN) / STEP, cy = (skin[r + 1] - middle[1] + DOWN) / STEP, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
      if (area <= 0) continue
      const az = skin[p] * s + (skin[p + 2] - middle[2]) * c, bz = skin[q] * s + (skin[q + 2] - middle[2]) * c, cz = skin[r] * s + (skin[r + 2] - middle[2]) * c
      const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), right = Math.min(ACROSS - 1, Math.floor(Math.max(ax, bx, cx))), low = Math.max(0, Math.ceil(Math.min(ay, by, cy))), high = Math.min(HIGH - 1, Math.floor(Math.max(ay, by, cy)))
      for (let y = low; y <= high; y++) for (let x = left; x <= right; x++) {
        const u = (bx - x) * (cy - y) - (cx - x) * (by - y), v = (cx - x) * (ay - y) - (ax - x) * (cy - y), w = area - u - v
        if (u < 0 || v < 0 || w < 0) continue
        const z = (u * az + v * bz + w * cz) / area, i = y * ACROSS + x
        if (z > far[i]) (far[i] = z), (on[i] = t + first)
      }
    }
  }
  lay(outer, 0)
  // from the side the inner face of the far lip is seen through an open mouth, and nothing has to lie behind that
  if (Math.abs(s) < 0.45) lay(lips, outer.length)
}

/** Fits the inside of one mouth under everything this face can come to. `rest` is the person at rest, in the coordinates of the model. */
export function fitMouth(base: Base, { head, parts }: Built, poses = reaches()): Mouth {
  const plan = planOf(base), { surfaces, expressions, tables: { expression: { data, scale, shape } } } = base, { skin } = surfaces, middle = head.landmarks.sto
  const upper = parts.upper.positions.slice(), lower = parts.lower.positions.slice(), gums = parts.gums.positions.slice()
  trim(upper, plan.teeth.upper)
  const drop = { lower: dropped(base, surfaces.lower.vertices), gums: dropped(base, surfaces.gums.vertices) }
  const lining = new Float32Array(plan.lining.length * 3), now = new Float32Array(head.positions.length)
  const pushed = { upper: new Float32Array(upper.length), lower: new Float32Array(lower.length), gums: new Float32Array(gums.length) }
  const emptyMap = (): SkinMap => ({ far: new Float32Array(ACROSS * HIGH), on: new Uint32Array(ACROSS * HIGH) }), maps = { upper: emptyMap(), lower: emptyMap(), bitten: emptyMap() }, skins = { ...plan.skins, bitten: { outer: new Uint32Array(), lips: plan.skins.lower.lips } }
  /** the way a point has to go to lie under the skin that is seen before it */
  const way = [0, 0, 0]
  const out = (row: Row | 'bitten', x: number, y: number, z: number, c: number, s: number, level = true): number => {
    // from the other side a tooth is rightly seen before the skin beyond the corner of the mouth
    if (x * s < -0.002) return 0
    const across = Math.round((x * c - (z - middle[2]) * s + WIDE) / STEP), up = Math.round((y - middle[1] + DOWN) / STEP)
    if (across < 0 || across >= ACROSS || up < 0 || up >= HIGH) return 0
    const map = maps[row], at = up * ACROSS + across, on = map.far[at], before = x * s + (z - middle[2]) * c - on
    if (on <= -1 || before < -0.004 || before > 0.01) return 0
    const { outer, lips } = skins[row], t = map.on[at], list = t < outer.length ? outer : lips, i = t < outer.length ? t : t - outer.length, p = list[i] * 3, q = list[i + 1] * 3, r = list[i + 2] * 3
    const ux = now[q] - now[p], uy = now[q + 1] - now[p + 1], uz = now[q + 2] - now[p + 2], vx = now[r] - now[p], vy = now[r + 1] - now[p + 1], vz = now[r + 2] - now[p + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, long = Math.hypot(nx, ny, nz), facing = (nx * s + nz * c) / long
    // skin at the edge of the face is judged from another side
    if (facing < (level ? 0.3 : 0.08)) return 0
    const deep = before * facing + UNDER
    if (deep <= 0 || deep > (row === 'bitten' ? BITTEN : MOST)) return 0
    // what stands in the jaw goes in and never up or down
    const flat = Math.hypot(nx, nz), by = level ? deep / Math.max(0.5 * long, flat) / Math.max(0.5, flat / long) : deep / long
    way[0] = -by * nx, way[1] = level ? 0 : -by * ny, way[2] = -by * nz
    return deep
  }
  /** each row with its gum: by which share it is narrower and how far it stands back */
  const set: Record<Row, { narrow: number; back: number }> = { upper: { narrow: 0, back: 0 }, lower: { narrow: 0, back: 0 } }
  const { gumEdges, liningEdges } = plan, by = pushed.gums
  for (const pose of poses) {
    for (const v of plan.points) for (let k = v * 3; k < v * 3 + 3; k++) now[k] = head.positions[k]
    for (const [name, weight] of Object.entries(pose)) {
      const row = expressions.indexOf(name), from = row * shape[1] * 3, by = weight * scale![row]
      for (const v of plan.points) { const m = from + skin.vertices[v] * 3; now[v * 3] += by * data[m]; now[v * 3 + 1] += by * data[m + 1]; now[v * 3 + 2] += by * data[m + 2] }
    }
    const jaw = pose.jaw_drop ?? 0
    // the wall behind a lip stays out of the opening
    for (const { i, v, low, much, under } of plan.shelf) {
      const x = now[v * 3] + lining[i * 3], edge = edgeAt(now, plan.rim, x, low)
      if (edge === undefined) continue
      const over = low ? now[v * 3 + 1] + lining[i * 3 + 1] - edge + under : edge + under - now[v * 3 + 1] - lining[i * 3 + 1]
      // the lip slopes forward from its edge, so the wall goes back as well
      if (over > 0) (lining[i * 3 + 1] += (low ? -1 : 1) * much * over), (lining[i * 3 + 2] -= BEHIND * much * over)
    }
    for (const side of VIEWS) {
      const a = (side * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
      for (const row of ['upper', 'lower'] as const) {
        const own = row === 'upper' ? upper : lower, bent = pushed[row], move = row === 'lower' ? drop.lower : undefined, { narrow, back } = set[row], at = (p: number, k: number) => own[p + k] * (k ? 1 : 1 - narrow) - (k === 2 ? back : 0) + bent[p + k] + (move ? jaw * move[p + k] : 0)
        mapOf(now, skins[row], middle, c, s, maps[row])
        const bites = row === 'upper' && !side
        if (bites) mapOf(now, skins.bitten, middle, c, s, maps.bitten)
        // The whole row goes in with its gum, so that the teeth stay as they stand. What is left after that much is under the skin of a cheek, and only gives way there.
        let thin = narrow, deep = back
        for (let p = 0; p < own.length; p += 3) if (out(row, at(p, 0), at(p, 1), at(p, 2), c, s) || (bites && out('bitten', at(p, 0), at(p, 1), at(p, 2), c, s))) {
          if (Math.abs(own[p]) > 0.01) thin = Math.max(thin, narrow - way[0] / own[p])
          deep = Math.max(deep, back - way[2])
        }
        set[row] = { narrow: Math.min(NARROW, thin), back: Math.min(BACK, deep) }
        if (thin > NARROW || deep > BACK) {
          const { narrow, back } = set[row]
          for (let p = 0; p < own.length; p += 3) {
            const x = own[p] * (1 - narrow) + bent[p] + (move ? jaw * move[p] : 0), y = at(p, 1), z = own[p + 2] - back + bent[p + 2] + (move ? jaw * move[p + 2] : 0)
            if (out(row, x, y, z, c, s) || (bites && out('bitten', x, y, z, c, s))) for (let k = 0; k < 3; k++) bent[p + k] += way[k]
          }
        }
      }
      const gum = (p: number, low: number) => gums[p] * (1 - set[low ? 'lower' : 'upper'].narrow) + by[p] + jaw * drop.gums[p], ahead = (p: number, low: number) => gums[p] - set[low ? 'lower' : 'upper'].back + by[p] + jaw * drop.gums[p], high = (p: number) => gums[p] + by[p] + jaw * drop.gums[p]
      for (let e = 0; e < gumEdges.length; e += 2) {
        const p = gumEdges[e] * 3, q = gumEdges[e + 1] * 3, low = plan.lowGum[gumEdges[e]]
        if (out(low ? 'lower' : 'upper', (gum(p, low) + gum(q, low)) / 2, (high(p + 1) + high(q + 1)) / 2, (ahead(p + 2, low) + ahead(q + 2, low)) / 2, c, s)) for (const v of p === q ? [p] : [p, q]) for (let k = 0; k < 3; k++) by[v + k] += way[k]
      }
      for (const row of ['upper', 'lower'] as const) for (let e = 0; e < liningEdges.length; e += 4) {
        const p = liningEdges[e] * 3, q = liningEdges[e + 1] * 3, i = liningEdges[e + 2] * 3, j = liningEdges[e + 3] * 3, at = (k: number) => (now[p + k] + now[q + k] + (i < 0 ? 0 : lining[i + k]) + (j < 0 ? 0 : lining[j + k])) / 2
        if (out(row, at(0), at(1), at(2), c, s, false)) for (const v of i === j ? [i] : [i, j]) if (v >= 0) for (let k = 0; k < 3; k++) lining[v + k] += way[k] * (i < 0 || j < 0 ? 2 : 1)
      }
    }
  }
  spread(lining, plan.liningNear)
  // a tooth and the gum it stands in give way together, and the tooth keeps its shape
  for (const row of ['upper', 'lower'] as const) yieldTogether(row === 'upper' ? upper : lower, pushed[row], plan.teeth[row], gums, pushed.gums, [...plan.lowGum.keys()].filter((i) => !!plan.lowGum[i] === (row === 'lower')))
  const settled = (own: Float32Array, bent: Float32Array, row: (i: number) => Row) => own.map((v, i) => { const { narrow, back } = set[row((i / 3) | 0)]; return v * (i % 3 ? 1 : 1 - narrow) - (i % 3 === 2 ? back : 0) + bent[i] })
  const placed = { upper: settled(upper, pushed.upper, () => 'upper'), lower: settled(lower, pushed.lower, () => 'lower'), gums: settled(gums, pushed.gums, (i) => (plan.lowGum[i] ? 'lower' : 'upper')), tongue: settled(parts.tongue.positions, new Float32Array(parts.tongue.positions.length), () => 'lower') }
  const drawn = Object.fromEntries(INNER.map((name) => [name, finer(placed[name], plan.drawn[name].from)])) as Record<Inner, Float32Array>
  lay(drawn.tongue, head.landmarks.sto)
  for (const row of ['upper', 'lower'] as const) whittle(drawn[row], plan.drawn[row], row)
  bare(drawn.upper, drawn.gums, plan.drawn.upper, plan.lowGum)
  close(drawn, plan)
  return {
    parts: Object.fromEntries(INNER.map((name) => [name, { positions: drawn[name], indices: plan.drawn[name].indices, along: plan.drawn[name].along }])) as Mouth['parts'],
    lining: { at: Uint16Array.from(plan.lining), by: lining },
  }
}

/** How high the edge of a lip is at this place between the corners. */
function edgeAt(skin: Float32Array, rim: number[], x: number, low: boolean): number | undefined {
  for (let i = low ? 1 : 0; i + 2 < rim.length; i += 2) {
    const a = rim[i] * 3, b = rim[i + 2] * 3
    if (skin[a] <= x && x <= skin[b] && skin[b] > skin[a]) return skin[a + 1] + ((skin[b + 1] - skin[a + 1]) * (x - skin[a])) / (skin[b] - skin[a])
  }
  return undefined
}

/** How far around a place that has to go in the row goes along, metres. */
const ALONG = 0.018
function yieldTogether(row: Float32Array, rowBy: Float32Array, teeth: Tooth[], gums: Float32Array, gumsBy: Float32Array, own: number[]): void {
  const from: number[][] = [], gather = (at: Float32Array, by: Float32Array, points: Iterable<number>) => { for (const i of points) { const p = i * 3, size = Math.hypot(by[p], by[p + 1], by[p + 2]); if (size > 5e-5) from.push([at[p], at[p + 1], at[p + 2], by[p], by[p + 1], by[p + 2], size]) } }
  gather(row, rowBy, Array(row.length / 3).keys()), gather(gums, gumsBy, own)
  if (!from.length) return
  const at = (x: number, y: number, z: number): number[] => {
    let most = 0, a = 0, b = 0, c = 0
    for (const [px, py, pz, dx, dy, dz, size] of from) {
      const near = 1 - ((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2) / ALONG ** 2
      if (near <= 0) continue
      const w = near * near
      most = Math.max(most, size * w), a += dx * w, b += dy * w, c += dz * w
    }
    const long = Math.hypot(a, b, c)
    return long ? [(a / long) * most, (b / long) * most, (c / long) * most] : [0, 0, 0]
  }
  for (const { points } of teeth) {
    let most = [0, 0, 0]
    for (const i of points) { const by = at(row[i * 3], row[i * 3 + 1], row[i * 3 + 2]); if (Math.hypot(...by) > Math.hypot(...most)) most = by }
    for (const i of points) rowBy.set(most, i * 3)
  }
  for (const i of own) gumsBy.set(at(gums[i * 3], gums[i * 3 + 1], gums[i * 3 + 2]), i * 3)
}

/** How much less a neighbour goes in, for each metre that it is away. */
const SLOPE = 0.3
/** Where a point has gone in, those around it go along, a little less with each step: no dents and no steps, and none comes back out. */
function spread(by: Float32Array, near: [number, number][][]): void {
  const size = Float32Array.from(near, (_, v) => Math.hypot(by[v * 3], by[v * 3 + 1], by[v * 3 + 2])), least = size.slice(), line = [...near.keys()].filter((v) => size[v] > 0)
  for (const v of line) for (const [w, far] of near[v]) {
    const long = size[v] - SLOPE * far
    if (long <= size[w] + 1e-6) continue
    for (let k = 0; k < 3; k++) by[w * 3 + k] = (by[v * 3 + k] * long) / size[v]
    size[w] = long
    line.push(w)
  }
  // then they are evened out, and each keeps at least what it needs
  for (let pass = 0; pass < 4; pass++) {
    const was = by.slice()
    near.forEach((around, v) => {
      if (!around.length || !size[v]) return
      const mean = [0, 1, 2].map((k) => (was[v * 3 + k] + around.reduce((sum, [w]) => sum + was[w * 3 + k], 0) / around.length) / 2), long = Math.hypot(...mean)
      if (long > 0) by.set(mean.map((m) => m * Math.max(1, least[v] / long)), v * 3)
    })
  }
}
