/** The net of the far person, worked out once on a body of middle size: the same points and triangles for everybody. */
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { localRotations } from '../../src/body/joints.ts'
import { ARM, shareOf } from '../../src/clothes/drape.ts'
import { cut, type Anchor, type Pattern } from '../../src/clothes/cut.ts'
import { zoneOf } from '../../src/crowd/zones.ts'
import { Region } from '../../src/head/cage.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { areas, finder, lay, neighbours, type Laid } from './lay.ts'
import { base, BODY, bone, covers, cut as clothes, data, headTriangles, MARK, middleNear as middle, ofHead, plan, skinIndex, skinWeight, type Near } from './near.ts'
import { reduce } from './reduce.ts'

/** Triangles of body and head without the hair, and the longest side of one, meters. */
const FINE = 1975, LONG = 0.13
/** The same of the body alone in the simple net, whose head has 63 more. */
const SIMPLE = 270
const deg = Math.PI / 180
const { worn, rest, bare } = middle, joint = (name: string) => rest[bone(name)]
export const spot = (p: ArrayLike<number>, a: Anchor) => [0, 1, 2].map((k) => a.reduce((s, [v, w]) => s + w * p[v * 3 + k], 0))
export const spots = (p: ArrayLike<number>, anchors: Anchor[]) => Float32Array.from(anchors.flatMap((a) => spot(p, a)))
const triples = (corners: number[]) => Array.from({ length: corners.length / 3 }, (_, t) => corners.slice(t * 3, t * 3 + 3))
const SKIN = zoneOf('skin'), SHIRT = zoneOf('shirt'), TROUSERS = zoneOf('trousers'), FOREARM = zoneOf('forearm'), SHIN = zoneOf('shin'), LIPS = zoneOf('lips'), EYES = zoneOf('eyes'), BROWS = zoneOf('brows')

/** The seen skin of trunk and limbs, cut where one thing ends and the next begins. */
function parted(): Pattern {
  const { indices, mark } = data.worn, arm = shareOf(middle.whole.body, ARM)
  let p: Pattern = { anchors: Array.from({ length: BODY }, (_, v): Anchor => [[v, 1]]), corners: [], part: [] }
  mark.forEach((m, t) => {
    if (plan.hidden[t] || m === MARK.hidden || m === MARK.shoe || m === MARK.sole) return
    p.corners.push(...indices.subarray(t * 3, t * 3 + 3))
    p.part.push(SKIN)
  })
  const weigh = (a: Anchor) => a.reduce((s, [v, w]) => s + w * arm[v], 0)
  // the edges of the shirt: how far each point is from them, and on which side
  const { pattern, edge } = clothes.shirt, lines = [edge.neck, edge.hem, ...edge.sleeves].flatMap((ring) => ring.map((v, i) => [v, ring[(i + 1) % ring.length]].map((u) => spot(bare, pattern.anchors[u]))))
  const away = (q: number[]) => Math.min(...lines.map(([a, b]) => {
    const e = b.map((v, k) => v - a[k]), d = q.map((v, k) => v - a[k]), s = Math.min(1, Math.max(0, (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 + 1e-12)))
    return Math.hypot(...d.map((v, k) => v - s * e[k]))
  }))
  p = cut(p, (a) => (covers[a[0][0]] === SHIRT ? -1 : 1) * Math.max(1e-5, away(spot(bare, a))), SHIRT)
  const legs = clothes.trousers.legs.flat(), end = legs.reduce((s, v) => s + spot(bare, clothes.trousers.pattern.anchors[v])[1], 0) / legs.length
  p = cut(p, (a) => (weigh(a) > 0.5 ? 1 : spot(bare, a)[1] - end))
  const below = p.anchors.map((a) => spot(bare, a)), high = joint('spine_03')[1]
  p.part = p.part.map((part, t) => {
    if (part === SHIRT) return part
    const own = p.corners.slice(t * 3, t * 3 + 3), y = own.reduce((s, v) => s + below[v][1], 0) / 3
    return own.every((v) => weigh(p.anchors[v]) > 0.5) ? FOREARM : y > high ? SKIN : TROUSERS
  })
  // cuts inside one part leave the others whole
  const within: Within = (part, field, below) => {
    const inside = new Set(p.corners.filter((_, i) => p.part[(i / 3) | 0] === part)), old = p.part.slice()
    const only: Pattern = { anchors: p.anchors, corners: p.corners.filter((_, i) => old[(i / 3) | 0] === part), part: old.filter((q) => q === part) }, own = cut(only, (a) => { const q = spot(bare, a); return field(q, q[0]) }, below)
    const key = (a: Anchor) => a.map(([v, w]) => `${v}:${w.toFixed(5)}`).sort().join(), known = new Map([...inside].map((v) => [key(p.anchors[v]), v])), anchors = p.anchors.slice()
    const to = own.anchors.map((a) => { const k = key(a), v = known.get(k); return v ?? anchors.push(a) - 1 })
    return (p = { anchors, corners: [...p.corners.filter((_, i) => old[(i / 3) | 0] !== part), ...own.corners.map((v) => to[v])], part: [...old.filter((q) => q !== part), ...own.part] })
  }
  const E = joint('lowerarm_l'), W = joint('hand_l'), long = Math.hypot(...W.map((v, k) => v - E[k])), d = W.map((v, k) => (v - E[k]) / long)
  within(FOREARM, ([x, y, z]) => long - 0.012 - ((Math.abs(x) - E[0]) * d[0] + (y - E[1]) * d[1] + (z - E[2]) * d[2]), SKIN)
  within(TROUSERS, ([, y]) => y - joint('calf_l')[1] - 0.05, SHIN)
  for (const side of ['l', 'r'] as const) p = mitten(p, side, within)
  // the shoes
  mark.forEach((m, t) => {
    if (m !== MARK.shoe && m !== MARK.sole) return
    p.corners.push(...Array.from(indices.subarray(t * 3, t * 3 + 3), (v) => p.anchors.push([[v, 1]]) - 1))
    p.part.push(zoneOf(m === MARK.shoe ? 'shoe' : 'sole'))
  })
  return welded(p)
}

