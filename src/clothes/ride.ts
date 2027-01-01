/** Cloth over a body that moves: it may leave the skin it was cut from a little, never enter it. */
import { fair } from './edges.ts'
import type { JoinedPerson } from '../person/join.ts'
import { vertexNormals } from '../person/part.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Anchor } from './cut.ts'
import { flat, smooth, type Anchors, type Garment } from './drape.ts'
import type { Tie } from './trousers.ts'

const ROUNDS = 6, NEAR = 32
/** how near a shoe has to be for a hem to rest on it */
const CLOSE = 0.06
/** how much further than at rest cloth may stand off before its weight brings it down */
const SLACK = 0.02
/** rounds over which cloth that gives way to a garment beneath takes along the cloth above it */
const SPREAD = 60
/** how far cloth comes down to lie on the garment beneath */
const LYING = 0.06
/** how much of that in each round of spreading */
const WEIGHT = 0.002
/** how far off an arm the cloth lies that it presses in */
const ARMS = 0.003

/** Work that may pause at every `yield`, done in one go. */
export function atOnce<T>(work: Generator<void, T>): T {
  for (;;) { const { done, value } = work.next(); if (done) return value }
}

/** What `from` has at each anchor, three numbers each, for as many as `to` has room for. Points are in single precision, and so are the shares here. */
function gather({ start, vertex, share }: Anchors, from: Float32Array, to: Float32Array) {
  for (let i = 0, k = 0; i < to.length; i += 3) {
    let x = 0, y = 0, z = 0
    for (const end = start[i / 3 + 1]; k < end; k++) { const o = vertex[k] * 3, w = Math.fround(share[k]); x += w * from[o]; y += w * from[o + 1]; z += w * from[o + 2] }
    to[i] = x; to[i + 1] = y; to[i + 2] = z
  }
}

/** Evens out how cloth moved within some 2 cm, by `firm` at each vertex; what turns, slides or stretches as a whole passes unchanged. */
function* evener(rest: Float32Array, firm: Float32Array, tie: Tie) {
  const kin: { v: number; from: number[]; share: number[] }[] = []
  for (const [v, f] of firm.entries()) {
    if (f < 0.01) continue
    yield
    const from: number[] = [], g: number[] = [], d: Vec3[] = [], A: number[][] = Array.from({ length: 4 }, (_, i) => Array.from({ length: 5 }, (_, j) => (i && i === j ? 1e-6 : 0)))
    for (let o = 0; o < rest.length; o += 3) {
      if (Math.abs(rest[o + 1] - rest[v * 3 + 1]) > 0.055 || Math.abs(rest[o] - rest[v * 3]) > 0.055) continue
      const e: Vec3 = [rest[o] - rest[v * 3], rest[o + 1] - rest[v * 3 + 1], rest[o + 2] - rest[v * 3 + 2]], far = Math.hypot(...e)
      const w = far < 0.055 ? tie(v, o / 3) * Math.exp(-((far / 0.022) ** 2)) : 0
      if (w) (from.push(o), d.push(e), g.push(w))
    }
    // weights that sum to one round the vertex itself, also at an open edge
    d.forEach((e, k) => { const row = [1, ...e]; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) A[i][j] += g[k] * row[i] * row[j] })
    A[0][4] = 1
    for (let i = 0; i < 4; i++) for (let r = 0; r < 4; r++) if (r !== i) { const q = A[r][i] / A[i][i]; for (let j = i; j < 5; j++) A[r][j] -= q * A[i][j] }
    const c = A.map((row, i) => row[4] / row[i])
    kin.push({ v: v * 3, from, share: g.map((w, k) => w * (c[0] + c[1] * d[k][0] + c[2] * d[k][1] + c[3] * d[k][2])) })
  }
  yield
  const who = Uint32Array.from(kin, (q) => q.v), ends = new Uint32Array(kin.length + 1), bow = new Float32Array(kin.length * 3), to = bow.slice()
  kin.forEach((q, n) => (ends[n + 1] = ends[n] + q.from.length))
  const from = new Uint32Array(ends[kin.length]), share = new Float32Array(from.length)
  for (const [n, q] of kin.entries()) {
    if (n % 256 === 0) yield
    from.set(q.from, ends[n])
    share.set(q.share, ends[n])
  }
  yield
  const gathered = (p: Float32Array) => {
    for (let n = 0; n < who.length; n++) {
      let x = 0, y = 0, z = 0
      for (let i = ends[n]; i < ends[n + 1]; i++) { const o = from[i], w = share[i]; x += w * p[o]; y += w * p[o + 1]; z += w * p[o + 2] }
      to[n * 3] = x; to[n * 3 + 1] = y; to[n * 3 + 2] = z
    }
  }
  gathered(rest)
  for (let i = 0; i < bow.length; i++) bow[i] = rest[who[(i / 3) | 0] + (i % 3)] - to[i]
  return (p: Float32Array, much = 1) => {
    gathered(p)
    for (let n = 0; n < who.length; n++) for (let k = 0, v = who[n]; k < 3; k++) p[v + k] += much * firm[v / 3] * (to[n * 3 + k] + bow[n * 3 + k] - p[v + k])
  }
}

