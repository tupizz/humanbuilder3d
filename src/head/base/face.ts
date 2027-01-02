// A head drawn from a statistical model of real people (GNM Head by Google, Apache 2.0), in the shape the skin and the
// hair of this project expect.
import { createRng } from '../../person/rng.ts'
import { vertexNormals } from '../../person/part.ts'
import type { Person } from '../../person/person.ts'
import { Region } from '../cage.ts'
import type { Head } from '../head.ts'
import { clamp, cross, distance, dot, lerp, mix, nearest, normalize, smoothstep, sub, type V3 } from '../math.ts'
import { wetEye, type Part } from '../parts.ts'
import type { Table, Tables } from './file.ts'
import { findEars, shapeOwn, type Ear } from './own.ts'
import { expressionOf } from '../moods.ts'
import { keepCreases, type Face } from './creases.ts'
import { addTraits, restOf, traitOf, withinReach } from './traits.ts'

const surfaces = { skin: [0, 1, 2, 3, 4, 5, 6], cornea: [7], upper: [9], lower: [10], gums: [11], tongue: [12] } as const
type Surface = { vertices: Uint32Array; indices: Uint32Array }

/** Where the lips of the average head touch: pairs of an upper and a lower vertex with the step between them, and how each vertex around goes with them. */
type Seal = { pairs: { upper: number; lower: number; step: V3; home: [V3, V3] }[]; around: { vertex: number; side: number; inside: boolean; home: V3; near: [pair: number, share: number][] }[]; /** skin of the lower lip */ below: number[]; /** the red and the lining at the corners of the mouth: the skin each lies behind, how much it listens to each of it, how far it stands out of that on the average head, and how near the corner it is */ corners: { vertex: number; on: [vertex: number, share: number][]; home: number; much: number }[]; /** the triangles around that skin, 3 of its points each */ faces: Uint32Array }
export type Base = { seal: Seal; tables: Tables; surfaces: Record<keyof typeof surfaces, Surface>; zone: Uint8Array; expressions: string[]; ears: number[]; earSides: Ear[] }

export function prepareBase(tables: Tables): Base {
  // a file that was kept from before the head had controls
  if (!tables.traitStart) throw new Error('head-2.bin holds the head of another version of humanbuilder3d.')
  const zone = tables.zone.data, corners = tables.triangles.data
  const cut = (zones: readonly number[]): Surface => {
    const index = new Int32Array(zone.length).fill(-1), vertices: number[] = [], indices: number[] = []
    for (let t = 0; t < corners.length; t += 3) {
      const face = corners.subarray(t, t + 3)
      if (!zones.includes(Math.max(zone[face[0]], zone[face[1]], zone[face[2]]))) continue
      for (const v of face) indices.push(index[v] < 0 ? (index[v] = vertices.push(v) - 1) : index[v])
    }
    return { vertices: Uint32Array.from(vertices), indices: Uint32Array.from(indices) }
  }
  const cuts = Object.fromEntries(Object.entries(surfaces).map(([name, zones]) => [name, cut(zones)])) as Base['surfaces']
  const skinZone = Uint8Array.from(cuts.skin.vertices, (v) => zone[v])
  return {
    seal: sealOf(tables, cuts.skin, skinZone), tables, surfaces: cuts, zone: skinZone,
    expressions: new TextDecoder().decode(tables.names.data as Uint8Array).split(' '),
    ears: [...zone.keys()].filter((v) => zone[v] === Region.ear),
    earSides: findEars(tables.template.data, cuts.skin.vertices, cuts.skin.indices, (v) => zone[v] === Region.ear),
  }
}

function sealOf({ template: { data, scale }, marks }: Tables, { vertices, indices }: Surface, zone: Uint8Array): Seal {
  // read once: the searches below ask for the same few points hundreds of thousands of times
  const points = Array.from(vertices, (v) => [0, 1, 2].map((k) => data[v * 3 + k] * scale![0]) as V3), at = (i: number) => points[i]
  const normals = vertexNormals(Float32Array.from(points.flat()), indices)
  const lips = [...vertices.keys()].filter((i) => zone[i] === Region.lip), lower = lips.filter((i) => normals[i * 3 + 1] > 0.3)
  const pairs = lips.filter((i) => normals[i * 3 + 1] < -0.3).flatMap((upper) => {
    let best = -1, least = Infinity
    for (const i of lower) { const far = distance(at(upper), at(i)); if (far <= least) (best = i), (least = far) }
    return least < 0.0007 ? [{ upper, lower: best, step: sub(at(upper), at(best)), home: [at(upper), at(best)] as [V3, V3] }] : []
  })
  // One for the upper lip, minus one for the lower, fading over the skin around both and into the mouth.
  const near = Array.from(vertices, () => new Set<number>())
  for (let t = 0; t < indices.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) near[indices[t + a]].add(indices[t + b]), near[indices[t + b]].add(indices[t + a])
  // Every part of the red belongs to the lip whose edge is fewer steps away.
  const lip = new Map(pairs.flatMap(({ upper, lower }) => [[lower, true], [upper, false]] as [number, boolean][])), line = [...lip.keys()]
  for (const i of line) for (const j of near[i]) if (zone[j] === Region.lip && !lip.has(j)) lip.set(j, lip.get(i)!), line.push(j)
  let side = new Float32Array(vertices.length), next = new Float32Array(vertices.length)
  const beside = near.map((all) => Uint32Array.from(all))
  for (let pass = 0; pass <= 24; pass++) {
    if (pass) {
      for (let i = 0; i < next.length; i++) {
        let sum = 0
        for (const j of beside[i]) sum += side[j]
        next[i] = (sum / beside[i].length) * 0.97
      }
      ;[side, next] = [next, side]
    }
    for (const { upper, lower } of pairs) (side[upper] = 1), (side[lower] = -1)
  }
  const across = pairs.map(({ upper }) => at(upper)[0])
  const around = [...vertices.keys()].filter((i) => Math.abs(side[i]) > 0.01).map((i) => {
    const x = at(i)[0], shares = across.map((from) => Math.exp(-(((x - from) / 0.0015) ** 2)) + 1e-9 / (1e-6 + Math.abs(x - from))), best: [number, number][] = []
    // the five largest, the first of them where two are alike
    shares.forEach((w, p) => {
      if (best.length === 5 && best[4][1] >= w) return
      let to = Math.min(best.length, 4)
      for (; to && best[to - 1][1] < w; to--) best[to] = best[to - 1]
      best[to] = [p, w]
    })
    const sum = best.reduce((s, b) => s + b[1], 0)
    return { vertex: vertices[i], side: side[i], inside: zone[i] === Region.mouth, home: at(i), near: best.map(([p, w]): [number, number] => [p, w / sum]) }
  })
  const corner = [54, 48].map((m) => [0, 1, 2].map((k) => data[marks.data[m * 3] * 3 + k] * scale![0]) as V3), sideOf = (i: number) => (at(i)[0] > 0 ? 0 : 1), far = (i: number) => distance(at(i), corner[sideOf(i)])
  const border = [...vertices.keys()].filter((i) => zone[i] === Region.skin && far(i) < CORNER + 0.006)
  const corners = [...vertices.keys()].filter((i) => (zone[i] === Region.lip || zone[i] === Region.mouth) && far(i) < CORNER).map((i) => {
    const near = border.filter((j) => sideOf(j) === sideOf(i)).map((j): [number, number] => [j, distance(at(i), at(j))]).sort((a, b) => a[1] - b[1]).slice(0, 4).map(([j, d]): [number, number] => [j, 1 / (d + 1e-4) ** 2]), sum = near.reduce((sum, [, w]) => sum + w, 0), on = near.map(([j, w]): [number, number] => [j, w / sum])
    return { vertex: i, on, home: on.reduce((sum, [j, w]) => sum + w * dot(sub(at(i), at(j)), [normals[j * 3], normals[j * 3 + 1], normals[j * 3 + 2]]), 0), much: smoothstep(CORNER, 0.6 * CORNER, far(i)) }
  })
  const held = new Set(corners.flatMap(({ on }) => on.map(([i]) => i))), faces: number[] = []
  for (let t = 0; t < indices.length; t += 3) if (held.has(indices[t]) || held.has(indices[t + 1]) || held.has(indices[t + 2])) faces.push(indices[t], indices[t + 1], indices[t + 2])
  return { corners, faces: Uint32Array.from(faces), pairs: pairs.map((p) => ({ ...p, upper: vertices[p.upper], lower: vertices[p.lower] })), around, below: line.filter((i) => lip.get(i)) }
}