/** Cuts one part along a line; what lies below it becomes another part. */
type Within = (part: number, field: (q: number[], x: number) => number, below: number) => Pattern
/** Four fingers of so few triangles would be thorns: they close to one blunt piece, whose points lie on the fingers themselves. The thumb stays apart. */
function mitten(p: Pattern, side: 'l' | 'r', within: Within): Pattern {
  const CUT = 99, names = ['index', 'middle', 'ring', 'pinky'], minus = (a: number[], b: number[]) => a.map((v, k) => v - b[k]), dot = (a: number[], b: number[]) => a.reduce((s, v, k) => s + v * b[k], 0), unit = (a: number[]) => a.map((v) => v / Math.hypot(...a))
  const mean = (list: number[][]) => [0, 1, 2].map((k) => list.reduce((s, q) => s + q[k], 0) / list.length), at = (v: number) => [...worn.subarray(v * 3, v * 3 + 3)]
  const by = names.map((name) => ['01', '02', '03'].map((n) => { const b = bone(`${name}_${n}_${side}`), out = new Float32Array(BODY); for (let i = 0; i < BODY * 4; i++) if (skinIndex[i] === b) out[i >> 2] += skinWeight[i]; return out }))
  const all = Array.from({ length: BODY }, (_, v) => v), fingers = by.map(([one, two, three]) => {
    const own = all.filter((v) => one[v] + two[v] + three[v] > 0.6), knee = (a: Float32Array, b: Float32Array) => mean(own.filter((v) => a[v] > 0.25 && b[v] > 0.25).map(at)), first = knee(one, two), second = knee(two, three), way = unit(minus(second, first)), end = Math.max(...own.map((v) => dot(minus(at(v), second), way)))
    return { own, way, middles: [first, second, second.map((v, k) => v + way[k] * end * 0.7)] }
  })
  const along = unit(mean(fingers.map((f) => f.way))), across = unit(minus(fingers[0].middles[0], fingers[3].middles[0])), palm = joint(`hand_${side}`)
  // the way out of the back of the fingers, which bend towards the palm
  let back = [across[1] * along[2] - across[2] * along[1], across[2] * along[0] - across[0] * along[2], across[0] * along[1] - across[1] * along[0]]
  if (dot(back, minus(mean(fingers.map((f) => f.middles[0])), palm)) < 0) back = back.map((v) => -v)
  // the fingers part where the skin belongs to two of them
  const web = all.filter((v) => by.filter((f) => f[0][v] > 0.1).length > 1), way = unit(minus(mean(web.map(at)), palm)), level = Math.min(...web.map((v) => dot(at(v), way)))
  p = within(SKIN, (q, x) => (x > 0 === (side === 'l') && Math.hypot(...minus(q, palm)) < 0.3 ? level - dot(q, way) : 1), CUT)
  // what lies beyond that line and is no finger is the thumb
  const beyond = p.part.flatMap((part, t) => (part === CUT ? [t] : [])), corners = (t: number) => p.corners.slice(t * 3, t * 3 + 3), four = new Set(fingers.flatMap((f) => f.own)), gone = new Set<number>(), near = new Map<number, number[]>()
  for (const t of beyond) for (const v of corners(t)) near.set(v, [...(near.get(v) ?? []), t])
  for (const open = beyond.filter((t) => corners(t).every((v) => p.anchors[v].every(([u]) => four.has(u)))); open.length;) {
    const t = open.pop()!
    if (gone.has(t)) continue
    gone.add(t)
    for (const v of corners(t)) open.push(...near.get(v)!)
  }
  const ring = rings([...gone].map(corners)).reduce((a, b) => (b.length > a.length ? b : a)).reverse()
  const out: Pattern = { anchors: p.anchors.slice(), corners: [], part: [] }
  p.part.forEach((part, t) => { if (!gone.has(t)) out.corners.push(...corners(t)), out.part.push(part === CUT ? SKIN : part) })
  // round each row of knuckles and round the tips: the back from forefinger to little finger, then the palm
  const flip = back.map((v) => -v), little = across.map((v) => -v), round: [number, number[]][] = [[0, across], [0, back], [1, back], [2, back], [3, back], [3, little], [3, flip], [2, flip], [1, flip], [0, flip]]
  // two rows are joined as the same way round the finger, not as what happens to lie closest where the hand bends at the knuckles
  const flat = (list: number[], off: number[]) => {
    const q = list.map((v) => { const at = spot(worn, out.anchors[v]); return [dot(at, across), dot(at, off)] }), [x, y] = [0, 1].map((k) => { const all = q.map((c) => c[k]), low = Math.min(...all), high = Math.max(...all); return all.map((c) => (2 * (c - low)) / (high - low) - 1) })
    return x.map((c, i) => [c, y[i]])
  }
  const turning = (q: number[][]) => q.reduce((s, [x, y], i) => { const [u, v] = q[(i + 1) % q.length]; return s + x * v - y * u }, 0)
  let low = ring, outer = unit(along.map((v, k) => dot(along, way) * way[k] - v))
  for (const row of [0, 1, 2]) {
    let up = round.map(([f, d]) => {
      const { own, way, middles } = fingers[f], worth = (v: number) => { const q = minus(at(v), middles[row]); return dot(q, d) - 2 * Math.abs(dot(q, way)) }
      return out.anchors.push([[own.reduce((a, b) => (worth(b) > worth(a) ? b : a)), 1]]) - 1
    })
    const one = flat(low, outer)
    if (turning(flat(up, back)) > 0 !== turning(one) > 0) up = up.reverse()
    const both = [...one, ...flat(up, back)], ids = [...low, ...up], faces = zip(Float32Array.from(both.flatMap((q) => [...q, 0])), low.map((_, i) => i), up.map((_, i) => i + low.length)).map((t) => t.map((i) => ids[i]))
    out.corners.push(...faces.flat()); out.part.push(...faces.map(() => SKIN))
    low = up; outer = back
  }
  const end = closed(spots(worn, out.anchors), low)
  out.corners.push(...end.flat()); out.part.push(...end.map(() => SKIN))
  return out
}

