/** One whole person at rest: the learned body, the head on its neck, and one paint over both. */
import { restJoints } from '../body/rig.ts'
import { bone } from '../body/skeleton.ts'
import { learnedSkin, MARK, type SkinData } from '../body/skin.ts'
import { buildHair, lashesOn } from '../hair/build.ts'
import type { Ribbons } from '../hair/geometry.ts'
import { paintRoots } from '../hair/skin.ts'
import type { Strand } from '../hair/strand.ts'
import { headJoint, LIDS, poser, type Base, type Lid } from '../head/base/face.ts'
import { fitMouth, type Mouth } from '../head/base/mouth.ts'
import { awake, type Awake } from '../head/base/pupils.ts'
import type { Head } from '../head/head.ts'
import { lerp, normalize, smoothstep, type V3 } from '../head/math.ts'
import type { Part } from '../head/parts.ts'
import { moles, paintSkin, paintWhole, type Mole, type SkinPaint } from '../skin/paint.ts'
import type { Outfit } from '../clothes/outfit.ts'
import { CUTOFF } from '../clothes/shirt.ts'
import { joined, type Ground, type Surface } from '../hair/surface.ts'
import { fitNeck, neckNormals, placed, placeHead, wearHead, type JoinedPerson, type NeckPlan } from './join.ts'
import { learnedMeasures } from './learned.ts'
import { vertexNormals } from './part.ts'
import type { Person } from './person.ts'
import { solve } from './solve.ts'
import { targets, type Measures } from './targets.ts'

export interface Whole {
  body: JoinedPerson
  measures: Measures
  /** metres per unit of the learned body, for its folds */
  scale: number
  /** the skin of the head as it is worn, in the order of the plan */
  worn: { positions: Float32Array; normals: Float32Array }
  head: Head
  parts: Record<string, Part>
  /** how much larger than the model this head is */
  size: number
  irisPlane: number
  paint: { body: SkinPaint; head: SkinPaint }
  moles: Mole[]
}

/** Everything but the paint, which takes a third of the time and changes little from one body to the next. */
export type Shape = Omit<Whole, 'paint' | 'moles'>

/** A head on its neck: what is known of it, and its skin as it is worn. */
type Worn = Pick<Shape, 'head' | 'worn'>
/** For the head of a shape the same one before it came to rest, which hair and moles are drawn on. It is made when somebody asks, since who only moves a face needs none, and it never leaves the thread it was made in. */
const before = new WeakMap<Head, () => Worn & { shift?: Float32Array }>()
const firstOf = (shape: Worn): Worn & { shift?: Float32Array } => before.get(shape.head)?.() ?? shape

/** With `about`, a face that is asked for again and again while a finger moves costs less. Of its points one in a hundred is off by more than a tenth of a millimetre, all of them in creases. */
export function shapeWhole(data: SkinData, base: Base, plan: NeckPlan, person: Person, how?: { about?: boolean }): Shape {
  const asked = targets(person), solution = solve(person, asked), body = learnedSkin(data, solution), measures = learnedMeasures(person, asked, solution)
  const rest = restJoints(measures), low = rest[bone('neck_01')], high = rest[bone('head')]
  fitNeck(body.positions, plan, low, high, asked.girth.neck)
  body.normals = vertexNormals(body.positions, body.indices)
  let crown = -Infinity
  for (let i = 1; i < body.positions.length; i += 3) crown = Math.max(crown, body.positions[i])

  const make = poser(base, person, how), built = make(), at = placeHead(built.head.positions, asked.head, person.sex, headJoint(base, person), high, crown)
  const place = (p: ArrayLike<number>) => placed(p, at), point = (p: V3) => [...place(p)] as V3
  const wear = (own: Head): Worn => {
    const skin = place(own.positions), positions = wearHead(plan, skin, body.positions, body.normals), first = plan.cut.length
    plan.own.forEach((v, i) => skin.set(positions.subarray((first + i) * 3, (first + i) * 3 + 3), v * 3))
    const normals = vertexNormals(positions, plan.indices)
    neckNormals(plan, positions, body.normals, normals)
    const head = moved(own, skin, point)
    roundLip(base, plan, head, positions, normals)
    return { head, worn: { positions, normals } }
  }
  const { head, worn } = wear(built.head), parts = Object.fromEntries(Object.entries(built.parts).map(([name, part]) => [name, { ...part, positions: place(part.positions) }]))
  let first: (Worn & { shift?: Float32Array }) | undefined
  const shifted = () => { const by = make.shift(), still = point([0, 0, 0]); return by && place(by).map((v, i) => v - still[i % 3]) }
  before.set(head, () => (first ??= { ...wear(make.before()), shift: shifted() }))
  return { body, measures, scale: solution.scale, worn, head, parts, size: at.scale, irisPlane: built.irisPlane }
}