/** How far from the corner of the mouth the red may turn over, and how far it may stand out more than on the average head; metres. */
const CORNER = 0.019, PROUD = 0.0004

/** The red of an old thin lip can turn inside out at the corner, so that its wet edge and the dark lining lie before the skin. It goes back behind the skin there. */
function tuck(all: Float32Array, { surfaces: { skin: { vertices } }, seal: { corners, faces } }: Base) {
  const normals = new Map<number, V3>(corners.flatMap(({ on }) => on.map(([i]): [number, V3] => [i, [0, 0, 0]]))), at = (i: number): V3 => [0, 1, 2].map((k) => all[vertices[i] * 3 + k]) as V3
  for (let t = 0; t < faces.length; t += 3) {
    const [a, b, c] = [at(faces[t]), at(faces[t + 1]), at(faces[t + 2])], n = cross(sub(b, a), sub(c, a))
    for (const sum of [normals.get(faces[t]), normals.get(faces[t + 1]), normals.get(faces[t + 2])]) if (sum) for (let k = 0; k < 3; k++) sum[k] += n[k]
  }
  for (const [i, n] of normals) normals.set(i, normalize(n))
  const moves = corners.map(({ vertex, on, home, much }) => {
    const p = at(vertex), way: V3 = [0, 0, 0]
    let out = -home
    for (const [i, share] of on) {
      const n = normals.get(i)!
      out += share * dot(sub(p, at(i)), n)
      for (let k = 0; k < 3; k++) way[k] += share * n[k]
    }
    return { vertex, by: -much * PROUD * Math.log1p(Math.exp(Math.min(40, out / PROUD - 1))), way: normalize(way) }
  })
  for (const { vertex, by, way } of moves) if (by < -5e-5) for (let k = 0; k < 3; k++) all[vertices[vertex] * 3 + k] += by * way[k]
}

/** How far the lining stands back from the lips, so that none of it shows between them. */
const BEHIND = 0.0008

/** Heads drawn far from the average can rest with torn lips. Along the whole line the lips meet as those of the average head do. */
function seal(all: Float32Array, { pairs, around }: Seal) {
  const apart = pairs.map(({ upper, lower, step }) => step.map((s, k) => all[upper * 3 + k] - all[lower * 3 + k] - s))
  for (const { vertex, side, near } of around) for (let k = 0; k < 3; k++) all[vertex * 3 + k] -= (side / 2) * near.reduce((sum, [p, share]) => sum + share * apart[p][k], 0)
  // The lining goes with the lip in front of it, or it stands out through a thin one.
  for (const { vertex, side, inside, home, near } of around) {
    if (!inside) continue
    const lip = side > 0 ? 0 : 1, much = smoothstep(0.01, 0.1, Math.abs(side))
    for (let k = 0; k < 3; k++) {
      const carried = home[k] + near.reduce((sum, [p, share]) => sum + share * (all[(lip ? pairs[p].lower : pairs[p].upper) * 3 + k] - pairs[p].home[lip][k]), 0)
      all[vertex * 3 + k] += much * (carried - (k === 2 ? BEHIND : 0) - all[vertex * 3 + k])
    }
  }
}

/** How deep teeth and gums lie under the skin at the least, and the lining of the mouth, metres. */
const UNDER = 0.0012, LINED = 0.001