const origin = new Map([...ofHead].map(([o, v]) => [v, o])), region = (v: number) => { const o = origin.get(v); return o === undefined ? Region.skin : base.zone[o] }
/** the edges of the lids, upper and lower of the left eye and then of the right one, from the nose outwards */
const lids: number[][] = (() => {
  const place = new Map(Array.from(base.surfaces.skin.vertices, (v, i) => [v, i])), { data: list, shape } = base.tables.lines
  let from = 0
  return shape.map((n) => Array.from(list.subarray(from, (from += n)), (v) => ofHead.get(place.get(v)!)!))
})()
/** The head joined to the body, without what lies behind lids, lips and nostrils; lips and brows are parts of their own. */
function faced(p: Pattern): Pattern {
  const edge = new Set(lids.flat()), all = headTriangles.filter((t) => !t.some((v) => region(v) === Region.mouth || region(v) === Region.nostril)), sides = new Map<string, number>()
  all.forEach((t, f) => t.forEach((a, k) => sides.set(`${a},${t[(k + 1) % 3]}`, f)))
  // from the bottom of each socket up to the edges of its lids
  const behind = new Set<number>()
  for (const side of [1, -1]) {
    let deep = -1
    all.forEach((t, f) => { if (t.every((v) => region(v) === Region.lid && worn[v * 3] * side > 0) && (deep < 0 || worn[t[0] * 3 + 2] < worn[all[deep][0] * 3 + 2])) deep = f })
    for (const open = [deep]; open.length;) {
      const f = open.pop()!
      if (behind.has(f)) continue
      behind.add(f)
      all[f].forEach((a, k) => { const b = all[f][(k + 1) % 3], next = sides.get(`${b},${a}`); if (next !== undefined && !(edge.has(a) && edge.has(b))) open.push(next) })
    }
  }
  if (behind.size > 1400) throw new Error('the edges of the lids do not close')
  const seen = all.filter((_, f) => !behind.has(f)), first = p.anchors.length, head: Pattern = { anchors: Array.from({ length: bare.length / 3 }, (_, v): Anchor => [[v, 1]]), corners: seen.flat(), part: seen.map((t) => (t.every((v) => region(v) === Region.lip) ? LIPS : SKIN)) }
  const { data: marks } = base.tables.marks, place = new Map(Array.from(base.surfaces.skin.vertices, (v, i) => [v, i])), brows = [17, 22].map((m) => Array.from({ length: 5 }, (_, i) => spot(worn, [0, 1, 2].map((k): [number, number] => [ofHead.get(place.get(marks[(m + i) * 3 + k])!)!, 1 / 3]))))
  const lined = cut(head, (a) => {
    const q = spot(worn, a)
    return Math.min(...brows.flatMap((line) => line.slice(1).map((b, i) => {
      const c = line[i], e = b.map((v, k) => v - c[k]), s = Math.min(1, Math.max(0, e.reduce((t, v, k) => t + v * (q[k] - c[k]), 0) / e.reduce((t, v) => t + v * v, 0)))
      return Math.hypot(...q.map((v, k) => v - c[k] - s * e[k]))
    }))) - BROW
  }, BROWS)
  return welded({ anchors: [...p.anchors, ...lined.anchors], corners: [...p.corners, ...lined.corners.map((v) => v + first)], part: [...p.part, ...lined.part] })
}
/** half the height of a brow, meters */
const BROW = 0.0036