/** The skin of somebody whose hair has grown: its tone goes no further than hairs really stand. `roots` paints what the hair leaves on the skin. */
export function painted(data: SkinData, plan: NeckPlan, person: Person, shape: Shape, strands: Strand[], roots = paintRoots): Whole {
  const own = paintSkin(shape.head, person), { head } = firstOf(shape)
  roots(own, head, person, undefined, strands)
  return { ...shape, moles: moles(head, person), paint: paintWhole(plan, own, shape.head, person, shape.body, palmsOf(data), restJoints(shape.measures)[bone('neck_01')][1]) }
}

/** For whoever does not need the hair itself. */
export function buildWhole(data: SkinData, base: Base, plan: NeckPlan, person: Person): Whole {
  const shape = shapeWhole(data, base, plan, person)
  return painted(data, plan, person, shape, buildHair(person, shape.head, underHair(plan, shape)).strands.head)
}

const palms = new WeakMap<SkinData, Float32Array>()

/** How much of the palm's skin each point of the body has: it goes over into the skin of the back along the side of each finger, by where the hand faces there. */
function palmsOf(data: SkinData): Float32Array {
  const known = palms.get(data)
  if (known) return known
  const { count, indices, columns } = data, average = columns[0], normals = vertexNormals(average, indices)
  let near = new Float32Array(count)
  data.mark.forEach((k, t) => k === MARK.palm && indices.subarray(t * 3, t * 3 + 3).forEach((v) => (near[v] = 1)))
  const facing = [-1, 1].map((side) => {
    const sum: V3 = [0, 0, 0]
    for (let v = 0; v < count; v++) if (near[v] && average[v * 3] * side > 0) for (let k = 0; k < 3; k++) sum[k] += normals[v * 3 + k]
    return normalize(sum)
  })
  // a few steps beyond the marked skin, so that at the wrist it fades as well
  for (let pass = 0; pass < 8; pass++) {
    const sum = new Float32Array(count), times = new Uint8Array(count)
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.subarray(i, i + 3), all = near[a] + near[b] + near[c]
      for (const v of [a, b, c]) (sum[v] += all / 3), times[v]++
    }
    near = sum.map((s, v) => s / (times[v] || 1))
  }
  const palm = near.map((much, v) => {
    const to = facing[average[v * 3] > 0 ? 1 : 0], along = to[0] * normals[v * 3] + to[1] * normals[v * 3 + 1] + to[2] * normals[v * 3 + 2]
    return smoothstep(0.1, 0.42, much) * smoothstep(-0.1, 0.7, along)
  })
  palms.set(data, palm)
  return palm
}

/**
 * The head has a row of points every four millimetres on the lower lip, and light breaks at each row.
 * Its slope is drawn straight across the lip instead, so that it shines once, in the middle of its volume.
 */
function roundLip(base: Base, plan: NeckPlan, { landmarks: { sto, li, ch } }: Head, positions: Float32Array, normals: Float32Array) {
  const height = sto[1] - li[1], below = new Set(base.seal.below)
  plan.own.forEach((own, i) => {
    const v = (plan.cut.length + i) * 3, x = positions[v] / ch[0], down = (sto[1] + (ch[1] - sto[1]) * Math.min(1, x * x) - positions[v + 1]) / height
    if (!below.has(own) || normals[v + 2] < 0) return
    const much = smoothstep(0.95, 0.5, Math.abs(x)) * smoothstep(0.85, 0.45, down)
    const slope = normalize([1.1 * x, 0.75 - 0.94 * Math.max(0, down), 1])
    normals.set(normalize(slope.map((s, k) => lerp(normals[v + k], s, much)) as V3), v)
  })
}

/** How far each move of the lids carries a surface: metres, and the change of its normals. `half` is what half a blink adds to half of a whole one. */
export interface LidMoves { position: Record<Lid, Float32Array>; normal: Record<Lid, Float32Array> }

/** What the hair rests on: the skin of the head as it is worn, the body below it, and the shirt over that. */
export function underHair(plan: NeckPlan, shape: Shape, outfit?: Outfit): Ground {
  const { body } = shape, { head, worn, shift } = firstOf(shape)
  const skins = [
    { ...body, indices: body.indices.filter((_, i) => !plan.hidden[(i / 3) | 0] && !outfit?.shirt.hidden[(i / 3) | 0]) },
    { ...worn, indices: plan.indices },
  ]
  return outfit ? { ...joined([...skins, outside(outfit, 0)]), head, shift, collar: () => joined([...skins, outside(outfit, CUTOFF.proud), lip(outfit)]) } : { ...joined(skins), head, shift }
}