/** Finds which of these points is nearest to a place, the first of them where two are as near; -1 when there are none. */
function finder(positions: Float32Array, points: number[]): (x: number, y: number, z: number) => number {
  // from one side of the face to the other: the search goes out from the place both ways, and ends where the way across alone is longer than to the best so far
  const order = Uint32Array.from(points).sort((a, b) => positions[a * 3] - positions[b * 3]), at = Float64Array.from({ length: order.length * 3 }, (_, n) => positions[order[Math.trunc(n / 3)] * 3 + (n % 3)]), count = order.length
  // Who asks goes along a surface, so the last answer is near the next one, and little is left to look through.
  let last = -1
  return (x, y, z) => {
    let low = 0, high = count, best = last < 0 ? Infinity : (at[last * 3] - x) ** 2 + (at[last * 3 + 1] - y) ** 2 + (at[last * 3 + 2] - z) ** 2, found = last < 0 ? -1 : order[last]
    while (low < high) { const mid = (low + high) >> 1; if (at[mid * 3] < x) low = mid + 1; else high = mid }
    for (const way of [-1, 1]) for (let i = way < 0 ? low - 1 : low; i >= 0 && i < count; i += way) {
      const across = (at[i * 3] - x) ** 2
      if (across > best) break
      const d = across + (at[i * 3 + 1] - y) ** 2 + (at[i * 3 + 2] - z) ** 2
      if (d < best || (d === best && order[i] < found)) (best = d), (found = order[i]), (last = i)
    }
    return found
  }
}

/** A small face drawn far from the average has cheeks that sink in further than its jaws are wide. The jaws are made narrower until the skin covers them. */
function settle(all: Float32Array, { surfaces, zone }: Base, mouth: V3) {
  const { vertices, indices } = surfaces.skin, positions = new Float32Array(vertices.length * 3)
  vertices.forEach((v, i) => { for (let k = 0; k < 3; k++) positions[i * 3 + k] = all[v * 3 + k] })
  const near = (y: number, z: number) => Math.abs(y - mouth[1]) < 0.035 && z > mouth[2] - 0.05
  const normals = vertexNormals(positions, indices), cheek = [...vertices.keys()].filter((i) => (zone[i] === Region.skin || zone[i] === Region.lip) && near(positions[i * 3 + 1], positions[i * 3 + 2]))
  const nearestTo = finder(positions, cheek)
  /** how far a vertex stands out of the skin nearest to it, and which way that skin faces */
  const out = (v: number) => {
    const [x, y, z] = all.subarray(v * 3, v * 3 + 3)
    if (!near(y, z)) return
    const at = nearestTo(x, y, z)
    if (at < 0 || zone[at] === Region.lip) return
    const normal = normals.subarray(at * 3, at * 3 + 3) as unknown as V3
    return { far: (x - positions[at * 3]) * normal[0] + (y - positions[at * 3 + 1]) * normal[1] + (z - positions[at * 3 + 2]) * normal[2], normal }
  }
  const jaws = [surfaces.upper, surfaces.lower, surfaces.gums, surfaces.tongue]
  for (let pass = 0; pass < 8; pass++) {
    let narrow = 1
    for (const jaw of jaws.slice(0, 3)) for (const v of jaw.vertices) {
      const x = all[v * 3], found = Math.abs(x) > 0.008 && out(v)
      if (found && found.far > -UNDER) narrow = Math.min(narrow, 1 - (found.far + UNDER) / Math.max(0.3 * Math.abs(x), found.normal[0] * x))
    }
    if (narrow === 1) break
    for (const v of new Set(jaws.flatMap((jaw) => [...jaw.vertices]))) all[v * 3] *= Math.max(0.9, narrow)
  }
  // Pushed in, a point can come to lie by another fold of the skin: once more for those.
  for (let pass = 0; pass < 2; pass++) vertices.forEach((v, i) => {
    const found = zone[i] === Region.mouth && out(v)
    if (found && found.far > -LINED) for (let k = 0; k < 3; k++) all[v * 3 + k] -= (found.far + LINED) * found.normal[k]
  })
}

const MODES = 170
/** Rows of the `steer` table; the first six come in pairs, women then men. */
const YOUNG = 0, BMI = 2, YEAR = 4, SPREAD = 6

/** How many modes hold the large forms, and how much of the small ones a young face shows. */
const LARGE = 12, CALM = 0.4

/** By how much of the difference from a man the years move the face of a woman away from his. */
const KEPT = 1.1

/** What the years do to a man's face makes a woman's look like his. Of that and of what her own draw adds, she keeps less; set by eye. */
const HERS = { draw: 0.5, years: 0.55, sag: 0.4, chin: 0.09, brow: 2 }
const herYears = ({ sex }: Person, old: number) => (1 - sex) * smoothstep(0, 0.6, old)

/** What the face is told about the body and the years. */
function lifeOf(person: Person) {
  // The fat share that goes with the usual body mass index of each sex, and 1.2 points of fat for one more kg/m2 (docs/SOURCES.md).
  const usual = 0.3 - 0.09 * person.sex + 0.06 * clamp((person.age - 30) / 40, 0, 1)
  return { bmi: clamp((person.fat - usual) / 0.012, -9, 16), years: clamp(person.age - 30, -8, 55), old: Math.min(1.15, clamp((person.age - 32) / 48, 0, 2) ** 1.25) }
}

/** How far this person lies from the average along each direction the model learned. */
export function identityOf({ tables }: Base, person: Person): Float32Array {
  const random = createRng(person.seed, 'face.identity'), o = person.origins, total = o.europe + o.africa + o.americas + o.eastAsia + o.westAsia || 1
  const latent = Array.from({ length: 64 }, () => random.normal())
  // The model knows four groups; the peoples of the Americas are nearest to the one from East Asia.
  const drawAs = (sex: number) => {
    let x = Float32Array.from([...latent, 1 - sex, sex, o.westAsia / total, (o.eastAsia + o.americas) / total, o.europe / total, o.africa / total])
    for (let n = 0; n < 5; n++) {
      const { data, scale } = tables[`kernel${n}`], next = Float32Array.from(tables[`bias${n}`].data), width = next.length
      for (let i = 0; i < x.length; i++) if (x[i]) for (let j = 0; j < width; j++) next[j] += x[i] * scale![0] * data[i * width + j]
      x = n < 4 ? next.map((v) => Math.max(0, v)) : next
    }
    return x
  }
  const own = createRng(person.seed, 'face.own'), steer = tables.steer.data, { bmi, years, old } = lifeOf(person), x = drawAs(person.sex)
  // Heavy skin and thin lips make a woman's old face look like a man's, so what sets her apart from a brother grows with the years.
  const apart = KEPT * old * (1 - person.sex)
  if (apart) drawAs(1).forEach((v, k) => (x[k] += apart * (x[k] - v)))
  const by = (row: number, k: number) => steer[row * MODES + k] * (1 - person.sex) + steer[(row + 1) * MODES + k] * person.sex
  const hers = herYears(person, old), least = (share: number) => lerp(1, share, hers)
  const drawn = x.map((v, k) => {
    if (k >= MODES) return v
    const missing = Math.sqrt(Math.max(0, OPEN ** 2 - steer[SPREAD * MODES + k] ** 2))
    return clamp(v + least(HERS.draw) * missing * clamp(own.normal(), -2.2, 2.2), -2.8, 2.8) + by(YOUNG, k) + bmi * by(BMI, k) + least(HERS.years) * years * by(YEAR, k)
  })
  // Years write themselves into the small forms of a face. The first modes are its large ones, by which people are told apart, and stay;
  // of the others the young show less.
  const young = smoothstep(42, 26, person.age)
  for (let k = LARGE; k < MODES; k++) drawn[k] += young * (CALM - 1) * (drawn[k] - by(YOUNG, k))
  // Bags, folds and heavy cheeks come with the draw at any age. `looks` reads the years strangers see in a face (docs/face-base.md);
  // where they see more than there are, the young go back along that direction by as much as it takes.
  const w = Array.from(tables.looks.data), way = w.slice(0, MODES), read = way.reduce((sum, v, k) => sum + v * drawn[k], w[MODES + person.sex]) - Math.log(person.age)
  if (young && read > 0) {
    const long = way.reduce((sum, v) => sum + v * v, 0)
    way.forEach((v, k) => (drawn[k] -= (young * read * v) / long))
  }
  return drawn
}
// The net draws everybody at about half the spread of real heads along the large directions. The rest is added until
// lengths and widths spread as in the tables of tools/gnm/steer.ts.
const OPEN = 0.85

