/** Head and body as one surface with one set of normals. */
import { bone } from '../body/skeleton.ts'
import type { Tables } from '../head/base/file.ts'
import { dot, normalize, smoothstep, type V3 } from '../head/math.ts'
import { female, male } from './anthropometry.ts'
import { vertexNormals, type SkinnedPart } from './part.ts'
import { mix } from './person.ts'
import type { Vec3 } from './vec.ts'

export interface JoinedPerson extends SkinnedPart {
  normals: Float32Array
  /** head vertex index to joined vertex index, for anything that keeps head indices */
  headVertex: Uint32Array
}

export function joinPerson(body: SkinnedPart, head: SkinnedPart): JoinedPerson {
  if (!body.seam || !head.seam || body.seam.length !== head.seam.length) throw new Error('both parts need the same neck ring')
  const bodyCount = body.positions.length / 3, headCount = head.positions.length / 3
  const headVertex = new Uint32Array(headCount).fill(0xffffffff)
  head.seam.forEach((v, i) => (headVertex[v] = body.seam![i]))
  let next = bodyCount
  const own: number[] = []
  for (let v = 0; v < headCount; v++) if (headVertex[v] === 0xffffffff) (headVertex[v] = next++), own.push(v)

  const grow = <T extends Float32Array | Uint16Array | Uint8Array>(a: T, b: T, stride: number): T => {
    const out = new (a.constructor as new (n: number) => T)(next * stride)
    out.set(a)
    own.forEach((v, i) => out.set(b.subarray(v * stride, (v + 1) * stride), (bodyCount + i) * stride))
    return out
  }
  const positions = grow(body.positions, head.positions, 3)
  const indices = new Uint32Array(body.indices.length + head.indices.length)
  indices.set(body.indices)
  head.indices.forEach((v, i) => (indices[body.indices.length + i] = headVertex[v]))

  const morphs: Record<string, Float32Array> = {}
  for (const [name, delta] of Object.entries(body.morphs)) (morphs[name] = new Float32Array(next * 3)).set(delta)
  for (const [name, delta] of Object.entries(head.morphs)) {
    const out = (morphs[name] ??= new Float32Array(next * 3))
    for (let v = 0; v < headCount; v++) for (let c = 0; c < 3; c++) out[headVertex[v] * 3 + c] = delta[v * 3 + c]
  }

  return {
    positions,
    indices,
    normals: vertexNormals(positions, indices),
    uvs: grow(body.uvs, head.uvs, 2),
    skinIndex: grow(body.skinIndex, head.skinIndex, 4),
    skinWeight: grow(body.skinWeight, head.skinWeight, 4),
    region: grow(body.region, head.region, 1),
    morphs,
    headVertex,
  }
}

/** How the neck of the head model lies on the learned body, written by tools/neck/build.ts. */
export interface NeckPlan {
  /** the ring where the body is cut, and that ring with the three above it */
  cut: number[]
  rings: number[][]
  /** 1 for the triangles of the body that the head takes the place of */
  hidden: Uint8Array
  indices: Uint32Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
  /** for each vertex after the cut: its place in the skin of the head */
  own: number[]
  /** the neck: which vertices, how much the body rules each, and which vertices of the body it follows by which shares */
  neck: { vertex: number; rule: number; ids: ArrayLike<number>; shares: ArrayLike<number> }[]
  /** the triangles that touch the neck */
  around: Uint32Array
  /** the points that divide an edge, each with the two ends of that edge, coarse before fine; and for each triangle the one of the body it was cut from, or -1 (band.ts) */
  curve: Uint32Array
  of: Int32Array
}