/** The side of the shirt that is seen, lifted by the thickness of the cloth, and by so much more where the band of the collar lies on it. */
function outside({ shirt }: Outfit, band: number): Surface {
  const count = shirt.outer, positions = shirt.positions.slice(0, count * 3), indices = shirt.indices.filter((_, i) => { const t = i - (i % 3); return [0, 1, 2].every((k) => shirt.indices[t + k] < count) }), normals = vertexNormals(positions, indices)
  return { positions: positions.map((p, i) => p + (THICK + band * shirt.band[(i / 3) | 0]) * normals[i]), normals, indices }
}
const THICK = 0.0015

/** The edge of the band round the neck, over which its cloth is folded in: it stands nearer to the neck than the rest, and looks towards it on the inside. */
function lip({ shirt: { positions, indices, band, outer, turnedIn } }: Outfit): Surface {
  const edge = (v: number) => v >= outer && band[v] === 1, folded = (v: number) => turnedIn.inward[v - outer] > -0.9 * CUTOFF.proud
  const kept = indices.filter((_, i) => { const t = i - (i % 3), v = [indices[t], indices[t + 1], indices[t + 2]]; return v.every(edge) && v.some(folded) }), normals = vertexNormals(positions, kept)
  return { positions: positions.map((p, i) => p + THICK * (normals[i] || 0)), normals, indices: kept }
}

/** A ribbon is a row of pairs of points from the root down, each tied by triangles to the next. */
function fade({ on, share }: Roots, positions: Float32Array, indices: Uint32Array, fades: number): void {
  const pairs = positions.length / 6, tied = new Uint8Array(pairs), long = new Float32Array(pairs), gone = new Float32Array(pairs)
  for (let t = 0; t < indices.length; t += 6) tied[indices[t] / 2] = 1
  for (let p = 0; p < pairs - 1; p++) if (tied[p]) {
    long[p] = Math.hypot(positions[p * 6 + 6] - positions[p * 6], positions[p * 6 + 7] - positions[p * 6 + 1], positions[p * 6 + 8] - positions[p * 6 + 2])
    gone[p + 1] = gone[p] + long[p]
  }
  // how much hold is left of the place below, which wanes with the way up from it
  let hold = 0, way = 0, from = 0
  for (let p = pairs - 1; p >= 0; p--) {
    if (!tied[p]) hold = 0
    way += long[p]
    const now = hold * smoothstep(fades, 0, way) * smoothstep(0, ROOT, gone[p])
    if (share[p * 2] >= now) (hold = share[p * 2]), (way = 0), (from = on[p * 2])
    else for (const v of [p * 2, p * 2 + 1]) (share[v] = now), (on[v] = from)
  }
}

/** For each point of the hair the point of the skin or the cloth beside it, and how much it belongs to it. */
export interface Roots { on: Uint16Array; share: Float32Array }

type Weighed = Pick<Ribbons, 'positions' | 'skinIndex' | 'skinWeight'>
/** So near to its root, metres, nothing but the head holds a lock. */
const ROOT = 0.05
/** How far hair may lie off the shirt and still go with it, metres: a whole head of it lies there in layers. Above the place where a lock first lies on it that hold fades along `fades` of the lock. */
export const LAID = { close: 0.01, far: 0.025, fades: 0.12 }

/** Hair that lies on something is carried by the bones as that is, up to `close`; from `far` out it keeps the bones it came with. */
export function rootOn({ positions: skin, skinIndex: bones, skinWeight: weights }: Weighed, { positions, skinIndex, skinWeight, indices }: Weighed & Pick<Ribbons, 'indices'>, { close, far: CELL, fades }: { close: number; far: number; fades?: number } = { close: 0.005, far: 0.012 }): Roots {
  const roots: Roots = { on: new Uint16Array(positions.length / 3), share: new Float32Array(positions.length / 3) }
  const cells = new Map<number, number[]>(), at = (x: number, y: number, z: number) => (Math.floor(x / CELL) + 200) * 1e6 + (Math.floor(y / CELL) + 200) * 1e3 + Math.floor(z / CELL) + 200
  for (let v = 0; v < skin.length; v += 3) { const k = at(skin[v], skin[v + 1], skin[v + 2]); (cells.get(k) ?? cells.set(k, []).get(k)!).push(v) }
  for (let i = 0; i < positions.length; i += 3) {
    let near = -1, best = CELL ** 2
    for (let c = 0; c < 27; c++) for (const v of cells.get(at(positions[i] + ((c % 3) - 1) * CELL, positions[i + 1] + ((((c / 3) | 0) % 3) - 1) * CELL, positions[i + 2] + (((c / 9) | 0) - 1) * CELL)) ?? []) {
      const far = (skin[v] - positions[i]) ** 2 + (skin[v + 1] - positions[i + 1]) ** 2 + (skin[v + 2] - positions[i + 2]) ** 2
      if (far < best) (best = far), (near = v)
    }
    if (near < 0) continue
    roots.on[i / 3] = near / 3
    roots.share[i / 3] = smoothstep(CELL, close, Math.sqrt(best))
  }
  if (fades) fade(roots, positions, indices, fades)
  for (let i = 0; i < positions.length; i += 3) {
    const much = roots.share[i / 3], from = roots.on[i / 3] * 4, to = (i / 3) * 4, sum = new Map<number, number>()
    if (!much) continue
    for (let k = 0; k < 4; k++) for (const [b, w] of [[bones[from + k], weights[from + k] * much], [skinIndex[to + k], skinWeight[to + k] * (1 - much)]]) sum.set(b, (sum.get(b) ?? 0) + w)
    const most = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), all = most.reduce((t, x) => t + x[1], 0)
    for (let k = 0; k < 4; k++) (skinIndex[to + k] = most[k]?.[0] ?? 0), (skinWeight[to + k] = (most[k]?.[1] ?? 0) / all)
  }
  return roots
}

