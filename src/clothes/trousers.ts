/** Trousers, or shorts when they end above the knee: a curtain round the hips, and one round each leg. */
import { BONES } from '../body/skeleton.ts'
import type { Vec3 } from '../person/vec.ts'
import { cut, largest, refine, rings, whole, type Anchor, type Pattern } from './cut.ts'
import { ARM, at, curtain, dots, HEM, LEG, NY, read, sew, shareOf, smooth, turnOf, under, type Body, type Garment } from './drape.ts'

/** `middle` runs from the front of the waist between the legs to the back of it, `long` tells how far along it each point lies, `side` which leg each vertex goes with. */
export interface Trousers { pattern: Pattern; waist: number[]; legs: number[][]; middle: number[]; long: number[]; side: Int8Array }

/** Height and depth of the lowest skin between the legs. */
const crotch = ({ joined: { positions: p }, rest }: Body) => {
  const hip = rest[at('thigh_l')][1]
  let low = hip, z = 0
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 0.006 && p[i + 1] > hip - 0.25 && p[i + 1] < low) (low = p[i + 1]), (z = p[i + 2])
  return { low, z }
}

/** `length` 1 rests on the shoe once it hangs, 0 at the knee. */
export function trouserPattern(body: Body, length = 1): Trousers {
  const { joined, rest } = body, p = joined.positions, arm = shareOf(joined, ARM), hip = rest[at('thigh_l')][1], knee = rest[at('calf_l')][1], ankle = rest[at('foot_l')][1]
  const place = (a: Anchor, k: number) => a.reduce((s, [v, w]) => s + w * p[v * 3 + k], 0)
  const end = length ? knee + (ankle + 0.03 - knee) * length : knee + 0.06, top = hip + 0.09
  let m = whole(joined.indices, (a, b, c) => [a, b, c].every((v) => arm[v] < 0.1 && p[v * 3 + 1] > end - 0.08 && p[v * 3 + 1] < top + 0.08))
  // the cloth turns sharply between the legs
  const { low } = crotch(body), inside = (a: Anchor) => Math.abs(place(a, 0)) < 0.1 && place(a, 1) > low - 0.13 && place(a, 1) < low + 0.13
  m = refine(m, (a, b) => inside(a) && inside(b) && Math.hypot(...[0, 1, 2].map((k) => place(a, k) - place(b, k))) > 0.012)
  m = largest(cut(cut(m, (a) => top - place(a, 1)), (a) => place(a, 1) - end))
  const height = (ring: number[]) => ring.reduce((s, v) => s + place(m.anchors[v], 1), 0) / ring.length
  const open = rings(m.corners).sort((a, b) => height(b) - height(a))
  return { pattern: m, waist: open[0], legs: open.slice(1, 3), ...halved(m, open[0], m.anchors.map((a) => [0, 1, 2].map((k) => place(a, k)) as Vec3)) }
}

/** The line in the middle that parts the cloth in two, as short as it goes. */
function halved({ corners }: Pattern, waist: number[], at: Vec3[]): Pick<Trousers, 'middle' | 'long' | 'side'> {
  const near = beside(corners, at.length), inner = waist.slice().sort((a, b) => Math.abs(at[a][0]) - Math.abs(at[b][0])).slice(0, 2).sort((a, b) => at[b][2] - at[a][2])
  const far = new Float64Array(at.length).fill(Infinity), from = new Int32Array(at.length).fill(-1), open = new Set([inner[0]])
  const apart = (a: number, b: number) => Math.hypot(...[0, 1, 2].map((k) => at[a][k] - at[b][k]))
  far[inner[0]] = 0
  while (open.size) {
    const v = [...open].reduce((a, b) => (far[b] < far[a] ? b : a))
    open.delete(v)
    for (const o of near[v]) { const d = far[v] + apart(v, o) * (1 + 1000 * (Math.abs(at[v][0]) + Math.abs(at[o][0]))); if (d < far[o]) (far[o] = d), (from[o] = v), open.add(o) }
  }
  const middle = [inner[1]], long = [0], side = new Int8Array(at.length)
  while (from[middle[0]] >= 0) middle.unshift(from[middle[0]])
  for (let i = 1; i < middle.length; i++) long.push(long[i - 1] + apart(middle[i - 1], middle[i]))
  const line = new Set(middle), next = [at.reduce((best, p, v) => (p[0] > at[best][0] ? v : best), 0)]
  side.fill(-1)
  for (const v of middle) side[v] = 0
  for (let v = next.pop(); v !== undefined; v = next.pop()) { side[v] = 1; for (const o of near[v]) if (side[o] < 0 && !line.has(o)) next.push(o) }
  return { middle, long, side }
}
const beside = (corners: number[], n: number) => {
  const near: Set<number>[] = Array.from({ length: n }, () => new Set())
  corners.forEach((a, i) => { const b = corners[i % 3 === 2 ? i - 2 : i + 1]; near[a].add(b); near[b].add(a) })
  return near
}