/** One point for each place, and no point that nobody uses. A cut that passes right beside a point goes through it, or it would leave splinters. */
function welded(p: Pattern): Pattern {
  const known = new Map<string, number>(), anchors: Anchor[] = [], out: Pattern = { anchors, corners: [], part: [] }
  const at = (v: number) => {
    const most = p.anchors[v].filter(([, w]) => w > 0.1), all = most.reduce((s, [, w]) => s + w, 0), a = most.map(([u, w]): [number, number] => [u, w / all]), key = a.map(([u, w]) => `${u}:${w.toFixed(5)}`).sort().join()
    let i = known.get(key)
    if (i === undefined) known.set(key, (i = anchors.push(a) - 1))
    return i
  }
  p.part.forEach((part, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => at(p.corners[t * 3 + k]))
    if (a !== b && b !== c && c !== a) out.corners.push(a, b, c), out.part.push(part)
  })
  return out
}

/** The body bent at every joint, so that points stay where the outline of a bent limb needs them. */
function bent(): Float32Array {
  const limb = (s: number) => ({ arm: { elbow: 1.7, abd: 0.5, flex: 0.6 * s }, leg: { flex: 0.9, knee: 1.5, abd: 0.15 } })
  const turns = localRotations(middle.whole.measures, { l: limb(1), r: limb(-1), spine: { flex: 0.3 } })
  return skin(worn, skinIndex, skinWeight, skinMatrices(rest, forward(rest, { rotations: turns, translation: [0, 0, 0] })))
}

const trunk = parted(), body = faced(trunk), bodyFaces = triples(body.corners), ofTrunk = trunk.part.length
/** The points where one part meets another, or nothing. */
const onBorder = (one: number, two: number | undefined) => {
  const parts = new Map<string, number>(), out = new Set<number>()
  bodyFaces.forEach((t, f) => t.forEach((a, k) => body.part[f] === one && parts.set(`${a},${t[(k + 1) % 3]}`, f)))
  for (const name of parts.keys()) {
    const [a, b] = name.split(',').map(Number)
    if (beyond.get(`${b},${a}`) === two) out.add(a).add(b)
  }
  return out
}
const beyond = new Map(bodyFaces.flatMap((t, f) => t.map((a, k): [string, number] => [`${a},${t[(k + 1) % 3]}`, body.part[f]])))
const hem = onBorder(SHIRT, TROUSERS), hemRing = rings(bodyFaces.filter((_, f) => body.part[f] === SHIRT)).find((r) => r.every((v) => hem.has(v)))!
const cuffs = onBorder(SHIN, undefined)
/** where the sleeves end, left and right */
const sleeves = rings(bodyFaces.filter((_, f) => body.part[f] === SHIRT)).filter((r) => r !== hemRing && !r.some((v) => hem.has(v)) && Math.abs(r.reduce((s, v) => s + spot(bare, body.anchors[v])[0], 0) / r.length) > 0.1)
/** for each point there the two points of the near sleeve that it lies between, and how far it is from the first to the second */
const mouths = sleeves.flat().map((v): [number, number, number, number] => {
  const { pattern, edge } = clothes.shirt, q = spot(bare, body.anchors[v])
  let best: [number, number, number, number] = [v, 0, 0, 0], least = Infinity
  for (const ring of edge.sleeves) ring.forEach((one, i) => {
    const two = ring[(i + 1) % ring.length], [a, b] = [one, two].map((u) => spot(bare, pattern.anchors[u])), e = b.map((x, k) => x - a[k]), d = q.map((x, k) => x - a[k]), share = Math.min(1, Math.max(0, e.reduce((s, x, k) => s + x * d[k], 0) / (e.reduce((s, x) => s + x * x, 0) + 1e-12))), far = Math.hypot(...d.map((x, k) => x - share * e[k]))
    if (far < least) (least = far), (best = [v, one, two, share])
  })
  return best
})

