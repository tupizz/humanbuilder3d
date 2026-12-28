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

/** Points once around the head, and how many such rows there are below the crown. */
export const COLUMNS = 14, ROWS = 8
/** Triangles of the body with its shoes; the head has about 220 more and the hair the rest. */
const BUDGET = 1050
const deg = Math.PI / 180
const { worn, rest, bare } = middle, joint = (name: string) => rest[bone(name)]
export const spot = (p: ArrayLike<number>, a: Anchor) => [0, 1, 2].map((k) => a.reduce((s, [v, w]) => s + w * p[v * 3 + k], 0))
export const spots = (p: ArrayLike<number>, anchors: Anchor[]) => Float32Array.from(anchors.flatMap((a) => spot(p, a)))
const triples = (corners: number[]) => Array.from({ length: corners.length / 3 }, (_, t) => corners.slice(t * 3, t * 3 + 3))
const SKIN = zoneOf('skin'), SHIRT = zoneOf('shirt'), TROUSERS = zoneOf('trousers'), FOREARM = zoneOf('forearm'), SHIN = zoneOf('shin')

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
  const within = (part: number, field: (q: number[], x: number) => number, below: number) => {
    const inside = new Set(p.corners.filter((_, i) => p.part[(i / 3) | 0] === part)), old = p.part.slice()
    const only: Pattern = { anchors: p.anchors, corners: p.corners.filter((_, i) => old[(i / 3) | 0] === part), part: old.filter((q) => q === part) }, own = cut(only, (a) => { const q = spot(bare, a); return field(q, q[0]) }, below)
    const key = (a: Anchor) => a.map(([v, w]) => `${v}:${w.toFixed(5)}`).sort().join(), known = new Map([...inside].map((v) => [key(p.anchors[v]), v])), anchors = p.anchors.slice()
    const to = own.anchors.map((a) => { const k = key(a), v = known.get(k); return v ?? anchors.push(a) - 1 })
    p = { anchors, corners: [...p.corners.filter((_, i) => old[(i / 3) | 0] !== part), ...own.corners.map((v) => to[v])], part: [...old.filter((q) => q !== part), ...own.part] }
  }
  const E = joint('lowerarm_l'), W = joint('hand_l'), long = Math.hypot(...W.map((v, k) => v - E[k])), d = W.map((v, k) => (v - E[k]) / long)
  within(FOREARM, ([x, y, z]) => long - 0.012 - ((Math.abs(x) - E[0]) * d[0] + (y - E[1]) * d[1] + (z - E[2]) * d[2]), SKIN)
  within(TROUSERS, ([, y]) => y - joint('calf_l')[1] - 0.05, SHIN)
  // the shoes
  mark.forEach((m, t) => {
    if (m !== MARK.shoe && m !== MARK.sole) return
    p.corners.push(...Array.from(indices.subarray(t * 3, t * 3 + 3), (v) => p.anchors.push([[v, 1]]) - 1))
    p.part.push(zoneOf(m === MARK.shoe ? 'shoe' : 'sole'))
  })
  return welded(p)
}

/** One point for each place, and no point that nobody uses. */
function welded(p: Pattern): Pattern {
  const known = new Map<string, number>(), anchors: Anchor[] = []
  const corners = p.corners.map((v) => {
    const key = p.anchors[v].map(([u, w]) => `${u}:${w.toFixed(5)}`).sort().join()
    let i = known.get(key)
    if (i === undefined) known.set(key, (i = anchors.push(p.anchors[v]) - 1))
    return i
  })
  return { anchors, corners, part: p.part }
}

/** The body bent at every joint, so that points stay where the outline of a bent limb needs them. */
function bent(): Float32Array {
  const limb = (s: number) => ({ arm: { elbow: 1.7, abd: 0.5, flex: 0.6 * s }, leg: { flex: 0.9, knee: 1.5, abd: 0.15 } })
  const turns = localRotations(middle.whole.measures, { l: limb(1), r: limb(-1), spine: { flex: 0.3 } })
  return skin(worn, skinIndex, skinWeight, skinMatrices(rest, forward(rest, { rotations: turns, translation: [0, 0, 0] })))
}

const body = parted(), bodyFaces = triples(body.corners)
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
const hem = onBorder(SHIRT, TROUSERS), cuffs = onBorder(SHIN, undefined)