/** The joint this head turns on, in the coordinates of the model. */
export function headJoint(base: Base, person: Person): V3 {
  const { joint, kept } = base.tables, identity = identityOf(base, person), at: V3 = [joint.data[0], joint.data[1], joint.data[2]]
  kept.data.forEach((mode, row) => { for (let k = 0; k < 3; k++) at[k] += identity[mode] * joint.data[(row + 1) * 3 + k] })
  return at
}

const moving = new WeakMap<Table, Uint16Array[]>()
/** The points that a row moves: a muscle leaves most of the head where it is. */
function movedBy(table: Table, row: number, size: number): Uint16Array {
  let rows = moving.get(table)
  if (!rows) moving.set(table, (rows = []))
  if (!rows[row]) {
    const points: number[] = [], { data } = table
    for (let i = 0, at = row * size; i < size; i += 3) if (data[at + i] || data[at + i + 1] || data[at + i + 2]) points.push(i / 3)
    rows[row] = Uint16Array.from(points)
  }
  return rows[row]
}

function add(out: Float32Array, table: Table, row: number, weight: number) {
  const { data, scale } = table, w = weight * scale![row], at = row * out.length
  if (w) for (const v of movedBy(table, row, out.length)) for (let i = v * 3, end = i + 3; i < end; i++) out[i] += w * data[at + i]
}

/** Every row by its weight, eight at a time: a head has over a hundred, and one by one they take most of the time it is made in. */
function addAll(out: Float32Array, table: Table, weights: number[]) {
  const { data, scale } = table, n = out.length, whole = weights.length - (weights.length % 8)
  for (let row = 0; row < whole; row += 8) {
    const [a, b, c, d, e, f, g, h] = weights.slice(row, row + 8).map((w, k) => w * scale![row + k])
    for (let o = 0, i = row * n; o < n; o++, i++) out[o] += a * data[i] + b * data[i + n] + c * data[i + 2 * n] + d * data[i + 3 * n] + e * data[i + 4 * n] + f * data[i + 5 * n] + g * data[i + 6 * n] + h * data[i + 7 * n]
  }
  for (let row = whole; row < weights.length; row++) add(out, table, row, weights[row])
}

/** How much of `v` lies above zero, without a kink there. */
const over = (v: number, soft: number) => soft * Math.log1p(Math.exp(v / soft))

/**
 * What pulls a resting face down is mostly taken back, whether the years, the weight or the draw did it, so that nobody looks sad for it. A mouth that hangs
 * keeps about a quarter of what lies under `level`, which is higher in one and lower in another by `apart`, so some stay serious; the outer end of a brow that falls gets back about half of what lies under `tail`.
 * Millimetres: the corner of the mouth over its middle, and the end of the brow over its head.
 */
const EASE = { level: 0.57, apart: 0.36, mouth: 0.76, tail: -3.2, brow: 0.17 }

/**
 * `hang` is how far the corners lie below the middle of the upper lip, `sides` how far each lies above the line between the lips, mm.
 * The average face of the model rests with corners of the mouth that hang. At ease they are level, in some a little up, in others down, and seldom both alike.
 * The muscle that draws them down gives way, which makes the mouth narrower, and the one that lifts them takes just so much of the rest that it stays as wide as it is.
 * Without `eased` nothing of what hangs is taken back.
 */
function corners(seed: number, hang: number, sides: number[], eased: boolean): Expression {
  const random = createRng(seed, 'face.corners'), both = 0.1 + 0.055 * clamp(random.normal(), -1.8, 1.8), lift = clamp((hang - 2.5) / 6, 0, 0.6), apart = 0.015 * random.normal(), mine = EASE.level + EASE.apart * clamp(random.normal(), -1.8, 1.8)
  const pull = [Math.max(0, both + apart), Math.max(0, both - apart)]
  const [l, r] = pull.map((own, i) => {
    // Millimetres each expression moves a corner against the middle at full strength; the pull on one side draws the middle along, and the other corner seems to sink.
    const level = sides[i] + 8.3 * own - 3.05 * pull[1 - i] + 4.5 * lift, ease = eased ? Math.min(0.5, (EASE.mouth * over(mine - level, 0.18)) / 5.9) : 0
    return { up: own + 0.27 * ease, down: -lift - ease }
  })
  return { lip_corner_puller_l: l.up, lip_corner_puller_r: r.up, lip_corner_depressor_l: l.down, lip_corner_depressor_r: r.down }
}

/**
 * Scanned faces hold their eyes wide or narrow, which reads as fear or anger on a still head. Most of that is taken
 * back: the upper lid covers the edge of the iris, the lower one touches it, and no brow presses on the eye. The ends of the brows go up in `all` itself, if `eased`.
 */