/** One plan serves everybody. The skin of the head comes with the number each vertex has in the whole model. */
export function planNeck(tables: Tables, skin: { vertices: Uint32Array; indices: Uint32Array }, body: { skinIndex: Uint16Array; skinWeight: Float32Array }): NeckPlan {
  const list = (name: string) => Array.from(tables[name].data), cut = list('cut'), first = cut.length
  const own = [...skin.vertices.keys()].filter((i) => tables.keep.data[skin.vertices[i]]), place = new Map(own.map((i, at) => [skin.vertices[i], first + at]))
  const bottom = list('bottom').map((v) => place.get(v)!), indices: number[] = list('strip').map((i) => (i < first ? i : bottom[i - first]))
  for (let t = 0; t < skin.indices.length; t += 3) {
    const face = [0, 1, 2].map((k) => place.get(skin.vertices[skin.indices[t + k]]))
    if (face.every((v) => v !== undefined)) indices.push(...(face as number[]))
  }

  let from = 0
  const uses = tables.uses.data, rule = tables.rule.data, unit = tables.shares.scale![0]
  const neck = list('neck').map((v, i) => {
    const to = from + uses[i], shares = Array.from(tables.shares.data.subarray(from, to), (s) => s * unit), sum = shares.reduce((a, b) => a + b, 0)
    const entry = { vertex: place.get(v)!, rule: rule[i], ids: tables.ids.data.subarray(from, to), shares: shares.map((s) => s / sum) }
    from = to
    return entry
  })

  // The bones of the body go over to the bone of the head under the jaw.
  const count = first + own.length, skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4), HEAD = bone('head'), JAW = bone('jaw')
  cut.forEach((v, i) => (skinIndex.set(body.skinIndex.subarray(v * 4, v * 4 + 4), i * 4), skinWeight.set(body.skinWeight.subarray(v * 4, v * 4 + 4), i * 4)))
  for (let v = first; v < count; v++) (skinIndex[v * 4] = HEAD), (skinWeight[v * 4] = 1)
  for (const { vertex, rule, ids, shares } of neck) {
    const follows = bends(rule), weights = new Map([[HEAD, 1 - follows]])
    for (let j = 0; j < ids.length; j++) for (let k = ids[j] * 4; k < ids[j] * 4 + 4; k++) {
      const b = body.skinIndex[k] === JAW ? HEAD : body.skinIndex[k]
      weights.set(b, (weights.get(b) ?? 0) + follows * shares[j] * body.skinWeight[k])
    }
    const best = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((s, b) => s + b[1], 0)
    skinWeight.fill(0, vertex * 4, vertex * 4 + 4)
    best.forEach(([b, w], k) => ((skinIndex[vertex * 4 + k] = b), (skinWeight[vertex * 4 + k] = w / sum)))
  }

  const inNeck = new Set(neck.map((n) => n.vertex)), around: number[] = []
  for (let t = 0; t < indices.length; t += 3) if (inNeck.has(indices[t]) || inNeck.has(indices[t + 1]) || inNeck.has(indices[t + 2])) around.push(indices[t], indices[t + 1], indices[t + 2])
  const rings: number[][] = []
  for (const n of tables.rings.shape) rings.push(list('rings').slice(rings.flat().length, rings.flat().length + n))
  return { cut, rings, hidden: tables.hidden.data as Uint8Array, indices: Uint32Array.from(indices), skinIndex, skinWeight, own, neck, around: Uint32Array.from(around), curve: new Uint32Array(0), of: new Int32Array(indices.length / 3).fill(-1) }
}

/** How far a vertex of the neck bends and folds with the body: wholly but for the last stretch under the jaw. */
const bends = (rule: number) => smoothstep(0, 0.35, rule)