/** Fits one garment to one person, frame by frame. `keep` is the least distance to the skin at each vertex, `firm` how much of its own shape it holds where the skin folds, `loft` the most it keeps off the skin where it settles, `grip` how much the skin has a say, read at every frame; `tie` which vertices hold that shape together. */
export function* rider(g: Garment, restSkin: Float32Array, restNormals: Float32Array, keep: Float32Array, firm = new Float32Array(g.outer), loft = Infinity, grip = new Float32Array(g.outer).fill(1), tie: Tie = () => 1) {
  const n = g.outer, { on: hems, inward } = g.turnedIn, outer = g.indices.slice(0, g.outerIndices)
  const at = new Float32Array(n * 3), out = new Float32Array(n * 3), hem = new Float32Array(inward.length * 3), facing = new Float32Array(inward.length * 3)
  let push = new Float32Array(n * 3), next = new Float32Array(n * 3)
  const near: Set<number>[] = Array.from({ length: n }, () => new Set())
  outer.forEach((a, i) => { const b = outer[i % 3 === 2 ? i - 2 : i + 1]; near[a].add(b * 3); near[b].add(a * 3) })
  const start = new Uint32Array(n + 1); near.forEach((s, i) => (start[i + 1] = start[i] + s.size))
  const list = Uint32Array.from(near.flatMap((s) => [...s]))
  const pressed = [...firm.keys()].filter((v) => firm[v] > 0.5)
  yield
  const even = yield* evener(g.positions.subarray(0, n * 3), firm, tie)
  const place = (skin: Float32Array, normals: Float32Array) => {
    gather(g.from, skin, at)
    gather(g.from, normals, out)
    for (let i = 0; i < n * 3; i += 3) {
      const l = 1 / (Math.sqrt(out[i] ** 2 + out[i + 1] ** 2 + out[i + 2] ** 2) || 1)
      out[i] *= l; out[i + 1] *= l; out[i + 2] *= l
    }
  }
  const off = (p: Float32Array, i: number) => (p[i] - at[i]) * out[i] + (p[i + 1] - at[i + 1]) * out[i + 1] + (p[i + 2] - at[i + 2]) * out[i + 2]
  place(restSkin, restNormals)
  const rest = Float32Array.from({ length: n }, (_, v) => off(g.positions, v * 3))
  // where the cloth spans a fold, the skin it was cut from may lie beside it
  const close = Float32Array.from(keep, (k, v) => Math.min(k, rest[v])), least = close.slice()

  /** Moves the skinned cloth `posed` over the skinned body; `settle` tells how far each vertex lies down on the skin; `apart`, 0 to 1, how far thighs that touch at rest have parted there and need cloth between them; `pressure`, 0 to 1, how hard skin that folds squeezes what is firm. */
  const fit = (posed: Float32Array, skin: Float32Array, normals: Float32Array, settle?: (v: number) => number, apart?: (v: number) => number, pressure = 0) => {
    place(skin, normals)
    for (let v = 0; v < n; v++) least[v] = close[v] + (apart?.(v) ?? 0) * (keep[v] - close[v])
    if (settle) for (let v = 0; v < n; v++) {
      const share = settle(v), i = v * 3
      if (share) for (let k = i; k < i + 3; k++) posed[k] += share * (at[k] + out[k] * Math.min(loft, Math.max(keep[v], rest[v])) - posed[k])
    }
    even(posed)
    push.fill(0)
    for (let round = 0; round <= ROUNDS; round++) {
      // what one vertex gives way its neighbours follow, so that no single point sticks out
      for (let v = 0; v < n; v++) {
        const i = v * 3, from = start[v], to = start[v + 1]
        let x = 0, y = 0, z = 0
        for (let j = from; j < to; j++) { const o = list[j]; x += push[o]; y += push[o + 1]; z += push[o + 2] }
        x /= to - from; y /= to - from; z /= to - from
        const gap = off(posed, i) + x * out[i] + y * out[i + 1] + z * out[i + 2], short = grip[v] * Math.max(least[v] - gap, Math.min(0, Math.max(keep[v], rest[v]) + SLACK - gap))
        next[i] = x + short * out[i]; next[i + 1] = y + short * out[i + 1]; next[i + 2] = z + short * out[i + 2]
      }
      ;[push, next] = [next, push]
    }
    for (let i = 0; i < n * 3; i++) posed[i] += push[i]
    // a collar that had to give way finds its line again
    const settled = (share: number, much = 1) => {
      even(posed, much)
      firm.forEach((f, v) => { if (f > 0) { const i = v * 3, short = Math.max(0, share * least[v] - off(posed, i)); for (let k = 0; k < 3; k++) posed[i + k] += short * out[i + k] } })
    }
    for (const share of [1, 1, 0.5]) settled(share)
    // pressed hard it keeps its line rather than its distance
    if (pressure) for (const share of [0.3, 0, 0]) settled(0.5 + pressure * (share - 0.5), pressure)
    return posed
  }
  /** Brings cloth to `far` metres off the skin by `share` at each vertex, straight in or out, after `fit`. */
  const lay = (posed: Float32Array, share: (v: number) => number, far: Float32Array) => {
    for (let v = 0; v < n; v++) { const s = share(v), i = v * 3; if (s) { const by = s * (far[v] - off(posed, i)); for (let k = 0; k < 3; k++) posed[i + k] += by * out[i + k] } }
  }
  /** Turns the hems in again, once every vertex has found its place. */
  const finish = (posed: Float32Array) => {
    if (g.hems) for (const ring of g.hems) fair(posed, ring)
    const way = vertexNormals(posed.subarray(0, n * 3), outer)
    // where the cloth is pressed together its edges keep to one direction
    for (let round = 0; round < 6; round++) for (const v of pressed) {
      let x = way[v * 3], y = way[v * 3 + 1], z = way[v * 3 + 2]
      for (let j = start[v]; j < start[v + 1]; j++) { const o = list[j]; x += way[o]; y += way[o + 1]; z += way[o + 2] }
      const l = Math.hypot(x, y, z) || 1
      way[v * 3] = x / l; way[v * 3 + 1] = y / l; way[v * 3 + 2] = z / l
    }
    gather(hems, way, facing)
    gather(hems, posed, hem)
    for (let i = 0; i < hem.length; i++) posed[n * 3 + i] = hem[i] - inward[(i / 3) | 0] * facing[i]
    return posed
  }
  /** How far cloth is off the skin, and which way that is, after `fit`. */
  const room = (posed: Float32Array, v: number) => off(posed, v * 3)
  return { fit, lay, finish, room, out }
}

