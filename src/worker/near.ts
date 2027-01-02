/** Somebody a little different from the person who is made, fast enough to follow a finger: a body and a face of their own, in the hair and the clothes they already wear. */
import type { SkinData } from '../body/skin.ts'
import { everyShare, type Anchors } from '../clothes/drape.ts'
import type { Outfit } from '../clothes/outfit.ts'
import type { HairData } from '../hair/build.ts'
import type { Base } from '../head/base/face.ts'
import type { NeckPlan } from '../person/join.ts'
import { weightOf, type Person } from '../person/person.ts'
import { weightRange, withWeight } from '../person/range.ts'
import { shapeWhole, type Shape } from '../person/whole.ts'
import type { Drawn } from '../render/cloth.ts'

export type HairPart = keyof HairData['parts']
export interface Near {
  shape: Shape
  /** where the points of the hair are now, for each part */
  hair: Partial<Record<HairPart, Float32Array>>
  /** where both garments lie at rest, shirt first */
  clothes?: Float32Array
  /** which of the ends the trousers are drawn like; without it, like those that are held */
  like?: 0 | 1
  /** the triangles of that end, which the page knows */
  trousers?: Drawn
}

/** The skin that carries hair: a point of it every so many metres, and how many of them each point of the hair listens to. */
const APART = 0.012, HEARD = 6

interface Carried { from: Float32Array; on: Uint16Array; share: Float32Array }
/** the clothes of whoever is held, where the numbers of the trousers begin and how high their legs do, what the points of each garment listen to, shirt first, where that skin was under the clothes that were asked about, and how the cloth hangs together */
interface Worn { from: Fitted; trousers: number; fork: number; anchors: Anchors[]; under: WeakMap<Fitted, Float32Array>; net: Net }
/** `skin` is the body, the head and the shirt, which hair lies on alike */
export interface Held { skin: Float32Array; points: Uint32Array; hair: Partial<Record<HairPart, Carried>>; clothes?: Worn }

/** Somebody in clothes made for them: the skin of the body and both garments, shirt first, at rest. The scissors turn the triangles between the legs for each body, and those of another one are folded there. */
export interface Fitted { person: Person; skin: Float32Array; clothes: Float32Array; trousers: Drawn }
/** The same person almost as light and almost as heavy as they can be: between these two and the one who is held clothes are guessed, and a little beyond. */
export type Ends = [light: Fitted, heavy: Fitted]
/** Shares of the range of weights. At its very end the skin folds over the knees, and all would wear the creases of that. */
const LIGHT = 0.08, HEAVY = 0.92
export const endsOf = (person: Person): Person[] => { const [least, most] = weightRange(person); return [LIGHT, HEAVY].map((share) => withWeight(person, least + share * (most - least))) }
/** kilograms for a height, squared metres */
const buildOf = (person: Person) => weightOf(person) / person.height ** 2

/** Whoever is taller is wider too, by this power of it: site/home/stretch.ts tells how it was measured. */
const WIDER = 0.62
/** An end that is nearer than this, as a share of the way to it, tells too little. */
const FAR = 1.5
/** Adds where the skin is that each point of the cloth listens to; `skin` holds at least the points of the body. */
function addSkin(to: Float32Array<ArrayBuffer>, anchors: Anchors[], skin: Float32Array): Float32Array<ArrayBuffer> {
  let first = 0
  for (const own of anchors) {
    const at = first
    everyShare(own, (i, v, share) => {
      const p = (at + i) * 3, q = v * 3
      to[p] += share * skin[q]
      to[p + 1] += share * skin[q + 1]
      to[p + 2] += share * skin[q + 2]
    })
    first += own.start.length - 1
  }
  return to
}
/**
 * Between the clothes that are held, which lie as they should, and those of the light or the heavy end, both pulled to the height of `person` as a whole.
 * Where the skin is not between theirs the cloth goes along, but not into every small hollow of it: it would be pressed together where a body gets smaller.
 */