/** The learned bodies have thinner necks than people of the same size: up to the jaw it takes the girth that was asked. */
export function fitNeck(positions: Float32Array, plan: NeckPlan, low: Vec3, high: Vec3, girth: number): void {
  const axis = [high[1] - low[1], high[2] - low[2]], long = axis[0] ** 2 + axis[1] ** 2, first = positions.slice(), radius = girth / (2 * Math.PI)
  const share = (p: Float32Array, v: number) => ((p[v * 3 + 1] - low[1]) * axis[0] + (p[v * 3 + 2] - low[2]) * axis[1]) / long
  // the girth square to the neck, not along the leaning ring
  const round = (ring: number[]) => {
    const flat = ring.map((v): Vec3 => { const s = share(positions, v); return [positions[v * 3], positions[v * 3 + 1] - s * axis[0], positions[v * 3 + 2] - s * axis[1]] })
    return flat.reduce((sum, a, i) => { const b = flat[(i + 1) % flat.length]; return sum + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) }, 0)
  }
  let grown = 1
  for (let turn = 0; turn < 3; turn++) {
    grown *= girth / Math.min(...plan.rings.map(round))
    for (let v = 0; v < positions.length / 3; v++) {
      const s = share(first, v)
      if (s < -0.45 || s > 1.5) continue
      const centre = [0, low[1] + s * axis[0], low[2] + s * axis[1]], out = [0, 1, 2].map((k) => first[v * 3 + k] - centre[k])
      const much = smoothstep(-0.45, 0.35, s) * (1 - smoothstep(0.95, 1.5, s)) * (1 - smoothstep(1.25, 2.4, Math.hypot(...out) / radius))
      for (let k = 0; k < 3; k++) positions[v * 3 + k] = centre[k] + out[k] * (1 + (grown - 1) * much)
    }
  }
}

/** Where points of the head model go on this person: its joint on the joint of the body, the crown at the stature. */
export interface HeadPlace { scale: number; joint: Vec3; to: Vec3 }
export const placed = (points: ArrayLike<number>, { scale, joint, to }: HeadPlace): Float32Array => Float32Array.from(points, (v, i) => to[i % 3] + (v - joint[i % 3]) * scale)

/** The model draws faces of the right size. A person whose skull is larger than usual has a face that follows by 0.7 of that, as in ANSUR II. */
export function placeHead(skin: Float32Array, asked: { length: number; breadth: number }, sex: number, joint: Vec3, on: Vec3, crown: number): HeadPlace {
  let high = -Infinity
  for (let i = 1; i < skin.length; i += 3) high = Math.max(high, skin[i])
  const usual = mix(female.headlength.mean, male.headlength.mean, sex) * mix(female.headbreadth.mean, male.headbreadth.mean, sex)
  const scale = 1 + 0.7 * (Math.sqrt((asked.length * asked.breadth) / usual) - 1)
  return { scale, joint, to: [on[0], crown - (high - joint[1]) * scale, on[2]] }
}

/** Where the filling of the nape is whole and where it ends, as rule ** 0.4, and the depth in metres that is worth filling. */
const NAPE = { whole: 0.68, end: 0.08, depth: 0.003 }