/** Where the points of the cut body lie on a person: the shirt ends level, and the trousers reach over the shoe. */
export function placed(who: Near): Float32Array {
  const p = spots(who.worn, body.anchors), { shirt } = who.outfit
  let low = Infinity
  for (let i = 1; i < shirt.outer * 3; i += 3) low = Math.min(low, shirt.positions[i])
  const line = Math.min(...[...hem].map((v) => spot(who.bare, body.anchors[v])[1]))
  for (const v of below) p[v * 3 + 1] = Math.min(p[v * 3 + 1], low - 0.3 * Math.max(0, line - spot(who.bare, body.anchors[v])[1]))
  // an edge is all shirt: its points stand off the skin as those of the shirt beside them, not halfway to what lies below, and the ring runs smoothly
  const edge = (ring: number[], passes: number) => {
    const off = ring.map((v) => {
      const own = body.anchors[v].filter(([u]) => covers[u] === SHIRT), all = own.reduce((s, [, w]) => s + w, 0)
      return all ? [0, 1, 2].map((k) => own.reduce((s, [u, w]) => s + w * (who.worn[u * 3 + k] - who.bare[u * 3 + k]), 0) / all) : undefined
    }), n = ring.length
    // a point just outside the cloth stands off as the nearest ones on the ring do that touch it
    let line = ring.map((v, i) => {
      let a = 0, z = 0
      while (a < n && !off[(i - a + n) % n]) a++
      while (z < n && !off[(i + z) % n]) z++
      const one = off[(i - a + n) % n]!, two = off[(i + z) % n]!, share = a + z ? a / (a + z) : 0
      return spot(who.bare, body.anchors[v]).map((q, k) => q + one[k] * (1 - share) + two[k] * share)
    })
    for (let pass = 0; pass < passes; pass++) line = line.map((q, i) => { const a = line.at(i - 1)!, b = line[(i + 1) % line.length]; return q.map((v, k) => (a[k] + 2 * v + b[k]) / 4) })
    return line
  }
  edge(hemRing, 30).forEach(([x, , z], i) => p.set([x, low, z], hemRing[i] * 3))
  // the end of a sleeve lies on that of the near shirt
  for (const [v, one, two, share] of mouths) p.set([0, 1, 2].map((k) => shirt.positions[one * 3 + k] * (1 - share) + shirt.positions[two * 3 + k] * share), v * 3)
  for (const v of cuffs) p[v * 3 + 1] -= 0.035
  return p
}
const below = new Set(body.corners.filter((_, i) => body.part[(i / 3) | 0] === TROUSERS))
const cuffed = new Set(sleeves.flat())
const isShoe = (z: number) => z === zoneOf('shoe') || z === zoneOf('sole')
const vertexAt = new Map(body.anchors.flatMap((a, i): [number, number][] => (a.length === 1 ? [[a[0][0], i]] : [])))
/** Open rings, each in the order in which triangles that close it would run. */
function rings(faces: number[][]): number[][] {
  const there = new Set(faces.flatMap((t) => t.map((a, k) => `${a},${t[(k + 1) % 3]}`))), next = new Map<number, number>(), out: number[][] = []
  for (const t of faces) t.forEach((a, k) => { const b = t[(k + 1) % 3]; if (!there.has(`${b},${a}`)) next.set(b, a) })
  while (next.size) {
    const ring: number[] = []
    for (let v = next.keys().next().value; v !== undefined && next.has(v);) { ring.push(v); const to: number = next.get(v)!; next.delete(v); v = to }
    out.push(ring)
  }
  return out
}
/** Closes a ring, always across its shortest side. */
function closed(p: Float32Array, ring: number[]): number[][] {
  const left = ring.slice(), out: number[][] = [], apart = (a: number, b: number) => Math.hypot(...[0, 1, 2].map((k) => p[a * 3 + k] - p[b * 3 + k]))
  while (left.length > 2) {
    const n = left.length, i = left.map((_, k) => k).reduce((a, b) => (apart(left[(b + n - 1) % n], left[(b + 1) % n]) < apart(left[(a + n - 1) % n], left[(a + 1) % n]) ? b : a))
    out.push([left[(i + n - 1) % n], left[i], left[(i + 1) % n]])
    left.splice(i, 1)
  }
  return out
}
function chained(faces: number[][], part: number[]): [number, number][] {
  const sides = new Map<string, number>(), out: [number, number][] = []
  faces.forEach((t, f) => t.forEach((a, k) => {
    const b = t[(k + 1) % 3], other = sides.get(`${b},${a}`)
    if (other === undefined) sides.set(`${a},${b}`, part[f])
    else if (other !== part[f]) out.push([a, b])
  }))
  return out
}
const settled = placed(middle), shapes = [settled, spots(bent(), body.anchors)], hand = joint('hand_l')
const isHand = (v: number) => Math.abs(shapes[0][v * 3]) > Math.abs(hand[0]) - 0.02 && shapes[0][v * 3 + 1] < hand[1] + 0.02
/** how much the shape of a hand counts beside that of the rest of the body */
const HAND = 1
interface Thin { faces: number[][]; zone: number[] }