/** The lids of this person, for the skin of the head as it is worn and for what grows on the lids; the lashes grow anew on each pose. */
export function lidMoves(base: Base, plan: NeckPlan, person: Person, { worn, head, parts, size }: Whole): { skin: LidMoves; parts: Record<string, LidMoves>; lashes: Ribbons[] } {
  const make = poser(base, person), rest = make(), names = Object.keys(LIDS) as Lid[], poses = names.map((lid) => make(LIDS[lid]))
  const moves = (positions: Float32Array, indices: Uint32Array, start: Float32Array, ends: Float32Array[], at: (v: number) => number): LidMoves => {
    const flat = vertexNormals(positions, indices), position = {} as LidMoves['position'], normal = {} as LidMoves['normal']
    names.forEach((lid, i) => {
      const move = (position[lid] = new Float32Array(positions.length))
      for (let v = 0; v < move.length / 3; v++) for (let k = 0, from = at(v) * 3; from >= 0 && k < 3; k++) move[v * 3 + k] = (ends[i][from + k] - start[from + k]) * size
      normal[lid] = vertexNormals(positions.map((p, k) => p + move[k]), indices).map((n, k) => n - flat[k])
    })
    for (const all of [position, normal]) all.half = all.half.map((v, k) => v - all.shut[k] / 2)
    return { position, normal }
  }
  const point = (p: V3) => p.map((v, k) => head.origin[k] + (v - rest.head.origin[k]) * size) as V3, place = (p: ArrayLike<number>) => Float32Array.from(p, (v, i) => head.origin[i % 3] + (v - rest.head.origin[i % 3]) * size)
  return {
    lashes: poses.map((p) => lashesOn(person, moved(p.head, place(p.head.positions), point))),
    skin: moves(worn.positions, plan.indices, rest.head.positions, poses.map((p) => p.head.positions), (v) => plan.own[v - plan.cut.length] ?? -1),
    parts: Object.fromEntries(['tear', 'caruncle'].map((name) => [name, moves(parts[name].positions, parts[name].indices, rest.parts[name].positions, poses.map((p) => p.parts[name].positions), (v) => v)])),
  }
}

/** What the face of one person needs to move: the inside of the mouth where the head is worn, and how far brows and lids may come down. */
export interface WornMouth extends Placed, Awake { parts: Mouth['parts']; /** points of the worn skin that line the mouth, and how far each stands back */ lining: Mouth['lining'] }
/** Where the head of somebody is, and how much larger than the model. */
export interface Placed { origin: V3; size: number }
export function mouthOf(base: Base, plan: NeckPlan, person: Person, { origin, size }: Placed): WornMouth {
  const make = poser(base, person), rest = make(), { parts, lining } = fitMouth(base, rest), place = new Map(plan.own.map((v, i) => [v, plan.cut.length + i]))
  return {
    origin, size, ...awake(base, make),
    parts: Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, { ...part, positions: part.positions.map((v, i) => origin[i % 3] + (v - rest.head.origin[i % 3]) * size) }])) as Mouth['parts'],
    lining: { at: lining.at.map((v) => place.get(v)!), by: lining.by.map((v) => v * size) },
  }
}

/** The same head at another place, where its skin is already. */
const moved = (h: Head, positions: Float32Array, point: (p: V3) => V3) => ({
  ...h, positions, origin: point(h.origin), eyes: h.eyes.map(point) as Head['eyes'], lashes: h.lashes.map((line) => line.map(point)),
  landmarks: Object.fromEntries(Object.entries(h.landmarks).map(([name, p]) => [name, point(p)])),
}) as Head