/** Turns the edges between two triangles that would be stouter with the other one of their four corners joined. */
function turned(corners: number[], p: Float32Array, side: Float32Array, may: (v: number) => boolean) {
  const from = (a: number, b: number) => [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), dot = (u: number[], w: number[]) => u[0] * w[0] + u[1] * w[1] + u[2] * w[2]
  const angle = (at: number, a: number, b: number) => { const u = from(at, a), w = from(at, b); return Math.acos(Math.max(-1, Math.min(1, dot(u, w) / Math.sqrt(dot(u, u) * dot(w, w) || 1e-20)))) }
  const face = (a: number, b: number, c: number) => { const u = from(a, b), w = from(a, c), m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...m) || 1; return m.map((x) => x / l) }
  for (let pass = 0; pass < 8; pass++) {
    const edges = new Map<string, number>(), done = new Set<number>()
    corners.forEach((a, i) => edges.set(`${a},${corners[i % 3 === 2 ? i - 2 : i + 1]}`, i))
    for (const [name, i] of edges) {
      const [a, b] = name.split(',').map(Number), j = edges.get(`${b},${a}`), t = (i / 3) | 0, u = j === undefined ? t : (j / 3) | 0
      if (j === undefined || a > b || done.has(t) || done.has(u)) continue
      const c = corners[t * 3 + ((i + 2) % 3)], d = corners[u * 3 + ((j + 2) % 3)]
      // never across the seam in the middle
      if (![a, b, c, d].every(may) || (!side[a] && !side[b]) || side[c] * side[d] < 0 || edges.has(`${c},${d}`) || edges.has(`${d},${c}`) || angle(c, a, b) + angle(d, a, b) < Math.PI + 0.05) continue
      const one = face(a, d, c), two = face(d, b, c), was = face(a, b, c)
      if (dot(one, two) < 0.5 || dot(one, was) < 0.3) continue
      corners.splice(t * 3, 3, a, d, c)
      corners.splice(u * 3, 3, d, b, c)
      done.add(t).add(u)
    }
  }
}

/** a narrow one, that bends over the shoe with the cloth */
const CUFF: typeof HEM = [...HEM.slice(0, -1), [-0.012, 0.0075]]
/** how far the hem falls below the ankle it was cut at: onto the instep in front, further at the heel */
const FALL = { front: 0.037, heel: 0.045 }

/** The hips let go of the cloth towards the knee: it comes in by a fifth of the way down at most, snug cloth by more. */
const SLOPE = { easy: 0.15, snug: 0.38 }

/** Where the thighs touch the cloth between the legs is round, by this over the square of the depth: a flat side would end in ridges, that show when the legs part. */
const ROUND = 3.5
/** Over how much the hips become a leg, from the fork down: over less the thigh turns in so far that it lies in its own shade. */
const PASSAGE = 0.35
/** How far below the fork a leg still goes a little with the other: over a short way the thigh that swings would dent the cloth. */
const EASE = { easy: 0.34, snug: 0.09 }

/** How much two vertices have to do with each other, 0 to 1. */
export type Tie = (a: number, b: number) => number
/** `fly` is 1 where both legs meet, which moves as one piece; `leg` tells the left one, 1, from the right one, -1, and `fork` how high they part. */
export type Legs = Garment & { fly: Float32Array<ArrayBuffer>; leg: Int8Array; fork: number }
/** Below the fork no leg minds the other. */
export const tied = ({ positions: p, leg, fork }: Legs): Tie => (a, b) => (leg[a] * leg[b] < 0 ? smooth(fork - 0.03, fork + 0.01, Math.min(p[a * 3 + 1], p[b * 3 + 1])) : 1)