/** A bare arm as balls along it: the two joints each lies between, how far along, and how thick the arm is there. */
export interface Ball { from: number; to: number; along: number; thick: number }
/** `bones` are the joints of one arm from the shoulder on; it starts at `first` of the upper arm, where the sleeve ends. A hand hangs with its flat side to the body. */
export function* balls({ positions: p, skinIndex, skinWeight }: JoinedPerson, rest: Vec3[], bones: number[], own: (bone: number) => boolean, first: number): Generator<void, Ball[]> {
  const skin: number[] = [], out: Ball[] = []
  for (let v = 0; v < p.length / 3; v++) { let w = 0; for (let k = v * 4; k < v * 4 + 4; k++) if (own(skinIndex[k])) w += skinWeight[k]; if (w > 0.95) skin.push(v * 3) }
  for (let b = 0; b + 1 < bones.length; b++) {
    yield
    const A = rest[bones[b]], B = rest[bones[b + 1]], d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], long = Math.hypot(...d), many = Math.ceil(long / 0.018), wide: number[][] = Array.from({ length: many }, () => [])
    for (const v of skin) {
      const e = [p[v] - A[0], p[v + 1] - A[1], p[v + 2] - A[2]], t = (e[0] * d[0] + e[1] * d[1] + e[2] * d[2]) / long ** 2, r = Math.hypot(e[0] - t * d[0], e[1] - t * d[1], e[2] - t * d[2])
      for (let i = Math.max(0, Math.floor(t * many) - 1); i < Math.min(many, Math.floor(t * many) + 2); i++) if (r < 0.09) wide[i].push(r)
    }
    wide.forEach((r, i) => { const along = (i + 0.5) / many; if (r.length && (b || along > first)) out.push({ from: bones[b], to: bones[b + 1], along, thick: r.sort((x, y) => x - y)[Math.floor(r.length * (b + 2 < bones.length ? 0.85 : 0.2))] }) })
  }
  return out
}

