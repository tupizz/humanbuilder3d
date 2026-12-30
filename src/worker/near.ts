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

export type HairPart = keyof HairData['parts']
export interface Near {
  shape: Shape
  /** where the points of the hair are now, for each part */
  hair: Partial<Record<HairPart, Float32Array>>
  /** where both garments lie at rest, shirt first */
  clothes?: Float32Array
}

/** The skin that carries hair: a point of it every so many metres, and how many of them each point of the hair listens to. */
const APART = 0.012, HEARD = 6

interface Carried { from: Float32Array; on: Uint16Array; share: Float32Array }
/** the clothes of whoever is held, and what the points of each garment listen to, shirt first */
interface Worn { from: Fitted; anchors: Anchors[] }
/** `skin` is the body, the head and the shirt, which hair lies on alike */
export interface Held { skin: Float32Array; points: Uint32Array; hair: Partial<Record<HairPart, Carried>>; clothes?: Worn }

/** Somebody in clothes made for them: the skin of the body and both garments, shirt first, at rest. */
export interface Fitted { person: Person; skin: Float32Array; clothes: Float32Array }
/** The same person as light and as heavy as they can be: between these two and the one who is held clothes are guessed. */
export type Ends = [lightest: Fitted, heaviest: Fitted]
export const endsOf = (person: Person): Person[] => weightRange(person).map((kg) => withWeight(person, kg))
/** kilograms for a height, squared metres */
const buildOf = (person: Person) => weightOf(person) / person.height ** 2

/** Whoever is taller is wider too, by this power of it: site/home/stretch.ts tells how it was measured. */
const WIDER = 0.62
/** The clothes of `one` on somebody else: pulled to their height as a whole, and along with the skin for the rest. On the skin alone cloth is pressed together where a body gets smaller. `bare` holds at least the points of the body. */
function onto({ person, skin, clothes }: Fitted, anchors: Anchors[], { height }: Person, bare: Float32Array): Float32Array {
  const up = height / person.height, side = up ** WIDER, pull = [side, up, side], to = clothes.map((v, i) => v * pull[i % 3])
  let first = 0
  for (const own of anchors) {
    everyShare(own, (i, v, share) => { const w = Math.fround(share); for (let k = 0; k < 3; k++) to[(first + i) * 3 + k] += w * (bare[v * 3 + k] - pull[k] * skin[v * 3 + k]) })
    first += own.start.length - 1
  }
  return to
}
/** Between the clothes that are held, which lie as they should, and those of the lighter or the heavier end. */
function guessed({ from, anchors }: Worn, [lightest, heaviest]: Ends, person: Person, bare: Float32Array): Float32Array {
  const own = buildOf(from.person), build = buildOf(person), end = build < own ? lightest : heaviest, t = Math.min(1, (build - own) / (buildOf(end.person) - own) || 0), near = onto(from, anchors, person, bare)
  if (!t) return near
  const far = onto(end, anchors, person, bare)
  return near.map((v, i) => v + t * (far[i] - v))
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
  return { skin, points: Uint32Array.from(points), hair, clothes: outfit && { from: fitted(person, whole, outfit), anchors: [outfit.shirt.from, outfit.trousers.from] } }
}

export const fitted = (person: Person, { body }: Pick<Shape, 'body'>, { shirt, trousers }: Outfit): Fitted => ({ person, skin: body.positions, clothes: joined(shirt.positions, trousers.positions) })

function joined(a: Float32Array, b: Float32Array): Float32Array {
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
 * Whoever wears clothes needs `ends`: cloth that only went along with the skin would be pressed together where a heavy body gets thin.
 * They may have been made for the same person at another height or age, and then lie a few millimetres from where they should.
 */
export function nearby(data: SkinData, base: Base, plan: NeckPlan, { skin, points, hair, clothes }: Held, person: Person, ends?: Ends): Near {
  const shape = shapeWhole(data, base, plan, person), near: Near = { shape, hair: {} }, bare = skinOf(shape)
  if (clothes) near.clothes = guessed(clothes, ends!, person, bare)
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