/** The lower of two distances, rounded over `k` where they meet. */
const union = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / (k || 1); return Math.min(a, b) - (h * h * k) / 4 }

/** `drop` is how far below the skin the legs part, `front` and `seat` how much higher the seam between them starts there. */
const FORK = { drop: 0.03, front: 0.035, seat: 0.045 }

export function drapeTrousers(plan: Trousers, body: Body, snug = false): Legs {
  const { joined, rest } = body, { anchors } = plan.pattern, n = anchors.length, p = joined.positions, armOf = shareOf(joined, ARM), legOf = shareOf(joined, LEG)
  const { skin, normal } = under(plan.pattern, joined)
  // where thighs touch further down that is not the end of the trunk
  const hip = rest[at('thigh_l')], deepest = plan.middle.reduce((a, b) => (skin[b * 3 + 1] < skin[a * 3 + 1] ? b : a)) * 3, fork = skin[deepest + 1], deep = skin[deepest + 2], axis = hip[0]
  const slope = snug ? SLOPE.snug : SLOPE.easy, lowest = plan.legs.reduce((s, ring) => s + ring.reduce((t, v) => t + skin[v * 3 + 1], 0) / ring.length, 0) / plan.legs.length
  const goal = new Float32Array(n * 3), hold = new Float32Array(n), side = Float32Array.from(plan.side)

  let zc = 0, many = 0
  for (let v = 0; v < armOf.length; v++) if (armOf[v] < 0.1 && Math.abs(p[v * 3 + 1] - hip[1]) < 0.08) (zc += p[v * 3 + 2]), many++
  zc /= many
  const middle = Math.max(zc - 0.02, Math.min(zc + 0.02, deep))
  const y0 = fork - 0.16, y1 = hip[1] + 0.16, dy = (y1 - y0) / (NY - 1)
  const hips = curtain(dots(joined, (v) => armOf[v] < 0.1 && p[v * 3 + 1] > y0 - 0.05 && p[v * 3 + 1] < y1 + 0.05, (x, y, z) => [turnOf(x, z - zc), (y - y0) / dy, Math.hypot(x, z - zc)]), () => 0.007, 0.08, dy)
  // one leg, from the fork down; the other is its mirror. The outer side is close, where the hands pass
  const t0 = lowest - 0.01, t1 = fork + 0.01, dt = (t1 - t0) / (NY - 1)
  const leg = curtain(dots(joined, (v) => legOf[v] > 0.3 && p[v * 3] > 0 && p[v * 3 + 1] > t0 - 0.05 && p[v * 3 + 1] < t1 + 0.05, (x, y, z) => [turnOf(x - axis, z), (y - t0) / dt, Math.hypot(x - axis, z)]), (turn) => 0.01 - 0.004 * Math.max(0, Math.sin(turn * 2 * Math.PI)), 0.05, dt)
  // one surface: what hangs from the hips, with a floor that curves up in front and behind, melts into the two legs
  const low = fork - FORK.drop
  const ahead = read(hips, 0, (fork - y0) / dy) + zc - middle, behind = read(hips, 0.5, (fork - y0) / dy) - zc + middle
  const floor = (x: number, z: number) => { const half = z > middle ? ahead : behind; return low + (z > middle ? FORK.front : FORK.seat) * Math.min(1.5, Math.abs(z - middle) / half) ** 2.2 - 1.6 * Math.max(0, Math.abs(x) - 0.004) }
  const calm = (turn: number, level: number) => (read(leg, turn, level - 3) + read(leg, turn, level) + read(leg, turn, level + 3)) / 3
  // starts without a kink
  const late = (d: number) => (d > 0 ? (slope * d * d) / (d + 0.1) : 0)
  const away = (x: number, y: number, z: number, s: number) => {
    const hung = -union(-(Math.hypot(x, z - zc) - read(hips, turnOf(x, z - zc), (y - y0) / dy) + late(fork + 0.1 - y)), y - floor(x, z), 0.05), a = (s || 1) * x - axis
    const fallen = -union(-(Math.hypot(a, z) - calm(turnOf(a, z), (y - t0) / dt) + Math.max(0, y - fork) * 0.3 * smooth(0.02, axis, Math.abs(x))), (s || 1) * x - 0.0015 - ROUND * z * z * smooth(low, low - PASSAGE, y) + Math.max(0, y - low), 0.04 + (snug ? 0 : 0.06) * smooth(low, low - PASSAGE, y))
    return union(hung, fallen, 0.08)
  }
  const corners = plan.pattern.corners.slice()
  let near = beside(corners, n)
  // each point of an edge and the two beside it
  const rim = new Map([plan.waist, ...plan.legs].flatMap((ring) => ring.map((v, i) => [v, [ring.at(i - 1)!, ring[(i + 1) % ring.length]]] as const)))
  for (let i = 0; i < n; i++) {
    const [x, y] = skin.subarray(i * 3), apart = Math.max(smooth(0.06, 0.14, Math.abs(x)), smooth(low - 0.12, low - 0.22, y))
    for (let k = 0; k < 3; k++) goal[i * 3 + k] = skin[i * 3 + k] + normal[i * 3 + k] * 0.007
    // between the legs the cloth knows nothing of the skin
    hold[i] = 0.3 * apart
  }
  // the seam in the middle hangs down to the fork, however high the thighs that touch let the skin go
  const high = goal[plan.middle[0] * 3 + 1], line: Vec3[] = [], length = [0], STEPS = 200
  for (let i = 0; i <= STEPS; i++) {
    const turn = (i / STEPS) * Math.PI, dy = -Math.sin(turn), dz = Math.cos(turn)
    let a = 0, b = 0.6
    for (let k = 0; k < 20; k++) { const r = (a + b) / 2; if (away(0, high + r * dy, middle + r * dz, 0) < 0) a = r; else b = r }
    line.push([0, high + a * dy, middle + a * dz])
    if (i) length.push(length[i - 1] + Math.hypot(...[1, 2].map((k) => line[i][k] - line[i - 1][k])))
  }
  const own = plan.long.at(-1)!, more = length[STEPS] - own, seam = new Set(plan.middle)
  plan.middle.forEach((v, i) => {
    const to = plan.long[i] + more * smooth(0, own, plan.long[i]), k = Math.min(STEPS, Math.max(1, length.findIndex((l) => l >= to))), t = (to - length[k - 1]) / (length[k] - length[k - 1])
    for (let c = 0; c < 3; c++) goal[v * 3 + c] = line[k - 1][c] + t * (line[k][c] - line[k - 1][c])
  })
  const first = goal.slice(), e = 0.002, FREE = 150
  // taut between what holds it, which smooths out the folds of the skin; then onto the surface
  for (let round = 0; round < FREE + 40; round++) {
    if (round === FREE + 10 || round === FREE + 25) {
      turned(corners, goal, side, (v) => !rim.has(v))
      near = beside(corners, n)
    }
    for (let i = 0; i < n; i++) {
      if (seam.has(i)) continue
      const v = i * 3, edge = rim.get(i), own = round < FREE && !edge ? hold[i] : 0, s = side[i]
      // the further a neighbour the more it pulls, which spreads them evenly
      let all = 0, x = 0, y = 0, z = 0
      for (const j of edge ?? near[i]) { const o = j * 3, w = (goal[o] - goal[v]) ** 2 + (goal[o + 1] - goal[v + 1]) ** 2 + (goal[o + 2] - goal[v + 2]) ** 2 + 1e-8; all += w; x += w * goal[o]; y += w * goal[o + 1]; z += w * goal[o + 2] }
      const to = [x / all, edge ? goal[v + 1] : y / all, z / all]
      for (let k = 0; k < 3; k++) goal[v + k] = own * first[v + k] + (1 - own) * (goal[v + k] + to[k]) / 2
      if (edge || round >= FREE) {
        const [x, y, z] = goal.subarray(v, v + 3), f = away(x, y, z, s), gx = (away(x + e, y, z, s) - f) / e, gy = edge ? 0 : (away(x, y + e, z, s) - f) / e, gz = (away(x, y, z + e, s) - f) / e, l = Math.max(0.3, gx * gx + gy * gy + gz * gz)
        const go = Math.max(-0.02, Math.min(0.02, f)) / l
        goal[v] -= go * gx; goal[v + 1] -= go * gy; goal[v + 2] -= go * gz
      }
    }
  }
  for (let i = 0; i < n; i++) (hold[i] = 1), (side[i] = goal[i * 3 + 1] < low - 0.015 ? side[i] : 0)
  for (const v of plan.legs.flat()) goal[v * 3 + 1] = lowest
  // the shin gives the length, so that no single row is stretched
  if (lowest < rest[at('calf_l')][1] - 0.2) for (let i = 0; i < n; i++) {
    const share = Math.max(0, Math.min(1, 1 - (goal[i * 3 + 1] - lowest) / 0.2)), back = smooth(0.03, -0.05, goal[i * 3 + 2] - rest[at('foot_l')][2])
    goal[i * 3 + 1] -= share * share * (FALL.front + (FALL.heel - FALL.front) * back)
  }
  // A short hem has to go around the whole thigh, even where the two touch at rest.
  if (lowest > rest[at('calf_l')][1]) for (let i = 0; i < n; i++) {
    const mix = smooth(lowest + 0.13, lowest + 0.025, skin[i * 3 + 1])
    const fall = smooth(lowest + 0.16, lowest, skin[i * 3 + 1])
    const outside = smooth(0.01, 0.075, Math.abs(skin[i * 3]) - axis)
    for (const k of [0, 2]) {
      const a = i * 3 + k
      goal[a] += mix * (skin[a] + normal[a] * (0.015 + fall * (k === 0 ? 0.022 * outside : 0.009)) - goal[a])
    }
  }
  const sewn = sew({ ...plan.pattern, corners }, body, goal, hold, skin, normal, [{ ring: plan.waist, rows: HEM }, ...plan.legs.map((ring) => ({ ring, rows: CUFF, seamed: true }))], new Uint8Array(n), (b) => b, side, [], undefined, lowest > rest[at('calf_l')][1])
  // On touching thighs some triangles straddle the cut line. Remove only those
  // centred inside the leg opening, before the two panels press against one another.
  if (lowest > rest[at('calf_l')][1]) {
    for (let t = 0; t < sewn.hidden.length; t++) {
      if (sewn.hidden[t]) continue
      const a = joined.indices[t * 3] * 3, b = joined.indices[t * 3 + 1] * 3, c = joined.indices[t * 3 + 2] * 3
      if (Math.max(Math.abs(p[a]), Math.abs(p[b]), Math.abs(p[c])) > 0.055) continue
      const y = (p[a + 1] + p[b + 1] + p[c + 1]) / 3
      const inside = Math.min(Math.abs(p[a]), Math.abs(p[b]), Math.abs(p[c])) < 0.022
      if (y > lowest - (inside ? 0.014 : 0.002) && y < low && Math.max(p[a + 1], p[b + 1], p[c + 1]) > lowest - 0.002) sewn.hidden[t] = 1
    }
  }
  const fly = new Float32Array(n).map((_, v) => smooth(0.13, 0.05, Math.abs(goal[v * 3])) * smooth(low - (snug || lowest > rest[at('calf_l')][1] ? EASE.snug : EASE.easy), low + 0.02, goal[v * 3 + 1]))
  const legs = { ...sewn, fly, leg: plan.side, fork: low }
  shared(legs, fly, tied(legs))
  return legs
}