/** Body and head in one piece. */
function fineNet(): Thin {
  const p = shapes[0], count = body.anchors.length, line = lids.map((l) => l.map((v) => vertexAt.get(v)!)), mouth = rings(bodyFaces).find((r) => r.every((v) => region(body.anchors[v][0][0]) === Region.lip))!, keep = new Set<number>()
  line.forEach((l, i) => { for (const share of i % 2 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]) keep.add(l[Math.round(share * (l.length - 1))]) })
  const most = (list: number[], value: (v: number) => number) => list.reduce((a, b) => (value(b) > value(a) ? b : a))
  for (const s of [1, -1]) { keep.add(most(mouth, (v) => s * p[v * 3])); keep.add(most(mouth.filter((v) => Math.abs(p[v * 3]) < 0.004), (v) => s * p[v * 3 + 1])) }
  const eyes = line.flat().map((v) => [...p.subarray(v * 3, v * 3 + 3)]).filter((_, i) => i % 4 === 0), lip = mouth.map((v) => [...p.subarray(v * 3, v * 3 + 3)]).filter((_, i) => i % 6 === 0), nose = middle.whole.head.landmarks.prn[2]
  const weight = Float64Array.from({ length: count }, (_, v) => {
    const q = p.subarray(v * 3, v * 3 + 3), own = body.anchors[v][0][0]
    if (own < BODY) return isHand(v) ? HAND : 1
    if (region(own) === Region.ear) return 6
    const near = Math.min(...[...eyes, ...lip].map((e) => Math.hypot(e[0] - q[0], e[1] - q[1], e[2] - q[2])))
    return near < 0.02 ? 50 : q[2] > nose - 0.06 ? 30 : 5
  })
  const { tri, kept, refused } = reduce({ tri: bodyFaces, count, shapes, weight, chains: chained(bodyFaces, body.part), chainWeight: 0.6, keep, target: FINE, slim: 0.02, turn: 0.1, long: LONG })
  if (tri.length > FINE + 20) throw new Error(`the net stays at ${tri.length} triangles: ${JSON.stringify(refused)}`)
  const zone = kept.map((f) => body.part[f]), faces = tri.slice(), lidded = new Set(line.flat())
  for (const ring of rings(tri)) {
    const lies = ring.every((v) => lidded.has(v)) ? EYES : ring.every((v) => region(body.anchors[v][0][0]) === Region.lip) ? LIPS : body.anchors[ring[0]][0][0] >= BODY ? SKIN : -1
    if (lies >= 0) for (const t of closed(p, ring)) faces.push(t), zone.push(lies)
  }
  return { faces, zone }
}

/** The head of the simple net as rows and columns around its middle, on places of the shared skin. */
function headNet(): { anchors: Anchor[]; faces: number[][]; ring: number[] } {
  const p = worn, marks = middle.whole.head.landmarks, Z = marks.t[2] - 0.004
  const open = headTriangles.filter((t) => t.every((v) => region(v) !== Region.ear && region(v) !== Region.mouth)).map((t) => ({ t, q: t.map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]) }))
  const hit = (y: number, az: number): Anchor | undefined => {
    const d = [Math.sin(az), 0, Math.cos(az)]
    let far = 0, best: Anchor | undefined
    for (const { t, q: [a, b, c] } of open) {
      if (y < Math.min(a[1], b[1], c[1]) || y > Math.max(a[1], b[1], c[1])) continue
      const e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]), h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]
      if (Math.abs(det) < 1e-14) continue
      const s = [-a[0], y - a[1], Z - a[2]], u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det, q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det
      if (u < 0 || v < 0 || u + v > 1) continue
      const long = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det
      if (long > far) (far = long), (best = [[t[0], 1 - u - v], [t[1], u], [t[2], v]])
    }
    return best
  }
  const columns = [0, 23, 72, 146, -146, -72, -23], n = columns.length, { gn, prn, b1, tr } = marks
  // the height of each row in front, over the ear and behind
  const rows = [[gn[1] - 0.014, gn[1] + 0.012, gn[1] + 0.024], [gn[1] + 0.007, gn[1] + 0.036, gn[1] + 0.052], [prn[1], prn[1] + 0.008, prn[1] + 0.02], [b1[1] + 0.001, b1[1] + 0.008, b1[1] + 0.02], [tr[1] + 0.024, tr[1] + 0.025, tr[1] + 0.025]]
  const anchors: Anchor[] = rows.flatMap(([f, m, b]) => columns.map((az) => {
    const a = Math.abs(az), y = a < 90 ? f + (m - f) * Math.sin(a * deg) ** 2 : m + (b - m) * Math.cos(a * deg) ** 2
    let found: Anchor | undefined
    for (let step = 0; !found && step < 12; step++) found = hit(y + step * 0.001, az * deg) ?? hit(y - step * 0.001, az * deg)
    if (!found) throw new Error(`no skin at ${az} degrees, ${y} m`)
    return found
  }))
  let crown = headTriangles[0][0]
  for (const t of headTriangles) for (const v of t) if (p[v * 3 + 1] > p[crown * 3 + 1]) crown = v
  anchors.push([[crown, 1]])
  const faces: number[][] = [], at = (r: number, c: number) => r * n + (c % n)
  for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c < n; c++) {
    const [a, b, d, e] = [at(r, c), at(r, c + 1), at(r + 1, c + 1), at(r + 1, c)]
    faces.push(...(c < n / 2 ? [[a, b, d], [a, d, e]] : [[a, b, e], [b, d, e]]))
  }
  for (let c = 0; c < n; c++) faces.push([at(rows.length - 1, c), at(rows.length - 1, c + 1), rows.length * n])
  return { anchors, faces, ring: columns.map((_, c) => c) }
}