/** Cloth that stands off gives way to an arm that hangs against it, towards the middle of the trunk and no nearer to the skin than `least`, by `most` at most, so that it never sinks in over cloth that cannot; `much` is how much of each vertex may. */
export function yielding(g: Garment, arms: Ball[][], much: Float32Array, least: Float32Array, most: Float32Array): (posed: Float32Array, J: ArrayLike<number>[], low: ArrayLike<number>, high: ArrayLike<number>, room: (v: number) => number, out: Float32Array) => void {
  // those of the left arm first; neither side of the shirt minds the other arm
  const P = g.positions, who = [...much.keys()].filter((v) => much[v] > 0.01).sort((a, b) => +(P[a * 3] < 0) - +(P[b * 3] < 0)), left = who.filter((v) => P[v * 3] >= 0).length, n = who.length, place = new Map(who.map((v, i) => [v, i])), kin = who.map(() => new Set<number>()), tris = g.indices.subarray(0, g.outerIndices)
  tris.forEach((a, i) => { const x = place.get(a), y = place.get(tris[i % 3 === 2 ? i - 2 : i + 1]); if (x !== undefined && y !== undefined) (kin[x].add(y), kin[y].add(x)) })
  const start = new Uint32Array(n + 1), beside = Uint32Array.from(kin.flatMap((own, i) => ((start[i + 1] = start[i] + own.size), [...own]))), need = new Float32Array(n), can = need.slice(), way = new Float32Array(n * 3), at = arms.map((list) => new Float64Array(list.length * 4))
  let push = need.slice(), next = need.slice()
  const spread = (i: number) => { let s = 0; for (let j = start[i]; j < start[i + 1]; j++) s += push[beside[j]]; return s }
  return (posed, J, low, high, room, out) => {
    const up = [0, 1, 2].map((k) => high[k] - low[k]), tall = Math.hypot(...up), [X, Y, Z] = up.map((c) => c / tall)
    arms.forEach((list, a) => list.forEach(({ from, to, along, thick }, i) => { for (let k = 0; k < 3; k++) at[a][i * 4 + k] = J[from][k] + along * (J[to][k] - J[from][k]); at[a][i * 4 + 3] = thick + ARMS }))
    let any = false
    for (let i = 0; i < n; i++) {
      const v = who[i] * 3, x = posed[v], y = posed[v + 1], z = posed[v + 2], h = (x - low[0]) * X + (y - low[1]) * Y + (z - low[2]) * Z, balls = at[i < left ? 0 : 1]
      let a = low[0] + h * X - x, b = low[1] + h * Y - y, c = low[2] + h * Z - z, deep = 0
      const l = Math.sqrt(a * a + b * b + c * c) || 1
      way[i * 3] = a /= l; way[i * 3 + 1] = b /= l; way[i * 3 + 2] = c /= l
      for (let k = 0; k < balls.length; k += 4) {
        const p = x - balls[k], q = y - balls[k + 1], s = z - balls[k + 2], r = balls[k + 3], inward = p * a + q * b + s * c, side = r * r - (p * p + q * q + s * s - inward * inward)
        // cloth further out than the whole arm is another matter
        if (side > 0 && inward > -2 * r) deep = Math.max(deep, Math.sqrt(side) - inward)
      }
      need[i] = push[i] = deep * much[who[i]]
      any ||= deep > 0
    }
    if (!any) return
    for (let round = 0; round < 3 * ROUNDS; round++) {
      for (let i = 0; i < n; i++) { const many = start[i + 1] - start[i], s = spread(i); next[i] = round < 2 * ROUNDS ? Math.max(need[i], many ? s / many - 0.0006 : 0) : (s + push[i]) / (many + 1) }
      ;[push, next] = [next, push]
    }
    for (let i = 0; i < n; i++) {
      const v = who[i], o = v * 3, w = i * 3, nears = -(way[w] * out[o] + way[w + 1] * out[o + 1] + way[w + 2] * out[o + 2])
      can[i] = push[i] || need[i] ? Math.max(0, room(v) - least[v]) / Math.max(0.3, nears) : 0
      push[i] = push[i] || need[i] ? Math.min(can[i], most[v] * Math.tanh(Math.max(push[i], need[i] - 0.002) / most[v])) : 0
    }
    // where it has to stop the cloth beside it stops as well, not in a step
    for (let round = 0; round < ROUNDS / 2; round++) {
      for (let i = 0; i < n; i++) next[i] = Math.min(can[i], (spread(i) + push[i]) / (start[i + 1] - start[i] + 1))
      ;[push, next] = [next, push]
    }
    for (let i = 0; i < n; i++) if (push[i]) for (let k = 0, v = who[i]; k < 3; k++) posed[v * 3 + k] += push[i] * much[v] * way[i * 3 + k]
  }
}