function awake({ tables, expressions }: Base, all: Float32Array, eyes: Float32Array, old: number, person: Person, eased: boolean): Expression {
  const { seed, sex } = person, usual = 21 + HERS.brow * herYears(person, old) - 2.5 * sex + (1.5 * sex - 0.5) * old
  const pose: Expression = {}, { data, shape } = tables.lines, brow = tables.marks.data, tails = new Float32Array(all.length)
  // Rested lids stand 3.5 to 5 mm above the middle of the pupil and touch the iris below; where between is each person's own.
  const random = createRng(seed, 'face.lids'), own = () => clamp(random.normal(), -1.7, 1.7)
  const rest = 4.4 - 0.2 * old + 0.42 * own(), below = -5.3 + 0.42 * own()
  let from = 0
  for (const [eye, side] of ['l', 'r'].entries()) {
    const heights = [0, 1].map((k) => Array.from(data.subarray(from, (from += shape[eye * 2 + k])), (v) => (all[v * 3 + 1] - eyes[eye * 3 + 1]) * 1000))
    const upper = Math.max(...heights[0]), lower = Math.min(...heights[1])
    // Millimetres each expression moves the edge at full strength, measured on the average head.
    pose[`upper_lid_raiser_${side}`] = (rest - upper) / 3.45
    pose[`lid_tightener_${side}`] = Math.max(0, below - lower) / 3.45
    const above = (all[brow[(eye ? 19 : 24) * 3] * 3 + 1] - eyes[eye * 3 + 1]) * 1000
    // The inner end goes up less than the rest of the brow, or the face worries.
    const lift = clamp((usual - above) / 7.2, 0, 0.5)
    // An end that has fallen goes up again. The head of the brow stays, or it would be surprise.
    if (eased) {
      const [end, head] = eye ? [17, 21] : [26, 22], falls = (markOf(tables, all, end)[1] - markOf(tables, all, head)[1]) * 1000 - 1.3 * lift, ease = Math.min(0.4, EASE.brow * over(EASE.tail - falls, 0.4))
      add(tails, tables.expression, expressions.indexOf(`outer_brow_raiser_${side}`), ease)
      add(tails, tables.expression, expressions.indexOf(`inner_brow_raiser_${side}`), -0.6 * ease)
    }
    pose[`inner_brow_raiser_${side}`] = 0.65 * lift
    pose[`outer_brow_raiser_${side}`] = lift
  }
  if (!eased) return pose
  // The muscle would pull the forehead along up to the hairline, and the root of the nose that the hairline is measured from: the hair would grow otherwise.
  const [, top, front] = markOf(tables, all, 24)
  for (let v = 0; v < tails.length; v += 3) {
    const goes = smoothstep(top + 0.026, top + 0.006, all[v + 1]) * smoothstep(front - 0.045, front - 0.025, all[v + 2]) * smoothstep(0.004, 0.018, Math.abs(all[v]))
    if (goes) for (let k = 0; k < 3; k++) all[v + k] += goes * tails[v + k]
  }
  return pose
}

/** Where both upper lids rest, mm over the middle of the pupil. */
function upperLids({ lines: { data, shape } }: Tables, all: Float32Array, eyes: Float32Array, resting: Expression): [number, number] {
  const top = (eye: number, from: number) => { let most = -Infinity; for (const v of data.subarray(from, from + shape[eye * 2])) most = Math.max(most, all[v * 3 + 1]); return (most - eyes[eye * 3 + 1]) * 1000 + 3.45 * resting[`upper_lid_raiser_${eye ? 'r' : 'l'}`] }
  return [top(0, 0), top(1, shape[0] + shape[1])]
}

/** How far the controls of a face moved each of its points, and the centres of its eyes and the muscles it rested with without them. */
interface Moved { by: Float32Array; eyes: Float32Array; resting: Expression; /** for who asks many times about one expression: the skin near each eye, once it is known */ near?: number[][] }

/**
 * Lifts a moved lid off the eyeball and off the dome of the cornea, which stands further out where the eye looks.
 * The controls of a face do not change which skin that is: of two points in one crease, only one would be lifted.
 */
function cover(all: Float32Array, skin: Uint32Array, zone: Uint8Array, eye: Float32Array, gaze: V3, much: number, moved?: Moved, first = 0) {
  const by = moved?.by, was = [0, 1, 2].map((k) => (moved ? moved.eyes[first + k] : eye[k]))
  const known = moved?.near?.[first / 3], near: number[] = [], count = known?.length ?? skin.length
  for (let n = 0; n < count; n++) {
    const i = known ? known[n] : n
    if (zone[i] !== Region.skin && zone[i] !== Region.lid) continue
    const v = skin[i] * 3, x = all[v] - (by ? by[v] : 0) - was[0], y = all[v + 1] - (by ? by[v + 1] : 0) - was[1], z = all[v + 2] - (by ? by[v + 2] : 0) - was[2], deep = Math.hypot(x, y, z)
    // with room for what is lost in adding and taking away
    if (!known && moved?.near && z > 0.005 && deep < 0.021) near.push(i)
    if (z < 0.006 || deep > 0.02 || deep < 0.011) continue
    const d: V3 = [all[v] - eye[0], all[v + 1] - eye[1], all[v + 2] - eye[2]], far = by ? Math.hypot(...d) : deep
    const globe = 0.0147 + 0.0021 * smoothstep(0.008, 0.001, Math.sqrt(Math.max(0, far * far - Math.max(0, dot(d, gaze)) ** 2))) + (zone[i] === Region.skin ? 0.0007 : 0.0001)
    const grow = 1 + much * Math.max(0, globe / far - 1)
    for (let k = 0; k < 3; k++) all[v + k] = eye[k] + d[k] * grow
  }
  if (!known && moved?.near) moved.near[first / 3] = near
}

export type Expression = Record<string, number>
export type Built = { head: Head; parts: Record<string, Part>; irisPlane: number }

/** What the lids do for a face that looks around, each at its full reach. The eyeballs turn by themselves. */
const both = (pose: Expression): Expression => Object.fromEntries(Object.entries(pose).flatMap(([name, weight]) => [[`${name}_l`, weight], [`${name}_r`, weight]]))
export const LIDS = {
  shut: both({ eyes_closed: 1 }), half: both({ eyes_closed: 0.5 }),
  up: both({ eyes_look_up: 1, upper_lid_raiser: 1 }), down: both({ eyes_look_down: 1 }),
  left: both({ eyes_look_left: 1 }), right: both({ eyes_look_right: 1 }),
}
export type Lid = keyof typeof LIDS
/** Degrees the eye has turned when the lids have made their whole move. */
export const LID_REACH = { up: 25, down: 25, left: 30, right: 30 }