/** The strip between two closed rings with the shortest sides; both run the same way round. */
function zip(p: Float32Array, lower: number[], upper: number[]): number[][] {
  const apart = (a: number, b: number) => Math.hypot(...[0, 1, 2].map((k) => p[a * 3 + k] - p[b * 3 + k])), n = lower.length, m = upper.length
  const start = upper.map((_, i) => i).reduce((a, b) => (apart(lower[0], upper[b]) < apart(lower[0], upper[a]) ? b : a)), up = (j: number) => upper[(j + start) % m], low = (i: number) => lower[i % n]
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity)), from = cost.map(() => new Uint8Array(m + 1))
  cost[0][0] = 0
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const c = cost[i][j], one = c + apart(low(i + 1), up(j)), two = c + apart(low(i), up(j + 1))
    if (i < n && one < cost[i + 1][j]) (cost[i + 1][j] = one), (from[i + 1][j] = 1)
    if (j < m && two < cost[i][j + 1]) (cost[i][j + 1] = two), (from[i][j + 1] = 2)
  }
  const out: number[][] = []
  for (let i = n, j = m; i || j; ) if (from[i][j] === 1) (i--, out.push([low(i), low(i + 1), up(j)])); else (j--, out.push([low(i), up(j + 1), up(j)]))
  return out
}

export interface Net {
  /** the sample that each point starts from */
  starts: Anchor[]
  faces: number[][]
  zone: number[]
  /** the triangles of neck and head, without the ears */
  head: number[][]
  /** the points of the hem of the shirt */
  hem: number[]
  /** the points where the sleeves end */
  sleeves: number[]
  /** the points of the trousers below it */
  legs: number[]
  /** the seen points of the near net, and where each lies on this one */
  samples: Anchor[]
  rows: Laid[]
  /** the triangles between the seen points of the near net */
  fine: number[][]
  near: Set<number>[]
  stiff: number
  /** the points on the body of middle size */
  middle: Float32Array
}

/** The way the near person faces at the points of the far one: large triangles alone would show creases where they meet. */
export function facing(net: Net, who: Near): Float32Array {
  // at the hem the trousers go up under the shirt: each cloth faces its own way, and the hem goes with the shirt
  const p = placed(who), [cloth, rest, shirt] = [(z: number) => z === TROUSERS, (z: number) => z !== TROUSERS, (z: number) => z === SHIRT].map((own) => vertexNormals(p, Uint32Array.from(net.fine.filter((_, f) => own(body.part[f])).flat())))
  const fine = Float32Array.from(p, (_, i) => { const v = (i / 3) | 0; return (cuffed.has(v) ? shirt : below.has(v) && !hem.has(v) ? cloth : rest)[i] })
  const out = lay(net.rows, net.near, fine, spots(fine, net.starts), 3, net.stiff * 0.3), before = out.slice(), around = new Map<number, Set<number>>()
  // a face of so few points shades in facets: each point of its skin takes half from those around it
  for (const t of net.head) for (const v of t) { if (!around.has(v)) around.set(v, new Set()); for (const w of t) if (w !== v) around.get(v)!.add(w) }
  for (const [v, near] of around) for (let k = 0; k < 3; k++) { let sum = 0; for (const w of near) sum += before[w * 3 + k]; out[v * 3 + k] = (before[v * 3 + k] + sum / near.size) / 2 }
  return out
}
/** The points of the far person on somebody. */
export function fit(net: Net, who: Near): Float32Array {
  const goal = placed(who), out = lay(net.rows, net.near, goal, spots(goal, net.starts), 3, net.stiff)
  // hem and sleeves end in rings: their points stay on them
  for (const v of [...net.hem, ...net.sleeves]) out.set(spot(goal, net.starts[v]), v * 3)
  const level = out[net.hem[0] * 3 + 1] - 0.004
  for (const v of net.legs) out[v * 3 + 1] = Math.min(out[v * 3 + 1], level)
  return out
}