/** What lies over another garment gives way to it by `share`, level with the trunk, where the one beneath is drawn, and comes down on it by `lie`; `tell` is how much each point takes its neighbours along. */
export function* clear(over: Garment, below: Garment, worn: Uint32Array, covers: (v: number) => boolean): Generator<void, (top: Float32Array, low: Float32Array, down: Vec3, share: (v: number) => number, lie: (v: number) => number, tell: (v: number) => number, pelvis?: Vec3) => void> {
  const n = over.outer, P = over.positions, Q = below.positions, outer = over.indices.slice(0, over.outerIndices), drawn = [...new Set(worn)].filter((o) => o < below.outer), who: number[] = [], near: number[] = [], far = new Float64Array(NEAR), found = new Uint32Array(NEAR)
  for (let v = 0; v < n; v++) {
    if (!covers(v)) continue
    yield
    // the nearest ones, kept in order as they are found
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]
    far.fill(Infinity)
    for (const o of drawn) {
      // a thigh that comes up brings what lay lower, and a shirt that is drawn up meets what lay higher
      const under = y - Q[o * 3 + 1], d = (x - Q[o * 3]) ** 2 + (under > 0 ? 0.15 * under : Math.min(0, under + 0.08)) ** 2 + (z - Q[o * 3 + 2]) ** 2
      if (d >= far[NEAR - 1]) continue
      let k = NEAR - 1
      for (; k && far[k - 1] > d; k--) (far[k] = far[k - 1]), (found[k] = found[k - 1])
      far[k] = d
      found[k] = o * 3
    }
    if (far[0] > 0.12 ** 2) continue
    who.push(v)
    near.push(...found)
  }
  const place = new Int32Array(n).fill(-1); who.forEach((v, i) => (place[v] = i))
  const kin = who.map(() => new Set<number>())
  outer.forEach((a, i) => { const b = outer[i % 3 === 2 ? i - 2 : i + 1]; if (place[a] >= 0 && place[b] >= 0) (kin[place[a]].add(place[b]), kin[place[b]].add(place[a])) })
  const beside = kin.map((s) => [...s]), need = new Float32Array(who.length), weight = need.slice()
  let push = new Float32Array(who.length), next = push.slice()
  let way = new Float32Array(who.length * 3), turned = way.slice()
  return (top, low, down, share, lie, tell, pelvis) => {
    const face = vertexNormals(top.subarray(0, n * 3), outer), l = Math.hypot(...down)
    who.forEach((v, i) => {
      // When the front hem turns under, its projected normal can reverse.
      // Keep the push facing out from the trunk as the shirt gathers.
      const at = v * 3
      if (pelvis) {
        const w = 12 * smooth(-0.01, 0.06, P[at + 2])
        for (let k = 0; k < 3; k++) face[at + k] += w * (top[at + k] - pelvis[k])
      }
      const fall = (face[at] * down[0] + face[at + 1] * down[1] + face[at + 2] * down[2]) / (l * l)
      for (let k = 0; k < 3; k++) way[i * 3 + k] = face[at + k] - fall * down[k]
    })
    // neighbours give way side by side and never cross
    for (let round = 0; round < ROUNDS; round++) {
      beside.forEach((list, i) => {
        const at = i * 3
        let x = way[at], y = way[at + 1], z = way[at + 2]
        for (const j of list) { x += way[j * 3]; y += way[j * 3 + 1]; z += way[j * 3 + 2] }
        const far = Math.sqrt(x * x + y * y + z * z) || 1
        turned[at] = x / far; turned[at + 1] = y / far; turned[at + 2] = z / far
      })
      ;[way, turned] = [turned, way]
    }
    who.forEach((v, i) => {
      const x = top[v * 3], y = top[v * 3 + 1], z = top[v * 3 + 2], a = way[i * 3], b = way[i * 3 + 1], c = way[i * 3 + 2]
      const rests = lie(v), room = 0.02 - 0.011 * rests ** 3, slope = 0.8 + 0.3 * rests
      let most = -LYING * rests
      for (let k = i * NEAR; k < (i + 1) * NEAR; k++) {
        const o = near[k], dx = low[o] - x, dy = low[o + 1] - y, dz = low[o + 2] - z, up = dx * a + dy * b + dz * c, aside = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - up * up))
        // what lies further to the side matters less
        most = Math.max(most, Math.min(0.15, up + room) - slope * Math.max(0, aside - 0.02))
      }
      need[i] = push[i] = most > 0 ? most * tell(v) : most
      weight[i] = WEIGHT * rests
    })
    for (let round = 0; round < SPREAD; round++) {
      beside.forEach((list, i) => { let s = 0; for (const j of list) s += push[j]; next[i] = Math.max(need[i], (list.length ? s / list.length : 0) - weight[i]) })
      ;[push, next] = [next, push]
    }
    // eased, or the cloth would break in a line where the one beneath begins
    for (let round = 0; round < 2 * ROUNDS; round++) {
      beside.forEach((list, i) => { let s = push[i]; for (const j of list) s += push[j]; next[i] = s / (list.length + 1) })
      ;[push, next] = [next, push]
    }
    // but where it lies on what is beneath, never into that
    for (let i = 0; i < push.length; i++) push[i] = Math.max(push[i], need[i] - 0.003 - 0.03 * Math.max(0, 1 - (4 * weight[i]) / WEIGHT))
    who.forEach((v, i) => { const much = share(v); for (let k = 0; k < 3; k++) top[v * 3 + k] += much * push[i] * way[i * 3 + k] })
  }
}