/** The head as it is worn: the cut ring of the body, then the skin of the head with its neck laid on that body. `skin` is already placed. */
export function wearHead(plan: NeckPlan, skin: Float32Array, body: Float32Array, normals: Float32Array): Float32Array {
  const first = plan.cut.length, out = new Float32Array((plan.skinWeight.length / 4) * 3)
  plan.cut.forEach((v, i) => out.set(body.subarray(v * 3, v * 3 + 3), i * 3))
  plan.own.forEach((v, i) => out.set(skin.subarray(v * 3, v * 3 + 3), (first + i) * 3))
  const own = out.slice(), laid = out.slice(), middle = plan.cut.reduce((sum, v) => sum + body[v * 3 + 2], 0) / first
  for (const { vertex, rule, ids, shares } of plan.neck) {
    const much = smoothstep(0, 1, rule)
    for (let c = 0; c < 3; c++) {
      let on = 0
      for (let j = 0; j < ids.length; j++) on += shares[j] * body[ids[j] * 3 + c]
      laid[vertex * 3 + c] = on
      out[vertex * 3 + c] += much * (on - out[vertex * 3 + c])
    }
  }
  // Behind and at the sides the two necks are compared at the same height, and the rows stand evenly: crowded, they would take the whole turn of the head in one step.
  // The model knows one nape, hollow and slender. Where the body is fuller it fills the hollow, less and less up to the back of the skull.
  const slender = girthOf(plan, own, middle), fuller = girthOf(plan, laid, middle)
  for (const { vertex, rule } of plan.neck) {
    const k = vertex * 3, back = middle - out[k + 2], far = Math.hypot(out[k], back), angle = Math.atan2(out[k], back), round = 1 - smoothstep(1.5, 2, Math.abs(angle))
    if (!round || rule === 1) continue
    out[k + 1] = mix(out[k + 1], mix(own[k + 1], laid[k + 1], smoothstep(0, 1, Math.sqrt(rule))), round)
    const b = fuller(angle, out[k + 1]), a = slender(angle, out[k + 1]) || b
    if (!b) continue
    const full = Math.max(0, b - a), nape = smoothstep(-0.4, 0.4, back / far) * smoothstep(NAPE.end, NAPE.whole, rule ** 0.4), filled = a + full * (1 - Math.exp(-full / NAPE.depth)) * nape
    const to = 1 + round * (mix(filled, b, smoothstep(0, 1, rule)) / far - 1)
    out[k] *= to, out[k + 2] = middle - back * to
  }
  arch(plan, out, normals)
  return out
}

/** How far the back of a neck is from its middle, by the angle from straight back and the height; 0 where it has no skin. */
function girthOf({ around }: NeckPlan, points: Float32Array, middle: number): (angle: number, y: number) => number {
  // the skin sorted by height and by angle, so that a place asks only the few triangles that can lie over it
  const HIGH = 0.004, WIDE = 0.1, ROUND = 64, cells: number[][] = [], row = (y: number) => Math.max(0, Math.floor(y / HIGH)), column = (angle: number) => Math.floor((angle + Math.PI) / WIDE)
  const angles = new Float64Array(points.length / 3).fill(NaN), far = new Float64Array(points.length / 3)
  for (const v of around) if (Number.isNaN(angles[v])) (angles[v] = Math.atan2(points[v * 3], middle - points[v * 3 + 2])), (far[v] = Math.hypot(points[v * 3], middle - points[v * 3 + 2]))
  for (let i = 0; i < around.length; i += 3) {
    const p = around[i], q = around[i + 1], r = around[i + 2], left = Math.min(angles[p], angles[q], angles[r]), right = Math.max(angles[p], angles[q], angles[r])
    if (left < -2.6 || right > 2.6) continue
    const a = points[p * 3 + 1], b = points[q * 3 + 1], c = points[r * 3 + 1], top = row(Math.max(a, b, c))
    for (let y = row(Math.min(a, b, c)); y <= top; y++) for (let x = column(left); x <= column(right); x++) (cells[y * ROUND + x] ??= []).push(i)
  }
  return (angle, y) => {
    let most = 0
    for (const i of cells[row(y) * ROUND + column(angle)] ?? []) {
      const p = around[i], q = around[i + 1], r = around[i + 2], ax = angles[p] - angle, bx = angles[q] - angle, cx = angles[r] - angle
      if ((ax > 0 && bx > 0 && cx > 0) || (ax < 0 && bx < 0 && cx < 0)) continue
      const ay = points[p * 3 + 1] - y, by = points[q * 3 + 1] - y, cy = points[r * 3 + 1] - y
      const a = bx * cy - by * cx, b = cx * ay - cy * ax, c = ax * by - ay * bx, all = a + b + c
      if (all && a / all >= -1e-6 && b / all >= -1e-6 && c / all >= -1e-6) most = Math.max(most, (a * far[p] + b * far[q] + c * far[r]) / all)
    }
    return most
  }
}

