/** The hair of the far person: one net for every cut, laid on the outline of the strands. Where nothing grows it lies inside the head. */
import type { Vec3 } from '../../src/person/vec.ts'
import type { Near } from './near.ts'
import { BODY } from './near.ts'

const deg = Math.PI / 180
/** Points around the head and from the crown to the hem. The last row turns in under the hem. */
const AROUND = 14, DOWN = 7
/** A tail: how many rings of four points it has. */
const RINGS = 4
const TAIL = 1 + AROUND * DOWN
/** Meters that a point may move out for that. */
const MOST = 0.004
/** Places inside a triangle and on its sides, as shares of its corners. */
const WITHIN = [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]
export const HAIR_POINTS = TAIL + RINGS * 4 + 1

export const hairFaces: number[][] = (() => {
  const out: number[][] = [], at = (r: number, c: number) => 1 + r * AROUND + (c % AROUND)
  for (let c = 0; c < AROUND; c++) out.push([0, at(0, c), at(0, c + 1)])
  for (let r = 0; r + 1 < DOWN; r++) for (let c = 0; c < AROUND; c++) {
    const [a, b, d, e] = [at(r, c), at(r, c + 1), at(r + 1, c + 1), at(r + 1, c)]
    out.push(...(c < AROUND / 2 ? [[a, e, d], [a, d, b]] : [[a, e, b], [b, e, d]]))
  }
  const ring = (r: number, k: number) => TAIL + r * 4 + (k % 4)
  for (let r = 0; r + 1 < RINGS; r++) for (let k = 0; k < 4; k++) out.push([ring(r, k), ring(r + 1, k), ring(r + 1, k + 1)], [ring(r, k), ring(r + 1, k + 1), ring(r, k + 1)])
  for (let k = 0; k < 4; k++) out.push([ring(RINGS - 1, k), TAIL + RINGS * 4, ring(RINGS - 1, k + 1)])
  return out
})()

/** The hair of the simple net: eight columns, with the edge beside the face kept, three rows and half the tail. */
export const simpleHair: number[][] = (() => {
  const out: number[][] = [], rows = [1, 3, 5], columns = [0, 2, 3, 5, 7, 9, 11, 12], n = columns.length, at = (r: number, c: number) => 1 + rows[r] * AROUND + columns[c % n], ring = (r: number, k: number) => TAIL + r * 4 + (k % 4)
  for (let c = 0; c < n; c++) out.push([0, at(0, c), at(0, c + 1)])
  for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c < n; c++) {
    const [a, b, d, e] = [at(r, c), at(r, c + 1), at(r + 1, c + 1), at(r + 1, c)]
    out.push(...(c < n / 2 ? [[a, e, d], [a, d, b]] : [[a, e, b], [b, e, d]]))
  }
  for (let k = 0; k < 4; k++) out.push([ring(0, k), ring(2, k), ring(2, k + 1)], [ring(0, k), ring(2, k + 1), ring(0, k + 1)], [ring(2, k), TAIL + RINGS * 4, ring(2, k + 1)])
  return out
})()
/** How much further out the hair of the simple net stands, for the flat sides that cut its corners. */
const OUT = 1.07
export const wider = (hair: FarHair, { centre }: Skull) => hair.points.map((v, i) => (i % 3 === 1 || !hair.grown[(i / 3) | 0] ? v : centre[i % 3] + (v - centre[i % 3]) * OUT))

export interface Skull { centre: Vec3; radii: Vec3 }
/** The ball that fits the head above the brows. */
export function skullOf({ whole: { head }, bare }: Near): Skull {
  const y = head.landmarks.b1[1]
  let wide = 0, front = -9, back = 9, top = -9
  for (let v = BODY * 3; v < bare.length; v += 3) {
    top = Math.max(top, bare[v + 1])
    // above the ears
    if (bare[v + 1] < y + 0.02) continue
    wide = Math.max(wide, Math.abs(bare[v])); front = Math.max(front, bare[v + 2]); back = Math.min(back, bare[v + 2])
  }
  return { centre: [0, y, (front + back) / 2], radii: [wide, top - y, (front - back) / 2] }
}
/** How far a point stands from the skull, along the line from its center. */
export function standoff({ centre, radii }: Skull, p: ArrayLike<number>): number {
  const d = [0, 1, 2].map((k) => p[k] - centre[k]), far = Math.hypot(...d)
  return far - far / (Math.hypot(...d.map((v, k) => v / radii[k])) || 1)
}