/** Hems that come down on something solid, as trousers on a shoe, lie on it: `solid` are vertices of the body, `who` those of the garment. */
export function resting(g: Garment, who: number[], solid: number[]): (posed: Float32Array, skin: Float32Array, normals: Float32Array) => void {
  const place = new Map(who.map((v, i) => [v, i])), kin = who.map(() => new Set<number>()), tris = g.indices.subarray(0, g.outerIndices)
  tris.forEach((a, i) => { const x = place.get(a), y = place.get(tris[i % 3 === 2 ? i - 2 : i + 1]); if (x !== undefined && y !== undefined) (kin[x].add(y), kin[y].add(x)) })
  const start = new Uint32Array(who.length + 1), beside = Uint32Array.from(kin.flatMap((s, i) => ((start[i + 1] = start[i] + s.size), [...s].map((j) => j * 3)))), need = new Float32Array(who.length * 3), long = new Float32Array(who.length)
  // a long edge of the cloth must clear it between its ends as well
  const P = g.positions, spans = kin.flatMap((s, i) => [...s].filter((j) => i < j).map((j) => [i, j])).filter(([i, j]) => Math.hypot(...[0, 1, 2].map((k) => P[who[i] * 3 + k] - P[who[j] * 3 + k])) > 0.03)
  const spots = [...who.map((_, i) => [i, i, 0]), ...spans.flatMap(([i, j]) => [0.25, 0.5, 0.75].map((t) => [i, j, t]))]
  let push = need.slice(), next = need.slice()
  return (posed, skin, normals) => {
    let any = false
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]
    for (const s of solid) for (let k = 0; k < 3; k++) { const c = skin[s * 3 + k]; if (c < low[k] + CLOSE) low[k] = c - CLOSE; if (c > high[k] - CLOSE) high[k] = c + CLOSE }
    need.fill(0)
    long.fill(0)
    for (const [i, j, t] of spots) {
      const a = who[i] * 3, b = who[j] * 3, x = posed[a] + t * (posed[b] - posed[a]), y = posed[a + 1] + t * (posed[b + 1] - posed[a + 1]), z = posed[a + 2] + t * (posed[b + 2] - posed[a + 2])
      let best = CLOSE ** 2, near = -1
      if (x > low[0] && x < high[0] && y > low[1] && y < high[1] && z > low[2] && z < high[2]) for (const s of solid) { const d = (x - skin[s * 3]) ** 2 + (y - skin[s * 3 + 1]) ** 2 + (z - skin[s * 3 + 2]) ** 2; if (d < best) (best = d), (near = s * 3) }
      const short = near < 0 ? 0 : 0.01 - (x - skin[near]) * normals[near] - (y - skin[near + 1]) * normals[near + 1] - (z - skin[near + 2]) * normals[near + 2]
      if (short <= 0) continue
      any = true
      for (const e of [i, j]) if (short > long[e]) {
        long[e] = short
        for (let k = 0; k < 3; k++) need[e * 3 + k] = short * normals[near + k]
      }
    }
    push.set(need)
    if (!any) return
    for (let round = 0; round < 3 * ROUNDS; round++) {
      for (let i = 0; i < who.length; i++) {
        const at = i * 3, many = start[i + 1] - start[i], l = long[i]
        let x = 0, y = 0, z = 0
        for (let j = start[i]; j < start[i + 1]; j++) { const o = beside[j]; x += push[o]; y += push[o + 1]; z += push[o + 2] }
        x /= many; y /= many; z /= many
        // no less than it needs itself
        const short = l ? Math.max(0, l - (x * need[at] + y * need[at + 1] + z * need[at + 2]) / l) / l : 0
        next[at] = x + short * need[at]; next[at + 1] = y + short * need[at + 1]; next[at + 2] = z + short * need[at + 2]
      }
      ;[push, next] = [next, push]
    }
    who.forEach((v, i) => { for (let k = 0; k < 3; k++) posed[v * 3 + k] += push[i * 3 + k] })
  }
}