/** Lifts the points that divide an edge onto the curve that leaves both its ends along the skin (curved PN triangles, Vlachos and others 2001). */
function arch({ cut, neck, curve }: NeckPlan, out: Float32Array, body: Float32Array): void {
  if (!curve.length) return
  const facing = new Map<number, V3>(cut.map((v, i) => [i, [body[v * 3], body[v * 3 + 1], body[v * 3 + 2]]]))
  for (const { vertex, ids } of neck) if (ids.length === 1) facing.set(vertex, [body[ids[0] * 3], body[ids[0] * 3 + 1], body[ids[0] * 3 + 2]])
  for (let i = 0; i < curve.length; i += 3) {
    const [v, a, b] = curve.subarray(i, i + 3), p = facing.get(a)!, q = facing.get(b)!, along = [0, 1, 2].map((k) => out[b * 3 + k] - out[a * 3 + k]) as V3
    const up = dot(along, p), down = -dot(along, q), lean = (2 * (up - down)) / dot(along, along), bow = normalize(along.map((x, k) => p[k] + q[k] - lean * x) as V3)
    for (let k = 0; k < 3; k++) out[v * 3 + k] = (out[a * 3 + k] + out[b * 3 + k]) / 2 - (up * p[k] + down * q[k]) / 8
    facing.set(v, normalize(bow.map((x, k) => 2 * x + p[k] + q[k]) as V3))
  }
}

/** What the neck reads in every frame, once in flat lists: sums over lists of objects take most of a head's time. */
interface Read { /** vertices of the body that are read */ body: Uint32Array; /** vertices of the head that touch the neck */ touched: Uint32Array; vertex: Uint32Array; /** first of `ids` and `shares` for each vertex */ from: Uint32Array; ids: Uint32Array; shares: Float64Array }
const reads = new WeakMap<NeckPlan, Read>()
function readOf(plan: NeckPlan): Read {
  const known = reads.get(plan)
  if (known) return known
  const { neck } = plan, from = new Uint32Array(neck.length + 1)
  neck.forEach(({ ids }, i) => (from[i + 1] = from[i] + ids.length))
  const ids = new Uint32Array(from[neck.length]), shares = new Float64Array(ids.length)
  neck.forEach((n, i) => { ids.set(n.ids, from[i]); shares.set(n.shares, from[i]) })
  const made = { body: Uint32Array.from(new Set([...plan.cut, ...ids])), touched: Uint32Array.from(new Set(plan.around)), vertex: Uint32Array.from(neck, (n) => n.vertex), from, ids, shares }
  reads.set(plan, made)
  return made
}
/** The vertices of the body that `neckNormals` and `neckMoves` read. */
export const readByNeck = (plan: NeckPlan) => readOf(plan).body

/** The rotation by which the bones move one vertex, by rows, from matrices as three.js keeps them. */
function turnOf({ skinIndex, skinWeight }: NeckPlan, v: number, bones: Float32Array, out: Float64Array) {
  out.fill(0)
  for (let k = v * 4; k < v * 4 + 4; k++) {
    const w = skinWeight[k], b = skinIndex[k] * 16
    if (!w) continue
    out[0] += w * bones[b], out[1] += w * bones[b + 4], out[2] += w * bones[b + 8], out[3] += w * bones[b + 12]
    out[4] += w * bones[b + 1], out[5] += w * bones[b + 5], out[6] += w * bones[b + 9], out[7] += w * bones[b + 13]
    out[8] += w * bones[b + 2], out[9] += w * bones[b + 6], out[10] += w * bones[b + 10], out[11] += w * bones[b + 14]
  }
}

/**
 * The normals of the cut and the neck, 3 per vertex in `out`: at the cut those of the uncut body, and further up more and more its own: changed within a few rows, they draw a step across a turned neck.
 * With `bones` they are those of the skin as the bones bend it, told as the bones will turn them. A turned head shears the
 * skin of the neck; read off the unbent skin, its normals would face away from the eye there and mirror the whole room.
 */