/** Where the points of the cut body lie on a person: the shirt ends level, and the trousers reach over the shoe. */
export function placed(who: Near): Float32Array {
  const p = spots(who.worn, body.anchors), { shirt } = who.outfit
  let low = Infinity
  for (let i = 1; i < shirt.outer * 3; i += 3) low = Math.min(low, shirt.positions[i])
  const line = Math.min(...[...hem].map((v) => spot(who.bare, body.anchors[v])[1]))
  for (const v of below) p[v * 3 + 1] = Math.min(p[v * 3 + 1], low - 0.3 * Math.max(0, line - spot(who.bare, body.anchors[v])[1]))
  for (const v of hem) p[v * 3 + 1] = low
  for (const v of cuffs) p[v * 3 + 1] -= 0.035
  return p
}
const below = new Set(body.corners.filter((_, i) => body.part[(i / 3) | 0] === TROUSERS))
function thinned() {
  const count = body.anchors.length, shapes = [placed(middle), spots(bent(), body.anchors)], chains: [number, number][] = [], sides = new Map<string, number>()
  bodyFaces.forEach((t, f) => t.forEach((a, k) => {
    const b = t[(k + 1) % 3], other = sides.get(`${b},${a}`)
    if (other === undefined) sides.set(`${a},${b}`, body.part[f])
    else if (other !== body.part[f]) chains.push([a, b])
  }))
  const [W] = [joint('hand_l')], weight = Float64Array.from({ length: count }, (_, v) => { const [x, y] = shapes[0].subarray(v * 3); return Math.abs(x) > Math.abs(W[0]) - 0.02 && y < W[1] + 0.02 ? 0.35 : 1 })
  const { tri, kept, refused } = reduce({ tri: bodyFaces, count, shapes, weight, chains, chainWeight: 0.6, keep: new Set(), target: BUDGET, slim: 0.02, turn: 0.1 })
  if (tri.length > BUDGET + 20) throw new Error(`the body stays at ${tri.length} triangles: ${JSON.stringify(refused)}`)
  return { tri, zones: kept.map((f) => body.part[f]) }
}

/** The head as rows and columns around its middle, on places of the shared skin. */
function headNet(): { anchors: Anchor[]; faces: number[][]; ring: number[]; eyes: number[] } {
  const p = worn, marks = middle.whole.head.landmarks, own = new Map([...ofHead].map(([o, v]) => [v, o])), Z = marks.t[2] - 0.004
  const open = headTriangles.filter((t) => t.every((v) => { const o = own.get(v); return o === undefined || (base.zone[o] !== Region.ear && base.zone[o] !== Region.mouth) })).map((t) => ({ t, q: t.map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]) }))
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
  const half = [0, 11, 23, 43, 72, 106, 146], columns = [...half, 180, ...half.slice(1).reverse().map((a) => -a)]
  const { gn, sto, prn, b1, tr } = marks, eye = middle.whole.head.eyes[0]
  // the height of each row in front, over the ear and behind
  const rows = [[gn[1] - 0.014, gn[1] + 0.012, gn[1] + 0.024], [gn[1] + 0.007, gn[1] + 0.036, gn[1] + 0.052], [sto[1], sto[1] + 0.013, sto[1] + 0.03], [prn[1], prn[1] + 0.008, prn[1] + 0.02], [eye[1] - 0.001, eye[1] + 0.004, eye[1] + 0.012], [b1[1] + 0.001, b1[1] + 0.008, b1[1] + 0.02], [tr[1] - 0.008, tr[1] - 0.006, tr[1] - 0.004], [tr[1] + 0.024, tr[1] + 0.025, tr[1] + 0.025]]
  const lines: number[][] = []
  let from = 0
  for (const n of base.tables.lines.shape) lines.push(Array.from(base.tables.lines.data.subarray(from, (from += n)) as ArrayLike<number>))
  const place = new Map(Array.from(base.surfaces.skin.vertices, (v, i) => [v, i])), lid = (l: number, i: number) => ofHead.get(place.get(lines[l][i])!)!
  const anchors: Anchor[] = [], eyes: number[] = []
  rows.forEach(([f, m, b], r) => columns.forEach((az) => {
    const a = Math.abs(az), y = a < 90 ? f + (m - f) * Math.sin(a * deg) ** 2 : m + (b - m) * Math.cos(a * deg) ** 2
    // no skin lies in the slit of the eye: the middle of the edges of the lids
    if (r === 4 && a === 23) { eyes.push(anchors.length); anchors.push([[lid(az > 0 ? 0 : 2, 11), 0.5], [lid(az > 0 ? 1 : 3, 9), 0.5]]); return }
    let found: Anchor | undefined
    for (let step = 0; !found && step < 12; step++) found = hit(y + step * 0.001, az * deg) ?? hit(y - step * 0.001, az * deg)
    if (!found) throw new Error(`no skin at ${az} degrees, ${y} m`)
    anchors.push(found)
  }))
  let crown = headTriangles[0][0]
  for (const t of headTriangles) for (const v of t) if (p[v * 3 + 1] > p[crown * 3 + 1]) crown = v
  anchors.push([[crown, 1]])
  const n = columns.length, q = spots(p, anchors), apart = (a: number, b: number) => Math.hypot(...[0, 1, 2].map((k) => q[a * 3 + k] - q[b * 3 + k])), faces: number[][] = []
  for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c < n; c++) {
    const a = r * n + c, b = r * n + ((c + 1) % n), d = b + n, e = a + n, one = Math.abs(apart(a, d) - apart(b, e)) < 1e-3 ? c < n / 2 : apart(a, d) < apart(b, e)
    faces.push(...(one ? [[a, b, d], [a, d, e]] : [[a, b, e], [b, d, e]]))
  }
  for (let c = 0; c < n; c++) faces.push([(rows.length - 1) * n + c, (rows.length - 1) * n + ((c + 1) % n), anchors.length - 1])
  return { anchors, faces, ring: columns.map((_, c) => c), eyes }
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
  eyes: number[]
  /** the triangles of neck and head */
  head: number[][]
  /** the first point of the head, which goes round in COLUMNS and up in rows to the crown */
  grid: number
  /** the seen points of the near net, and where each lies on this one */
  samples: Anchor[]
  rows: Laid[]
  /** the triangles between the seen points of the near net */
  fine: number[][]
  near: Set<number>[]
  stiff: number
  /** the points on the body of middle size */
  middle: Float32Array
  /** and with that body bent */
  bent: Float32Array
}