/** Draws cloth up along itself by `by` metres at each vertex, as a hem that gives way to the lap. */
export function* gathered(g: Garment, by: Float32Array): Generator<void, (posed: Float32Array, share: (v: number) => number) => void> {
  const P = g.positions, moved = [...by.keys()].filter((v) => by[v] > 0.001), tris = g.indices.subarray(0, g.outerIndices)
  const REACH = 0.09, level = (y: number) => Math.floor(y / REACH), levels = new Map<number, number[]>()
  for (let t = 0; t < tris.length; t += 3) { const l = level(P[tris[t] * 3 + 1]), row = levels.get(l); row ? row.push(t) : levels.set(l, [t]) }
  const onto: Anchor[] = []
  for (const v of moved) {
    yield
    const at = [P[v * 3], P[v * 3 + 1] + by[v], P[v * 3 + 2]], l = level(at[1])
    let best = Infinity, found: Anchor = []
    for (let k = l - 1; k <= l + 1; k++) for (const t of levels.get(k) ?? []) {
      const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3
      if (Math.abs(P[a] - at[0]) + Math.abs(P[a + 1] - at[1]) + Math.abs(P[a + 2] - at[2]) > REACH) continue
      const u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), w = [0, 1, 2].map((k) => P[c + k] - P[a + k]), e = [0, 1, 2].map((k) => at[k] - P[a + k]), dot = (p: number[], q: number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
      const uu = dot(u, u), ww = dot(w, w), uw = dot(u, w), D = uu * ww - uw * uw || 1e-14, s = (ww * dot(e, u) - uw * dot(e, w)) / D, r = (uu * dot(e, w) - uw * dot(e, u)) / D
      const cost = Math.hypot(...e.map((c, k) => c - s * u[k] - r * w[k])) + Math.max(0, -s, -r, s + r - 1)
      if (cost < best) (best = cost), (found = [[a / 3, 1 - s - r], [b / 3, s], [c / 3, r]])
    }
    onto.push(found.length ? found : [[v, 1]])
  }
  yield
  const from = flat(onto), to = new Float32Array(moved.length * 3)
  return (posed, share) => {
    gather(from, posed, to)
    moved.forEach((v, i) => { const s = share(v); if (s) for (let k = 0; k < 3; k++) posed[v * 3 + k] += s * (to[i * 3 + k] - posed[v * 3 + k]) })
  }
}

/** Spreads along the cloth how each vertex moved against the bone it hangs from, by `much` at each, so that a hem stays one soft line. */
export function hung(g: Garment, much: Float32Array, rounds: number): (posed: Float32Array, matrix: Float64Array, share?: number) => void {
  const P = g.positions, moved = [...much.keys()].filter((v) => much[v] > 0.01), place = new Map(moved.map((v, i) => [v, i])), kin = moved.map(() => new Set<number>()), tris = g.indices.subarray(0, g.outerIndices)
  tris.forEach((a, i) => { const b = tris[i % 3 === 2 ? i - 2 : i + 1]; kin[place.get(a)!]?.add(b); kin[place.get(b)!]?.add(a) })
  // those that stay put come after those that move
  const all = [...new Set([...moved, ...kin.flatMap((near) => [...near])])], index = new Map(all.map((v, i) => [v, i])), start = new Uint32Array(moved.length + 1), beside = Uint32Array.from(kin.flatMap((near, i) => ((start[i + 1] = start[i] + near.size), [...near].map((v) => index.get(v)! * 3))))
  let by = new Float32Array(all.length * 3), next = by.slice()
  return (posed, m, share = 1) => {
    if (!share) return
    all.forEach((v, i) => { for (let k = 0; k < 3; k++) by[i * 3 + k] = posed[v * 3 + k] - (m[k * 4] * P[v * 3] + m[k * 4 + 1] * P[v * 3 + 1] + m[k * 4 + 2] * P[v * 3 + 2] + m[k * 4 + 3]) })
    const was = by.slice()
    next.set(by)
    for (let round = 0; round < rounds; round++) {
      for (let i = 0; i < moved.length; i++) {
        const at = i * 3, from = start[i], to = start[i + 1], w = share * much[moved[i]], each = w / (to - from)
        let x = 0, y = 0, z = 0
        for (let j = from; j < to; j++) { const o = beside[j]; x += by[o]; y += by[o + 1]; z += by[o + 2] }
        next[at] = (1 - w) * by[at] + each * x; next[at + 1] = (1 - w) * by[at + 1] + each * y; next[at + 2] = (1 - w) * by[at + 2] + each * z
      }
      ;[by, next] = [next, by]
    }
    moved.forEach((v, i) => { for (let k = 0; k < 3; k++) posed[v * 3 + k] += by[i * 3 + k] - was[i * 3 + k] })
  }
}