export function makeNet(simple: boolean): Net {
  const goal = settled, starts: Anchor[] = [], id = new Map<number, number>(), take = (v: number) => { let i = id.get(v); if (i === undefined) id.set(v, (i = starts.push([[v, 1]]) - 1)); return i }
  let faces: number[][], zone: number[]
  if (simple) {
    const own = bodyFaces.slice(0, ofTrunk), part = body.part.slice(0, ofTrunk), weight = Float64Array.from({ length: body.anchors.length }, (_, v) => (isHand(v) ? HAND : 1))
    own.forEach((t, f) => { if (isShoe(part[f])) for (const v of t) weight[v] = 4 })
    const { tri, kept, refused } = reduce({ tri: own, count: weight.length, shapes, weight, chains: chained(own, part), chainWeight: 0.3, keep: new Set(), target: SIMPLE, slim: 0.004, turn: -0.2 })
    if (tri.length > SIMPLE + 10) throw new Error(`the simple body stays at ${tri.length} triangles: ${JSON.stringify(refused)}`)
    faces = tri.map((t) => t.map(take)); zone = kept.map((f) => part[f])
    const head = headNet(), first = starts.length
    starts.push(...head.anchors.map((a): Anchor => a.map(([v, w]) => [vertexAt.get(v)!, w])))
    const at = spots(goal, starts), low = rings(faces).find((r) => r.every((v) => at[v * 3 + 1] > joint('neck_01')[1] - 0.12 && Math.abs(at[v * 3]) < 0.1))!
    const up = [...zip(at, low, head.ring.map((v) => v + first)), ...head.faces.map((t) => t.map((v) => v + first))]
    faces.push(...up); zone.push(...up.map(() => SKIN))
  } else {
    const thin = fineNet()
    faces = thin.faces.map((t) => t.map(take)); zone = thin.zone
  }
  const isEar = (a: Anchor) => a.every(([s]) => region(body.anchors[s][0][0]) === Region.ear), at = spots(goal, starts)

  // where every seen point of the near net lies on this one, found while this one settles on it
  const samples = body.anchors, area = areas(goal, bodyFaces, samples.length), fineNormals = vertexNormals(goal, Uint32Array.from(bodyFaces.flat())), parts = samples.map(() => new Set<number>())
  const faceOf = (z: number) => (simple && z >= LIPS ? SKIN : z)
  bodyFaces.forEach((t, f) => t.forEach((v) => parts[v].add(faceOf(body.part[f]))))
  const near = neighbours(starts.length, faces), stiff = (area.reduce((s, a) => s + a, 0) / starts.length) * 0.1, earFace = faces.map((t) => t.some((v) => isEar(starts[v])))
  let now: Float32Array = at, rows: Laid[] = []
  for (let round = 0; round < 4; round++) {
    const normals = vertexNormals(now, Uint32Array.from(faces.flat())), find = finder(now, faces, simple ? 0.04 : 0.02)
    rows = []
    samples.forEach((a, s) => {
      const ear = region(a[0][0]) === Region.ear
      if (simple && ear) return
      const n = fineNormals.subarray(s * 3, s * 3 + 3), found = find([...goal.subarray(s * 3, s * 3 + 3)], simple ? 0.08 : 0.03, (f) => parts[s].has(zone[f]) && (!earFace[f] || ear) && faces[f].reduce((d, v) => d + normals[v * 3] * n[0] + normals[v * 3 + 1] * n[1] + normals[v * 3 + 2] * n[2], 0) > (simple ? 0.3 : 0.9))
      if (found) rows.push({ corners: faces[found.triangle], shares: found.shares, sample: s, area: area[s], triangle: found.triangle })
    })
    now = lay(rows, near, goal, at, 3, stiff)
  }
  const isHead = (t: number[]) => t.every((v) => starts[v].every(([s]) => samples[s][0][0] >= BODY))
  const ring = new Set(starts.flatMap((a, i) => (a.length === 1 && hem.has(a[0][0]) ? [i] : []))), legs = new Set(faces.filter((_, f) => zone[f] === TROUSERS).flat().filter((v) => !ring.has(v)))
  return { starts, faces, zone, head: faces.filter((t, f) => isHead(t) && !earFace[f]), hem: [...ring], sleeves: starts.flatMap((a, i) => (a.length === 1 && cuffed.has(a[0][0]) ? [i] : [])), legs: [...legs], samples, rows, fine: bodyFaces, near, stiff, middle: now }
}