function guessed({ from, trousers, fork, anchors, under, net }: Worn, ends: Ends | undefined, sure: number, person: Person, bare: Float32Array): Pick<Near, 'clothes' | 'like'> {
  const [light, heavy] = ends ?? [from, from], own = buildOf(from.person), build = buildOf(person), shareOf = (end: Fitted) => (build - own) / (buildOf(end.person) - own) || 0
  // whoever is held may be at an end or beyond it, and then the other one tells more
  const ahead = build < own ? light : heavy, end = Math.abs(shareOf(ahead) - FAR / 2) <= FAR / 2 ? ahead : ahead === light ? heavy : light, t = ends ? sure * shareOf(end) : 0
  const to = new Float32Array(from.clothes.length), off = addSkin(new Float32Array(to.length), anchors, bare)
  for (const [one, share] of [[from, 1 - t], [end, t]] as const) {
    if (!share) continue
    if (!under.has(one)) under.set(one, addSkin(new Float32Array(to.length), anchors, one.skin))
    const { clothes } = one, skin = under.get(one)!, up = person.height / one.person.height, y = share * up, x = share * up ** WIDER
    for (let i = 0; i < to.length; i++) {
      const pull = i % 3 === 1 ? y : x
      to[i] += pull * clothes[i]
      off[i] -= pull * skin[i]
    }
  }
  const smooth = evened(off, net, Math.round(ROUNDS + (1 - sure) * MORE))
  for (let i = 0; i < to.length; i++) to[i] += smooth[i]
  // thighs that get heavy press against each other, and the skin of each would take its cloth into the other
  if (sure < 1) for (let i = trousers; i < to.length; i += 3) if (from.clothes[i + 1] < fork && to[i] / from.clothes[i] < LEAST) to[i] = LEAST * from.clothes[i]
  return { clothes: to, like: t > 0.5 ? (end === light ? 0 : 1) : undefined }
}
/** As much of its way from the middle a leg of the trousers keeps at least. */
const LEAST = 0.05
/** What each point has is shared with its neighbors so many times, and so many more without the ends: a heavy thigh lies in a fold over the knee, which cloth does not follow. */
const ROUNDS = 5, MORE = 35
function evened(off: Float32Array<ArrayBuffer>, { start, next }: Net, rounds: number): Float32Array {
  let now = off, then = new Float32Array(off.length)
  for (let round = 0; round < rounds; round++) {
    for (let v = 0; v < start.length - 1; v++) {
      let x = 0, y = 0, z = 0
      for (let i = start[v]; i < start[v + 1]; i++) { const o = next[i] * 3; x += now[o]; y += now[o + 1]; z += now[o + 2] }
      const many = start[v + 1] - start[v] || 1, p = v * 3
      then[p] = (now[p] + x / many) / 2
      then[p + 1] = (now[p + 1] + y / many) / 2
      then[p + 2] = (now[p + 2] + z / many) / 2
    }
    ;[now, then] = [then, now]
  }
  return now
}

/** The neighbors of each point of both garments, one after the other. */
interface Net { start: Uint32Array; next: Uint32Array }
function netOf({ shirt, trousers }: Outfit): Net {
  const first = shirt.positions.length / 3, near = Array.from({ length: first + trousers.positions.length / 3 }, () => new Set<number>())
  for (const [{ indices }, at] of [[shirt, 0], [trousers, first]] as const) indices.forEach((v, i) => {
    const a = v + at, b = indices[i % 3 === 2 ? i - 2 : i + 1] + at
    near[a].add(b)
    near[b].add(a)
  })
  const start = new Uint32Array(near.length + 1)
  near.forEach((all, v) => (start[v + 1] = start[v] + all.size))
  return { start, next: Uint32Array.from(near.flatMap((all) => [...all])) }
}

const skinOf = ({ body, worn }: Shape) => joined(body.positions, worn.positions)

/** The points of the body that no cloth covers. */
function seen({ body }: Shape, outfit: Outfit | undefined): Uint8Array {
  const open = new Uint8Array(body.positions.length / 3)
  body.indices.forEach((v, i) => (open[v] ||= +!outfit?.shirt.hidden[(i / 3) | 0]))
  return open
}

/** Learns once what carries every point of the hair, so that carrying it is a sum. */
export function hold(person: Person, whole: Shape, parts: Record<HairPart, { positions: Float32Array }>, outfit: Outfit | undefined): Held {
  const skin = outfit ? joined(skinOf(whole), outfit.shirt.positions) : skinOf(whole), open = seen(whole, outfit), low = Math.min(...Object.values(parts).map(({ positions }) => { let y = Infinity; for (let i = 1; i < positions.length; i += 3) y = Math.min(y, positions[i]); return y })) - 0.05
  const taken = new Set<number>(), points: number[] = []
  for (let v = 0; v < skin.length; v += 3) {
    if (skin[v + 1] < low || open[v / 3] === 0) continue
    const cell = (Math.floor(skin[v] / APART) + 200) * 1e6 + (Math.floor(skin[v + 1] / APART) + 200) * 1e3 + Math.floor(skin[v + 2] / APART) + 200
    if (!taken.has(cell)) taken.add(cell), points.push(v / 3)
  }
  points.sort((a, b) => skin[a * 3 + 1] - skin[b * 3 + 1])
  const hair: Held['hair'] = {}
  for (const [name, { positions }] of Object.entries(parts) as [HairPart, { positions: Float32Array }][]) if (positions.length) hair[name] = listening(positions, skin, points)
  const from = outfit && fitted(person, whole, outfit)
  return { skin, points: Uint32Array.from(points), hair, clothes: from && { from, trousers: outfit!.shirt.positions.length, fork: outfit!.trousers.fork, anchors: [outfit!.shirt.from, outfit!.trousers.from], under: new WeakMap(), net: netOf(outfit!) } }
}