/** Pulls cloth flat between its neighbours, by `much` at each vertex. */
export function taut(g: Garment, much: Float32Array, rounds: number): (posed: Float32Array, share: number) => void {
  const moved = [...much.keys()].filter((v) => much[v] > 0.01), place = new Map(moved.map((v, i) => [v, i])), kin = moved.map(() => new Set<number>()), tris = g.indices.subarray(0, g.outerIndices)
  tris.forEach((a, i) => { const b = tris[i % 3 === 2 ? i - 2 : i + 1]; kin[place.get(a)!]?.add(b * 3); kin[place.get(b)!]?.add(a * 3) })
  const near = kin.map((own) => Uint32Array.from(own))
  return (posed, share) => {
    if (share) for (let round = 0; round < rounds; round++) near.forEach((own, i) => {
      const v = moved[i] * 3, by = share * much[moved[i]]
      for (let k = 0; k < 3; k++) { let sum = 0; for (const o of own) sum += posed[o + k]; posed[v + k] += by * (sum / own.length - posed[v + k]) }
    })
  }
}

function angle(from: Vec3, to: Vec3, down: Vec3): number {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], l = Math.hypot(...d) * Math.hypot(...down)
  return Math.acos(Math.max(-1, Math.min(1, (d[0] * down[0] + d[1] * down[1] + d[2] * down[2]) / l)))
}

/** In a deep bend of the hip, beyond any walk, a shirt lies down on the seat: 0 up to 45 degrees, 1 from 90. */
export function bent(hip: Vec3, knee: Vec3, down: Vec3): number {
  return smooth(Math.PI / 4, Math.PI / 2, angle(hip, knee, down))
}

/** A rising thigh draws up the front. With lap support, start gathering the hem before the waist folds over it. */
export function raised(hip: Vec3, knee: Vec3, down: Vec3, supported: boolean): number {
  const rise = angle(hip, knee, down)
  return supported ? smooth(0.22, 1.45, rise) : smooth(0.52, 1.31, rise)
}

/** A calf that comes up against the thigh takes the back of a short leg with it: 0 up to 75 degrees, 1 from 120. */
export function flexed(hip: Vec3, knee: Vec3, ankle: Vec3): number {
  return smooth(1.3, 2.1, angle(knee, ankle, [knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]]))
}

/** An arm lifted beyond the shoulder takes the cloth along: 0 up to 80 degrees from hanging, 1 from 165. */
export function lifted(shoulder: Vec3, elbow: Vec3, down: Vec3): number {
  return smooth(1.4, 2.88, angle(shoulder, elbow, down))
}

/** How much a point of the shirt at depth `z` rides up with the lap: all in front, less and less round the side to the back. */
export const onLap = (z: number) => { const t = Math.min(1, Math.max(0, (z + 0.16) / 0.25)); return 0.7 * t + 0.3 * t * t * (3 - 2 * t) }

/** Triangles of the garment beneath that lie well inside the hem of the one above, which rises with the arms and, in front, on the lap. */
export function tucked(below: Garment, hem: number): Uint8Array {
  const P = below.positions
  return Uint8Array.from({ length: below.indices.length / 3 }, (_, t) => +[0, 1, 2].every((k) => { const v = below.indices[t * 3 + k] * 3; return P[v + 1] > hem + 0.08 + 0.12 * smooth(-0.13, 0.02, P[v + 2]) }))
}