const goals = (who: Near, samples: Anchor[]) => {
  const p = spots(who.worn, samples)
  p.set(placed(who))
  return p
}
/** The way the near person faces at the points of the far one: large triangles alone would show creases where they meet. */
export function facing(net: Net, who: Near): Float32Array {
  const fine = vertexNormals(spots(who.worn, net.samples), Uint32Array.from(net.fine.flat()))
  return lay(net.rows, net.near, fine, spots(fine, net.starts), 3, net.stiff * 0.3)
}
/** The points of the far person on somebody. */
export function fit(net: Net, who: Near): Float32Array {
  const goal = goals(who, net.samples)
  return lay(net.rows, net.near, goal, spots(goal, net.starts), 3, net.stiff)
}

export function makeNet(): Net {
  const thin = thinned(), used = [...new Set(thin.tri.flat())], to = new Map(used.map((v, i) => [v, i])), head = headNet(), first = used.length
  const samples = [...body.anchors, ...[...new Set(headTriangles.flat())].map((v): Anchor => [[v, 1]])]
  const ids = new Map(samples.slice(body.anchors.length).map((a, i) => [a[0][0], body.anchors.length + i])), goal = goals(middle, samples)
  const starts = [...used.map((v): Anchor => [[v, 1]]), ...head.anchors.map((a): Anchor => a.map(([v, w]) => [ids.get(v)!, w]))]
  const faces = thin.tri.map((t) => t.map((v) => to.get(v)!)), zone = thin.zones
  // the open ring of the neck, in the order its triangles run
  const next = new Map<number, number>(), there = new Set(faces.flatMap((t) => t.map((a, k) => `${a},${t[(k + 1) % 3]}`))), at = spots(goal, starts)
  for (const t of faces) t.forEach((a, k) => { const b = t[(k + 1) % 3]; if (!there.has(`${b},${a}`) && at[a * 3 + 1] > joint('neck_01')[1] - 0.12 && Math.abs(at[a * 3]) < 0.1) next.set(b, a) })
  const low = [next.keys().next().value!]
  for (let v = next.get(low[0])!; v !== low[0]; v = next.get(v)!) low.push(v)
  const strip = zip(at, low, head.ring.map((v) => v + first))
  const headFaces = head.faces.map((t) => t.map((v) => v + first))
  faces.push(...strip, ...headFaces)
  zone.push(...strip.map(() => SKIN), ...headFaces.map(() => SKIN))

  // where every seen point of the near net lies on this one, found while this one settles on it
  const fine = [...bodyFaces, ...headTriangles.map((t) => t.map((v) => ids.get(v)!))], area = areas(goal, fine, samples.length), fineNormals = vertexNormals(goal, Uint32Array.from(fine.flat()))
  const own = new Map([...ofHead].map(([o, v]) => [v, o])), hidden = (v: number) => { const o = own.get(samples[v][0][0]); return o !== undefined && [Region.ear, Region.mouth, Region.nostril].includes(base.zone[o] as never) }
  const group = new Int8Array(samples.length); bodyFaces.forEach((t, f) => t.forEach((v) => (group[v] = body.part[f] === zoneOf('shoe') || body.part[f] === zoneOf('sole') ? 1 : 0)))
  const near = neighbours(starts.length, faces), stiff = (area.reduce((s, a) => s + a, 0) / starts.length) * 0.1, shoe = zone.map((z) => z === zoneOf('shoe') || z === zoneOf('sole'))
  let now: Float32Array = at, rows: Laid[] = []
  for (let round = 0; round < 4; round++) {
    const normals = vertexNormals(now, Uint32Array.from(faces.flat())), find = finder(now, faces)
    rows = []
    for (let s = 0; s < samples.length; s++) {
      if (hidden(s)) continue
      const n = fineNormals.subarray(s * 3, s * 3 + 3), found = find([...goal.subarray(s * 3, s * 3 + 3)], 0.03, (f) => shoe[f] === !!group[s] && faces[f].reduce((d, v) => d + normals[v * 3] * n[0] + normals[v * 3 + 1] * n[1] + normals[v * 3 + 2] * n[2], 0) > 0.9)
      if (found) rows.push({ corners: faces[found.triangle], shares: found.shares, sample: s, area: area[s] })
    }
    now = lay(rows, near, goal, at, 3, stiff)
  }
  const curved = spots(bent(), samples)
  return { bent: lay(rows, near, curved, spots(curved, starts), 3, stiff), starts, faces, zone, grid: first, eyes: head.eyes.map((v) => v + first), head: [...strip, ...headFaces], samples, rows, fine, near, stiff, middle: now }
}