/** The skin goes with one thigh or the other, right up to the middle; cloth between them goes with both, or it would tear apart in a groove as they part. */
function shared({ positions: p, skinIndex, skinWeight }: Garment, much: Float32Array, tie: Tie) {
  const WIDE = 0.05, own = skinIndex.slice(), weight = skinWeight.slice()
  much.forEach((m, v) => {
    if (!m) return
    const sum = new Float32Array(BONES.length)
    let all = 0
    for (let o = 0; o < much.length; o++) {
      const far = (p[o * 3] - p[v * 3]) ** 2 + (p[o * 3 + 1] - p[v * 3 + 1]) ** 2 + (p[o * 3 + 2] - p[v * 3 + 2]) ** 2
      if (far > (2.5 * WIDE) ** 2) continue
      const w = tie(v, o) * Math.exp(-far / WIDE ** 2)
      all += w
      for (let k = o * 4; k < o * 4 + 4; k++) sum[own[k]] += w * weight[k]
    }
    for (let k = v * 4; k < v * 4 + 4; k++) sum[own[k]] += (weight[k] * (1 - m) * all) / m
    const best = [...sum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4), whole = best.reduce((s, [, w]) => s + w, 0)
    best.forEach(([b, w], k) => { skinIndex[v * 4 + k] = b; skinWeight[v * 4 + k] = w / whole })
  })
}