export const buildBaseHead = (base: Base, person: Person, expression: Expression = {}): Built => poser(base, person)(expression)

/**
 * One person, ready to be built with any expression; every build has the same vertices in the same order.
 * `before` is the head as years and weight left it, before the rest took any of that back and without what the controls of the face add. `shift` is how far those move each vertex of the skin. Hair and moles find their places there: drawn on the face as it rests,
 * a millimetre at the mouth would draw every one of them anew. Its mouth is not fitted, for nothing grows in there.
 * `about` is for who is asked for again and again while a weight or an age goes up or down, only at rest: what keeps the creases whole is taken from somebody nearly the same, which costs half as much.
 */
export function poser(base: Base, person: Person, { about = false } = {}): Poser {
  const { hair: _, traits, ...face } = person, key = JSON.stringify([face, traits?.face, traits?.sides]), known = latest.get(base)
  if (known?.key === key && (about || !known.about)) return known.make
  const make = poserOf(base, person, about)
  latest.set(base, { key, about, make })
  return make
}
type Poser = ((expression?: Expression) => Built) & { before(): Head; shift(): Float32Array | undefined }
/** The face that was made last: body, lids and mouth of one person ask for it one after the other, and a control of hair leaves it as it is. */
const latest = new WeakMap<Base, { key: string; about: boolean; make: Poser }>()
/** What kept the creases of the last face whole: how much further it moved each point than the controls alone. */
const mended = new WeakMap<Base, { like: string; by: Float32Array }>()

function poserOf(base: Base, person: Person, about: boolean): Poser {
  const { tables } = base, identity = identityOf(base, person), drawn = new Float32Array(tables.template.data.length)
  add(drawn, tables.template, 0, 1)
  addAll(drawn, tables.identity, Array.from(tables.kept.data, (mode) => identity[mode]))
  const eyes = Float32Array.from(tables.eyes.data.subarray(0, 6))
  tables.kept.data.forEach((mode, row) => { for (let k = 0; k < 6; k++) eyes[k] += identity[mode] * tables.eyes.data[(row + 1) * 6 + k] })
  const { calm, resting, mouth } = aged(base, person, drawn.slice(), eyes, true), seen = eyes.slice(), own = withinReach(tables, person, [markOf(tables, calm, 42), markOf(tables, calm, 39)])
  /** At rest the muscles have moved the cheeks already, so that is where the jaws have to fit. */
  const fit = (all: Float32Array, rests: Expression) => {
    const rested = all.slice()
    for (const [name, weight] of Object.entries(rests)) add(rested, tables.expression, base.expressions.indexOf(name), weight)
    const unfitted = rested.slice()
    tuck(rested, base)
    settle(rested, base, mouth)
    rested.forEach((v, i) => (all[i] += v - unfitted[i]))
  }
  // What a control adds comes after all that is taken back of a face at rest, or a brow that is set low would be lifted again.
  const plain = calm.slice(), still = { ...resting }, added = addTraits(tables, own, calm, seen)
  if (added) seal(calm, base.seal)
  for (const [name, more] of Object.entries(restOf(own, upperLids(tables, calm, seen, resting)))) resting[name] = (resting[name] ?? 0) + more
  fit(calm, resting)
  let moved: Moved | undefined
  const like = added ? JSON.stringify([person.seed, person.sex, Math.round(person.age / 8), Math.round(person.fat / 0.08), own.traits?.face, own.traits?.sides]) : '', same = mended.get(base)
  if (added && about && same?.like === like) calm.forEach((v, i) => (calm[i] = v + same.by[i]))
  else if (added) {
    const by = new Float32Array(calm.length), before = sum(base, still), rests = sum(base, resting, still, before)
    fit(plain, still)
    for (let i = 0; i < by.length; i++) by[i] = calm[i] - plain[i]
    const on = (rests: Float32Array, moves?: Float32Array) => { const all = new Float32Array(plain.length); for (let i = 0; i < all.length; i++) all[i] = plain[i] + rests[i] + (moves ? moves[i] : 0); return all }
    const open = [undefined, ...wornOf(base)].map((moves): Face => ({ before: on(before, moves), rest: on(rests, moves) }))
    const was = together(still, LIDS.shut), is = together(resting, LIDS.shut), closes = sum(base, was, still, before), shut = on(closes), rest = on(sum(base, is, was, closes)), leans = rest.map((v, i) => v - shut[i]), all = new Float32Array(by.length)
    lids(base, shut, eyes, was)
    const going: Moved = { by: all, eyes, resting: still, near: [] }
    const finish = (now: Float32Array) => {
      for (let i = 0; i < all.length; i++) all[i] = by[i] + leans[i]
      lids(base, now, seen, is, going)
    }
    keepCreases(base, by, [...open.slice(0, -1), { before: shut, rest, finish }, ...open.slice(-1)])
    moved = { by, eyes, resting: still }
    const more = calm.map((v, i) => (calm[i] = plain[i] + by[i]) - v)
    mended.set(base, { like, by: more })
  }
  return Object.assign((expression = {}) => {
    const { head, all } = pose(base, own, calm, seen, resting, expression, moved), { cornea, upper, lower, gums, tongue } = base.surfaces
    return { head, irisPlane: 13.1, parts: { cornea: partOf(all, cornea), upper: partOf(all, upper), lower: partOf(all, lower), gums: partOf(all, gums), tongue: partOf(all, tongue), ...wetEye(head, 0.9) } }
  }, {
    before: () => {
      const first = aged(base, person, drawn.slice(), eyes, false)
      return pose(base, person, first.calm, eyes, first.resting, {}).head
    },
    shift: () => { const all = new Float32Array(drawn.length); return addTraits(tables, own, all) ? partOf(all, base.surfaces.skin).positions : undefined },
  })
}