export interface FarHair { points: Float32Array; tone: Float32Array; color: [number, number, number]; share: number; tail: boolean; /** which points stand for hair, not for the lack of it */ grown: Uint8Array; /** the points that turn in under short hair, each with the one at the hem above it */ tucked: [number, number][]; /** whether none of it falls beside the face */ short: boolean }

/** `head` is the far head itself: the hair keeps clear of it where it grows and goes inside where it does not. */
export function layHair(who: Near, skull: Skull, positions: Float32Array, head: number[][], skin: number[]): FarHair {
  const { hair: { spec, parts: { head: r } } } = who, points = new Float32Array(HAIR_POINTS * 3), tone = new Float32Array(HAIR_POINTS).fill(0.8), C = skull.centre
  const inside: Vec3 = [C[0], C[1], C[2]], own = spec.color.map((c, k) => c + (spec.white[k] - c) * spec.grey)
  for (let i = 0; i < HAIR_POINTS; i++) points.set(inside, i * 3)
  const grown = new Uint8Array(HAIR_POINTS)
  if (!r.indices.length) return { points, tone, color: own as FarHair['color'], share: 0, tail: false, grown, tucked: [], short: true }

  // The way down: angles from the crown to level with the brows, then straight down. 1 is level, every further unit 15 cm.
  const FALL = 0.15, places: { turn: number; down: number; far: number; area: number; at: Vec3 }[] = []
  const q = r.positions, behind = spec.tie ? 0.025 : Infinity, tail: { at: Vec3; area: number }[] = []
  for (let i = 0; i + 3 < q.length / 3; i += 2) {
    const o = i * 3, long = Math.hypot(q[o + 6] - q[o], q[o + 7] - q[o + 1], q[o + 8] - q[o + 2])
    if (!long || long > 0.03 || r.hair[(i + 2) * 4 + 3] < r.hair[i * 4 + 3]) continue
    const at = [0, 1, 2].map((k) => (q[o + k] + q[o + 3 + k]) / 2) as Vec3, x = at[0] - C[0], y = at[1] - C[1], z = at[2] - C[2], flat = Math.hypot(x, z), area = 2 * Math.abs(r.hair[i * 4]) * 0.6 * long
    if (z < 0 && standoff(skull, at) > behind) { tail.push({ at, area }); continue }
    places.push(y >= 0 ? { turn: Math.atan2(x, z), down: Math.atan2(flat, y) / (90 * deg), far: Math.hypot(flat, y), area, at } : { turn: Math.atan2(x, z), down: 1 - y / FALL, far: flat, area, at })
  }
  const TURNS = 72, STEP = 0.04, cells = new Map<number, typeof places>(), cell = (turn: number, down: number) => ((Math.floor(turn / (2 * Math.PI) * TURNS) + TURNS * 2) % TURNS) * 1000 + Math.floor(down / STEP)
  for (const p of places) { const k = cell(p.turn, p.down); (cells.get(k) ?? cells.set(k, []).get(k)!).push(p) }
  /** how thick the hair is around a place seen from outside, and how far out it closes */
  const look = (turn: number, down: number) => {
    const near: typeof places = [], wide = down < 0.25 ? 8 : 2
    for (let a = -wide; a <= wide; a++) for (let b = -1; b <= 1; b++) near.push(...(cells.get(cell(turn + (a / TURNS) * 2 * Math.PI, Math.max(0, down + b * STEP))) ?? []))
    if (!near.length) return { cover: 0, far: 0 }
    near.sort((a, b) => b.far - a.far)
    const mean = near.reduce((s, p) => s + p.far, 0) / near.length, across = ((2 * wide + 1) / TURNS) * 2 * Math.PI, room = down < 1 ? mean * mean * across * 3 * STEP * 90 * deg * Math.sin(Math.max(0.12, down * 90 * deg)) : mean * across * 3 * STEP * FALL
    const all = near.reduce((s, p) => s + p.area, 0), goal = Math.min(0.55 * room, all * 0.5)
    let sum = 0
    for (const p of near) if ((sum += p.area) >= goal) return { cover: all / room, far: p.far }
    return { cover: all / room, far: near.at(-1)!.far }
  }
  const covers = Array.from({ length: 60 }, (_, i) => look(((i % 12) / 12) * 2 * Math.PI + 0.1, 0.1 + 0.18 * Math.floor(i / 12)).cover).filter((c) => c > 0.02).sort((a, b) => a - b)
  const usual = covers[covers.length >> 1] ?? 0, enough = Math.min(0.5, 0.35 * usual), share = spec.cut === 'shaved' ? 1 - Math.exp(-1.6 * usual) : 1
  const ray = (turn: number, down: number): { from: Vec3; way: Vec3 } => {
    const a = Math.min(1, down) * 90 * deg, s = Math.sin(a)
    return { from: [C[0], C[1] - Math.max(0, down - 1) * FALL, C[2]], way: [Math.sin(turn) * s, Math.cos(a), Math.cos(turn) * s] }
  }
  const skinAt = (turn: number, down: number) => { const { from, way } = ray(turn, down); return hit(positions, head, from, way) }
  const last = (turn: number) => { let end = 0; for (let down = 0.05; down < 5; down += STEP) if (look(turn, down).cover > enough) end = down; return end }
  /** Where hair that falls beside the face begins; under short hair the corner of the temple, where its edge comes down half the way from the forehead to the ear. */
  const edge = (side: number) => {
    const from = (a: number) => last(side * a * deg), sides = Array.from({ length: 29 }, (_, i) => 15 + i * 3)
    const falls = sides.find((a) => from(a) > 1.6)
    if (falls) return falls
    const front = from(20), low = Math.max(...sides.filter((a) => a < 80).map(from))
    return low - front < 0.15 ? 60 : sides.find((a) => a > 20 && from(a) > (front + low) / 2)!
  }
  const [l, right] = [edge(1), edge(-1)], half = (e: number) => [e * 0.5, e - 3, e + 4, ...[1, 2, 3].map((i) => e + 4 + ((176 - e) * i) / 4)]
  const turns = [0, ...half(l), 180, ...half(right).reverse().map((a) => -a)].map((a) => a * deg), ends = turns.map(last)

  const tucked: FarHair['tucked'] = []
  const set = (i: number, turn: number, down: number, far: number) => { const { from, way } = ray(turn, down); points.set(from.map((v, k) => v + way[k] * far), i * 3) }
  const top = look(0, 0.02), crown = skinAt(0, 0.001)
  set(0, 0, 0, top.cover > enough ? Math.max(top.far, crown + 0.004) : crown - 0.012)
  grown[0] = +(top.cover > enough)
  turns.forEach((turn, c) => {
    const end = ends[c], long = end > 1.7
    for (let row = 0; row < DOWN; row++) {
      const i = 1 + row * AROUND + c, tuck = row === DOWN - 1, down = tuck ? end + (long ? 0 : 0.03) : (end * (row + 1)) / (DOWN - 1)
      if (!end) { set(i, turn, 0.2 + row * 0.1, Math.max(0, skinAt(turn, 0.2 + row * 0.1) - 0.02)); continue }
      const { cover, far } = look(turn, Math.min(down, end)), under = skinAt(turn, down), grows = cover > enough || long || (row > 0 && !!grown[i - AROUND]) // from where it begins down to its edge without a gap
      if (tuck) set(i, turn, down, long ? Math.min(far, Math.max(0.045, under)) * 0.9 : under - 0.004)
      else set(i, turn, down, grows ? Math.max(far, under + 0.004) : under - 0.012)
      grown[i] = +(tuck || grows)
      if (tuck && !long) tucked.push([i, i - AROUND])
      // the locks lie light and dark side by side, darker towards the hem and under it
      tone[i] = (tuck ? 0.45 : 0.92 - 0.22 * (row / DOWN)) * (1 + 0.1 * Math.sin(c * 2.4 + row * 0.9))
    }
  })

  // Flat triangles between far points cut into a round head: they move out until no skin comes through them. What stands out much further is an ear.
  const out = new Float32Array(HAIR_POINTS), moved = new Float32Array(HAIR_POINTS), covering = hairFaces.filter((t) => t.every((i) => i < TAIL && grown[i] && !tucked.some(([v]) => v === i)))
  for (let pass = 0; pass < 6; pass++) {
    out.fill(0)
    for (const t of covering) for (const w of WITHIN) {
      const d = [0, 1, 2].map((k) => t.reduce((s, i, j) => s + w[j] * points[i * 3 + k], 0) - C[k]) as Vec3, far = Math.hypot(...d), cut = hit(positions, head, C, d.map((v) => v / far) as Vec3) + 0.002 - far
      if (cut > 0 && cut < 0.01) t.forEach((i, j) => w[j] && (out[i] = Math.max(out[i], cut)))
    }
    for (let i = 0; i < TAIL; i++) if ((out[i] = Math.min(out[i], MOST - moved[i])) > 0) { moved[i] += out[i]; const d = [0, 1, 2].map((k) => points[i * 3 + k] - C[k]), far = Math.hypot(...d); d.forEach((v, k) => (points[i * 3 + k] += (v / far) * out[i])) }
  }

  // short hair is as light at its edge as above it: a dark rim shows as black wedges on a gray head
  for (const [i, hem] of tucked) tone[i] = tone[hem]

  const weight = tail.reduce((s, p) => s + p.area, 0), tied = weight > 0.004
  if (tied) {
    const Y = C[1], Z = C[2] - skull.radii[2], from: Vec3 = spec.tie ? [0, tail.reduce((a, p) => Math.max(a, p.at[1]), -9), Z] : [0, Y, Z]
    const away = tail.map((p) => ({ ...p, d: Math.hypot(p.at[0] - from[0], p.at[1] - from[1], p.at[2] - from[2]) })).sort((a, b) => a.d - b.d)
    const groups = Array.from({ length: RINGS }, (_, g) => away.slice(Math.floor((away.length * g) / RINGS), Math.floor((away.length * (g + 1)) / RINGS))), sums = groups.map((g) => g.reduce((s, p) => s + p.area, 0))
    const mids = groups.map((g, i) => [0, 1, 2].map((k) => g.reduce((s, p) => s + p.area * p.at[k], 0) / sums[i])), root = [0, from[1] - 0.01, Z + 0.02]
    groups.forEach((g, ring) => {
      const mid = mids[ring], before = ring ? mids[ring - 1] : root, after = mids[ring + 1] ?? mid, way = [after[1] - before[1], after[2] - before[2]], l = Math.hypot(...way) || 1, across = [0, way[1] / l, -way[0] / l]
      // a round tail reaches twice as far as its hairs do on average, and is nowhere thinner than where it leaves the head
      const spread = (d: number[]) => Math.max(ring ? 0.014 : 0.024, 1.9 * Math.sqrt(g.reduce((s, p) => s + p.area * d.reduce((t, v, k) => t + v * (p.at[k] - mid[k]), 0) ** 2, 0) / sums[ring])), x = spread([1, 0, 0]), n = spread(across)
      // it begins inside the hair of the head, where it is tied
      const middle = ring ? mid : mid.map((v, k) => (v + root[k]) / 2)
      ;[[0, 1], [-1, 0], [0, -1], [1, 0]].forEach(([a, b], k) => { const i = TAIL + ring * 4 + k; points.set([middle[0] + a * x, middle[1] + b * n * across[1], middle[2] + b * n * across[2]], i * 3); tone[i] = across[2] * b < 0 || across[1] * b > 0.5 ? 0.88 : 0.68 })
    })
    const end = mids[RINGS - 1], reach = Math.max(...groups[RINGS - 1].map((p) => p.d)), last = Math.hypot(...end.map((v, k) => v - from[k])) || 1
    points.set(end.map((v, k) => v + ((v - from[k]) / last) * (reach - last)), (TAIL + RINGS * 4) * 3)
  }
  return { points, tone, color: own.map((c, k) => c * share + skin[k] * 0.75 * (1 - share)) as FarHair['color'], share, tail: tied, grown, tucked, short: ends.every((end) => end <= 1.7) }
}

/** How far out a line from inside leaves the net, or 0. */
export function hit(p: Float32Array, faces: number[][], from: Vec3, d: Vec3): number {
  let far = 0
  for (const [i, j, k] of faces) {
    const ax = p[i * 3], ay = p[i * 3 + 1], az = p[i * 3 + 2], ux = p[j * 3] - ax, uy = p[j * 3 + 1] - ay, uz = p[j * 3 + 2] - az, vx = p[k * 3] - ax, vy = p[k * 3 + 1] - ay, vz = p[k * 3 + 2] - az
    const hx = d[1] * vz - d[2] * vy, hy = d[2] * vx - d[0] * vz, hz = d[0] * vy - d[1] * vx, det = ux * hx + uy * hy + uz * hz
    if (Math.abs(det) < 1e-14) continue
    const sx = from[0] - ax, sy = from[1] - ay, sz = from[2] - az, u = (sx * hx + sy * hy + sz * hz) / det, qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
    far = Math.max(far, (vx * qx + vy * qy + vz * qz) / det)
  }
  return far
}