export function fitted(person: Person, { body }: Pick<Shape, 'body'>, { shirt, trousers, worn }: Outfit): Fitted {
  const clothes = joined(shirt.positions, trousers.positions)
  return { person, skin: body.positions, clothes, trousers: { positions: clothes.subarray(shirt.positions.length), indices: trousers.indices, worn } }
}

function joined(a: Float32Array, b: Float32Array): Float32Array<ArrayBuffer> {
  const all = new Float32Array(a.length + b.length)
  all.set(a)
  all.set(b, a.length)
  return all
}

/** The nearest points of the skin, each by how much nearer it is than the first one left out (Franke and Little 1980), so that what they say changes smoothly along a hair. */
function listening(positions: Float32Array, skin: Float32Array, points: number[]): Carried {
  const count = positions.length / 3, on = new Uint16Array(count * HEARD), share = new Float32Array(count * HEARD), near = new Int32Array(HEARD + 1), far = new Float64Array(HEARD + 1), height = Float64Array.from(points, (v) => skin[v * 3 + 1])
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2], to = i * HEARD
    // both sides of a ribbon start in one place
    if (i && x === positions[i * 3 - 3] && y === positions[i * 3 - 2] && z === positions[i * 3 - 1]) {
      on.copyWithin(to, to - HEARD, to)
      share.copyWithin(to, to - HEARD, to)
      continue
    }
    far.fill(Infinity)
    let above = 0
    for (let end = height.length; above < end;) { const half = (above + end) >> 1; height[half] < y ? (above = half + 1) : (end = half) }
    // from its own height up and down, until the rest is too far for its height alone
    for (let up = above, down = above - 1; ;) {
      const rise = up < height.length ? height[up] - y : Infinity, fall = down >= 0 ? y - height[down] : Infinity, least = Math.min(rise, fall)
      if (least === Infinity || least * least >= far[HEARD]) break
      const p = rise < fall ? up++ : down--, v = points[p] * 3, d = (skin[v] - x) ** 2 + (skin[v + 1] - y) ** 2 + (skin[v + 2] - z) ** 2
      if (d >= far[HEARD]) continue
      let at = HEARD
      while (at && far[at - 1] > d) (far[at] = far[at - 1]), (near[at] = near[at - 1]), at--
      far[at] = d
      near[at] = p
    }
    const edge = Math.sqrt(far[HEARD])
    let all = 0
    for (let k = 0; k < HEARD; k++) all += share[to + k] = ((edge - Math.sqrt(far[k]) + 1e-9) / (Math.sqrt(far[k]) + 1e-6)) ** 2
    for (let k = 0; k < HEARD; k++) (share[to + k] /= all), (on[to + k] = near[k])
  }
  return { from: positions, on, share }
}

/**
 * Without `ends`, or as long as they are not `sure` (0 to 1), clothes only go along with the skin, evened out: smooth, but up to 3 cm too wide or too narrow where a heavy body gets thin or a thin one heavy.
 * The ends may have been made for the same person at another height or age, and then clothes lie a few millimetres from where they should.
 */
export function nearby(data: SkinData, base: Base, plan: NeckPlan, { skin, points, hair, clothes }: Held, person: Person, ends?: Ends, sure = ends ? 1 : 0): Near {
  const shape = shapeWhole(data, base, plan, person, { about: true }), near: Near = { shape, hair: {} }, bare = skinOf(shape)
  if (clothes) Object.assign(near, guessed(clothes, ends, sure, person, bare))
  const now = near.clothes ? joined(bare, near.clothes.subarray(0, skin.length - bare.length)) : bare, moved = new Float32Array(points.length * 3)
  points.forEach((v, p) => { for (let k = 0; k < 3; k++) moved[p * 3 + k] = now[v * 3 + k] - skin[v * 3 + k] })
  for (const [name, { from, on, share }] of Object.entries(hair) as [HairPart, Carried][]) {
    const to = (near.hair[name] = new Float32Array(from))
    for (let i = 0; i < on.length; i++) {
      const at = ((i / HEARD) | 0) * 3, p = on[i] * 3, w = share[i]
      to[at] += w * moved[p]
      to[at + 1] += w * moved[p + 1]
      to[at + 2] += w * moved[p + 2]
    }
  }
  return near
}