/** What years, weight and the own draw make of the head in `calm`, and the muscles it rests with: `eased`, most of what hangs is taken back. */
function aged(base: Base, person: Person, calm: Float32Array, eyes: Float32Array, eased: boolean): { calm: Float32Array; resting: Expression; mouth: V3 } {
  const { tables } = base, { bmi, old } = lifeOf(person), hers = herYears(person, old), draw = createRng(person.seed, 'face.aged'), much = () => old * (0.75 + 0.5 * draw.next())
  // Fat fills the hollows and weighs on the jowl. The average head is of no age: the young are fuller and smoother than it.
  const young = smoothstep(42, 24, person.age), sags = much(), weighs = clamp(1 + 0.05 * bmi, 0.6, 1.6), share = 0.7 + 0.3 * person.sex
  add(calm, tables.own, 0, sags * weighs * share - 0.35 * young)
  if (eased && weighs > 1) {
    // What a heavy person adds to that hangs below the eyes: there is no fat in a brow or a lid that could press on the eye and make it stern.
    const more = new Float32Array(calm.length)
    add(more, tables.own, 0, sags * (weighs - 1) * share)
    for (let v = 0; v < more.length; v += 3) { const high = smoothstep(eyes[1] - 0.012, eyes[1] - 0.002, calm[v + 1] - more[v + 1]); if (high) for (let k = 0; k < 3; k++) calm[v + k] -= high * more[v + k] }
  }
  add(calm, tables.own, 1, Math.max(0, much() * 0.9 - 0.05 * bmi) - 0.15 * young)
  add(calm, tables.own, 2, lerp(1, HERS.sag, hers) * much() * clamp(1 + 0.03 * bmi, 0.7, 1.4) - 0.5 * young)
  add(calm, tables.own, 3, clamp(bmi / 10, -0.35, 1.5))
  const at = (m: number): V3 => markOf(tables, calm, m), [high, low] = [at(62), at(66)]
  const slit = (line: number): V3 => {
    const start = tables.lines.shape.slice(0, line).reduce((a, b) => a + b, 0), ends = [start, start + tables.lines.shape[line] - 1].map((i): V3 => { const v = tables.lines.data[i] * 3; return [calm[v], calm[v + 1], calm[v + 2]] })
    return Math.abs(ends[0][0]) < Math.abs(ends[1][0]) ? ends[0] : ends[1]
  }
  shapeOwn(calm, base.surfaces.skin.vertices, base.earSides, person, { middle: mix(high, low, 0.5), corner: at(54) }, [{ slit: slit(0), corner: at(42) }, { slit: slit(2), corner: at(39) }], at(24)[1])
  // Below the mouth the face of an old woman stays narrower, and her jaws with it.
  const chin = at(8), mouth = at(54)[1]
  if (hers) for (let v = 0; v < calm.length; v += 3) {
    const y = calm[v + 1], z = calm[v + 2]
    calm[v] *= 1 - HERS.chin * hers * smoothstep(mouth + 0.02, chin[1] + 0.012, y) * smoothstep(chin[1] - 0.05, chin[1] - 0.01, y) * smoothstep(chin[2] - 0.085, chin[2] - 0.03, z)
  }
  seal(calm, base.seal)
  // Lips lose height with the years and would show the teeth.
  const resting: Expression = { ...corners(person.seed, 1000 * (at(62)[1] - (at(48)[1] + at(54)[1]) / 2), [54, 48].map((m) => 1000 * (at(m)[1] - (at(62)[1] + at(66)[1]) / 2)), eased), lips_toward: 0.04 * old, ...awake(base, calm, eyes, old, person, eased) }
  return { calm, resting, mouth: mix(high, low, 0.5) }
}

function partOf(all: Float32Array, { vertices, indices }: Surface): Part {
  const positions = new Float32Array(vertices.length * 3)
  vertices.forEach((v, i) => { for (let k = 0; k < 3; k++) positions[i * 3 + k] = all[v * 3 + k] })
  return { positions, indices }
}

function markOf(tables: Tables, all: Float32Array, m: number): V3 {
  const p: V3 = [0, 0, 0]
  for (let j = m * 3; j < m * 3 + 3; j++) for (let k = 0; k < 3; k++) p[k] += tables.markWeights.data[j] * all[tables.marks.data[j] * 3 + k]
  return p
}

/**
 * The middle of the brow from the nose outwards, millimetres below the highest mark, for women and for men. The marks of the
 * model run along its lower edge at both ends, so only half of how a person differs there is kept.
 */
const BROW = { usual: [[7.5, 1.4, 0, 2.8, 10.5], [6.8, 1.2, 0, 2.7, 9.2]], below: [[3.5, 0.6, 0, 1, 5], [2, 0.4, 0, 1.2, 4.2]] }
function browLine(marks: V3[], male: number, wing: V3, corner: V3): V3[] {
  const top = marks[2][1], by = ([woman, man]: number[][], i: number) => (woman[i] + (man[i] - woman[i]) * male) / 1000
  return marks.map((p, i) => {
    const y = top - by(BROW.below, i) - 0.5 * (top - p[1] - by(BROW.usual, i))
    // The head of the brow stands over the inner corner of the eye; the tail ends on the line from the wing of the nose past the outer one.
    const x = i === 0 ? p[0] + 0.002 : i === 4 ? wing[0] + ((corner[0] - wing[0]) * (y - wing[1])) / (corner[1] - wing[1]) : p[0]
    return [x, y, p[2]]
  })
}

/** How far these muscles move every point of the head: made from what `others` move, only what is different is added up. */
function sum({ tables, expressions }: Base, moves: Expression, others: Expression = {}, from?: Float32Array): Float32Array {
  const all = from?.slice() ?? new Float32Array(tables.template.data.length)
  for (const name of new Set([...Object.keys(moves), ...Object.keys(others)])) add(all, tables.expression, expressions.indexOf(name), (moves[name] ?? 0) - (others[name] ?? 0))
  return all
}

const worn = new WeakMap<Base, Float32Array[]>()
/** The faces besides the resting one and shut eyes in which no control may turn skin over: a smile, a laugh, a mouth that speaks and a frown. */
function wornOf(base: Base): Float32Array[] {
  const made = worn.get(base) ?? [expressionOf('smile'), expressionOf('laugh'), { jaw_drop: 0.35, lip_funneler: 0.4 }, { brow_lowerer_l: 1, brow_lowerer_r: 1 }].map((moves) => sum(base, moves))
  worn.set(base, made)
  return made
}