export function neckNormals(plan: NeckPlan, unbent: Float32Array, body: ArrayLike<number>, out: Float32Array, bones?: Float32Array): void {
  const { around, neck } = plan, { touched, from, ids, shares } = readOf(plan), add = new Float32Array(out.length), a = new Float64Array(12)
  let positions = unbent
  if (bones) {
    positions = new Float32Array(out.length)
    for (const v of touched) {
      turnOf(plan, v, bones, a)
      const x = unbent[v * 3], y = unbent[v * 3 + 1], z = unbent[v * 3 + 2]
      positions[v * 3] = a[0] * x + a[1] * y + a[2] * z + a[3]
      positions[v * 3 + 1] = a[4] * x + a[5] * y + a[6] * z + a[7]
      positions[v * 3 + 2] = a[8] * x + a[9] * y + a[10] * z + a[11]
    }
  }
  for (let i = 0; i < around.length; i += 3) {
    const a = around[i] * 3, b = around[i + 1] * 3, c = around[i + 2] * 3
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    add[a] += x, add[a + 1] += y, add[a + 2] += z
    add[b] += x, add[b + 1] += y, add[b + 2] += z
    add[c] += x, add[c + 1] += y, add[c + 2] += z
  }
  plan.cut.forEach((v, i) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = body[v * 3 + k] })
  for (let i = 0; i < neck.length; i++) {
    const { vertex, rule } = neck[i], at = vertex * 3, much = smoothstep(0, 1, rule)
    if (bones && much < 1) {
      turnOf(plan, vertex, bones, a)
      // back through the inverse of that rotation; its size does not matter here
      const x = add[at], y = add[at + 1], z = add[at + 2]
      add[at] = (a[5] * a[10] - a[6] * a[9]) * x + (a[2] * a[9] - a[1] * a[10]) * y + (a[1] * a[6] - a[2] * a[5]) * z
      add[at + 1] = (a[6] * a[8] - a[4] * a[10]) * x + (a[0] * a[10] - a[2] * a[8]) * y + (a[2] * a[4] - a[0] * a[6]) * z
      add[at + 2] = (a[4] * a[9] - a[5] * a[8]) * x + (a[1] * a[8] - a[0] * a[9]) * y + (a[0] * a[5] - a[1] * a[4]) * z
    }
    const l = Math.sqrt(add[at] ** 2 + add[at + 1] ** 2 + add[at + 2] ** 2) || 1
    let x = add[at] / l, y = add[at + 1] / l, z = add[at + 2] / l
    if (much) {
      let bx = 0, by = 0, bz = 0
      for (let j = from[i]; j < from[i + 1]; j++) { const w = shares[j], v = ids[j] * 3; bx += w * body[v], by += w * body[v + 1], bz += w * body[v + 2] }
      const m = Math.sqrt(bx * bx + by * by + bz * bz) || 1
      x += much * (bx / m - x), y += much * (by / m - y), z += much * (bz / m - z)
    }
    const whole = Math.sqrt(x * x + y * y + z * z) || 1
    out[at] = x / whole, out[at + 1] = y / whole, out[at + 2] = z / whole
  }
}

/** How far each vertex of the head moves with the folds of the body, 3 per vertex; only the cut and the neck do. `body` has `stride` numbers a vertex, its way first. */
export function neckMoves(plan: NeckPlan, body: ArrayLike<number>, stride: number, out: Float32Array): void {
  const { vertex, from, ids, shares } = readOf(plan)
  plan.cut.forEach((v, i) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = body[v * stride + k] })
  for (let i = 0; i < vertex.length; i++) {
    let x = 0, y = 0, z = 0
    for (let j = from[i]; j < from[i + 1]; j++) { const w = shares[j], v = ids[j] * stride; x += w * body[v], y += w * body[v + 1], z += w * body[v + 2] }
    const at = vertex[i] * 3, follows = bends(plan.neck[i].rule)
    out[at] = follows * x, out[at + 1] = follows * y, out[at + 2] = follows * z
  }
}