/** The muscles of a resting face and those of an expression. */
function together(resting: Expression, expression: Expression): Expression {
  const pose = { ...resting }
  for (const side of 'lr') {
    // A closing lid gives back what it was moved at rest.
    const open = 1 - (expression[`eyes_closed_${side}`] ?? 0)
    pose[`upper_lid_raiser_${side}`] *= open
    pose[`lid_tightener_${side}`] *= open
  }
  for (const [name, weight] of Object.entries(expression)) pose[name] = (pose[name] ?? 0) + weight
  return pose
}

/** The same with what the muscles do differently in this expression. */
function movedIn(base: Base, moved: Moved, pose: Expression, expression: Expression): Moved {
  const by = sum(base, pose, together(moved.resting, expression), moved.by)
  return { ...moved, by }
}

/** What the lids do besides what the muscles were learned to: they slide over the eyeball, and shut ones meet. */
function lids(base: Base, all: Float32Array, eyes: Float32Array, pose: Expression, controls?: Moved): void {
  const at = (v: number): V3 => [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]]
  const edges = edgesOf(base)
  // Learned from open and shut eyes one by one, a shut pair of lids can miss by half a millimetre: the edges are brought together.
  for (const [eye, side] of ['l', 'r'].entries()) {
    const amount = (name: string) => pose[`${name}_${side}`] ?? 0
    const shut = smoothstep(0.5, 1, amount('eyes_closed')), moved = Math.max(smoothstep(0, 0.3, amount('eyes_closed')), ...['up', 'down', 'left', 'right'].map((way) => amount(`eyes_look_${way}`)))
    const yaw = (LID_REACH.left * (amount('eyes_look_left') - amount('eyes_look_right')) * Math.PI) / 180, pitch = (LID_REACH.up * (amount('eyes_look_up') - amount('eyes_look_down')) * Math.PI) / 180
    const gaze: V3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], low = Array.from(edges[eye * 2 + 1], at)
    if (moved) cover(all, base.surfaces.skin.vertices, base.zone, eyes.subarray(eye * 3, eye * 3 + 3), gaze, moved, controls, eye * 3)
    if (shut) for (const v of edges[eye * 2]) all.set(mix(at(v), nearest(at(v), low), shut), v * 3)
  }
}

/** The edges of the lids and the line of the lips, point by point. */
function edgesOf({ tables: { lines } }: Base) {
  let from = 0
  return lines.shape.map((n) => lines.data.subarray(from, (from += n)))
}

function pose(base: Base, person: Person, calm: Float32Array, eyes: Float32Array, resting: Expression, expression: Expression, controls?: Moved): { head: Head; all: Float32Array } {
  const { tables } = base, all = calm.slice(), pose = together(resting, expression)
  for (const [name, weight] of Object.entries(pose)) add(all, tables.expression, base.expressions.indexOf(name), weight)

  lids(base, all, eyes, pose, controls && movedIn(base, controls, pose, expression))
  const at = (v: number): V3 => [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]], mark = (m: number) => markOf(tables, all, m), edges = edgesOf(base)
  const lines = edges.map((edge) => Array.from(edge, at))

  const skin = partOf(all, base.surfaces.skin)
  const [n, prn, sn, gn, al, en, ex, ch, li, ls] = [27, 30, 33, 8, 35, 42, 45, 54, 57, 51].map(mark)
  // The furthest forward the middle of the face reaches between two heights.
  const foremost = (low: number, high: number) => {
    let best: V3 = [0, low, -1]
    for (let i = 0; i < skin.positions.length; i += 3) {
      const x = skin.positions[i], y = skin.positions[i + 1], z = skin.positions[i + 2]
      if (Math.abs(x) < 0.004 && y > low && y < high && z > best[2]) best = [0, y, z]
    }
    return best
  }
  // The middle of the forehead at one height, between the vertices above and below it: a band of its own can be empty.
  const forehead = (height: number): V3 => {
    const line: V3[] = []
    for (let i = 0; i < skin.positions.length; i += 3) {
      const x = skin.positions[i], y = skin.positions[i + 1], z = skin.positions[i + 2]
      if (Math.abs(x) < 0.004 && Math.abs(y - height) < 0.02 && z > n[2] - 0.05) line.push([0, y, z])
    }
    const [below, above] = [-1, 1].map((way) => line.filter((p) => (p[1] - height) * way >= 0).reduce((a, b) => (Math.abs(a[1] - height) < Math.abs(b[1] - height) ? a : b)))
    return above[1] - below[1] < 1e-6 ? above : mix(below, above, (height - below[1]) / (above[1] - below[1]))
  }
  const middle = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
  const ear = base.ears.reduce((sum, v) => [sum[0] + Math.abs(all[v * 3]) / base.ears.length, sum[1] + all[v * 3 + 1] / base.ears.length, sum[2] + all[v * 3 + 2] / base.ears.length], [0, 0, 0])
  const landmarks: Record<string, V3> = {
    n, prn, sn, gn, al, en, ex, ch, li, ls, sto: middle(mark(62), mark(66)), go: middle(mark(12), mark(13)),
    pg: foremost(gn[1] + 0.004, (gn[1] + li[1]) / 2), g: foremost(n[1] + 0.01, n[1] + 0.022), tr: forehead(n[1] + 0.067),
    t: [ear[0], ear[1], ear[2] + 0.012],
    ...Object.fromEntries(browLine([22, 23, 24, 25, 26].map(mark), person.sex, sub(al, traitOf(tables, person, 35)), ex).map((p, i) => [`b${i}`, p])),
  }
  const eyeY = (en[1] + ex[1]) / 2, browStart = mark(22)[1], browTop = Math.max(mark(24)[1], mark(23)[1])
  const head = {
    ...skin, zone: base.zone, landmarks, origin: [0, ear[1], ear[2] + 0.012],
    eyes: [[...eyes.subarray(0, 3)], [...eyes.subarray(3, 6)]], lashes: lines, wet: lines,
    shape: { ageing: clamp((person.age - 28) / 48, 0, 1.1), mouthWidth: 2000 * ch[0], browHeight: ((browStart - eyeY) * 1000 - 2) / 0.62, browArch: ((browTop - browStart) * 1000) / 3.2 },
  } as unknown as Head
  return { head, all }
}
