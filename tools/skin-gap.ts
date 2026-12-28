/** How far some skin is from other skin, from a posed body: millimetres, less than nothing inside. */
import { BONES } from '../src/body/skeleton.ts'
import type { Vec3 } from '../src/person/vec.ts'

type Numbers = ArrayLike<number>
/** The vertices of a part and the first index of each of its triangles. */
export interface Part { vertices: number[]; triangles: number[] }

const CELL = 0.03
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const at = (p: Numbers, v: number): Vec3 => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]
const clamp = (v: number) => Math.min(1, Math.max(0, v))

/** The skin whose strongest bone answers to `which`. */
export function part({ skinIndex, skinWeight }: { skinIndex: Numbers; skinWeight: Numbers }, indices: Numbers, which: RegExp): Part {
  const mine = Array.from({ length: skinIndex.length / 4 }, (_, v) => {
    let best = v * 4
    for (let k = best + 1; k < v * 4 + 4; k++) if (skinWeight[k] > skinWeight[best]) best = k
    return which.test(BONES[skinIndex[best]])
  })
  const triangles: number[] = []
  for (let t = 0; t < indices.length; t += 3) if (mine[indices[t]] && mine[indices[t + 1]] && mine[indices[t + 2]]) triangles.push(t)
  return { vertices: mine.flatMap((is, v) => (is ? [v] : [])), triangles }
}

interface Near { at: Vec3; gap: number; behind: boolean }

/** Every vertex of `from` nearer than `far` metres to `to`, and a way to know whether one of them is really inside. */
function close(positions: Numbers, indices: Numbers, from: Part, to: Part, far: number): { near: Near[]; inside(n: Near): boolean } {
  const grid = new Map<number, number[]>(), cell = (x: number) => Math.floor(x / CELL) + 512, near: Near[] = []
  const corners = (t: number) => [0, 1, 2].map((k) => at(positions, indices[t + k])) as [Vec3, Vec3, Vec3]
  for (const t of to.triangles) {
    const [i, j, k] = [0, 1, 2].map((c) => cell((positions[indices[t] * 3 + c] + positions[indices[t + 1] * 3 + c] + positions[indices[t + 2] * 3 + c]) / 3)), key = (i * 1024 + j) * 1024 + k
    if (!grid.has(key)) grid.set(key, [])
    grid.get(key)!.push(t)
  }
  const reach = Math.ceil(far / CELL), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]
  for (const t of to.triangles) for (let i = t; i < t + 3; i++) for (let c = 0; c < 3; c++) {
    const v = positions[indices[i] * 3 + c]
    if (v < low[c]) low[c] = v
    if (v > high[c]) high[c] = v
  }
  let whole: [Vec3, Vec3, Vec3][] | undefined
  for (const v of from.vertices) {
    const p = at(positions, v), [i, j, k] = p.map(cell)
    if (p.some((x, c) => x < low[c] - far || x > high[c] + far)) continue
    let best = far, behind = false
    for (let x = -reach; x <= reach; x++) for (let y = -reach; y <= reach; y++) for (let z = -reach; z <= reach; z++) for (const t of grid.get(((i + x) * 1024 + j + y) * 1024 + k + z) ?? []) {
      const found = triangle(p, ...corners(t))
      if (found.gap < best) (best = found.gap), (behind = found.behind)
    }
    if (best < far) near.push({ at: p, gap: best * 1000, behind })
  }
  // near an open edge the back of a triangle is not yet the inside
  return { near, inside: (n) => n.behind && round(n.at, (whole ??= to.triangles.map(corners))) > 0.5 }
}

/** For every vertex of `from` nearer than `far` metres to `to`: how far it is. */
export function gaps(positions: Numbers, indices: Numbers, from: Part, to: Part, far = 0.06): number[] {
  const { near, inside } = close(positions, indices, from, to, far)
  return near.map((n) => (inside(n) ? -n.gap : n.gap))
}

/** The least of them, or `far` in millimetres. */
export function gap(positions: Numbers, indices: Numbers, from: Part, to: Part, far = 0.05): number {
  const { near, inside } = close(positions, indices, from, to, far), deepest = near.filter((n) => n.behind).sort((a, b) => b.gap - a.gap).find(inside)
  return deepest ? -deepest.gap : near.reduce((a, n) => Math.min(a, n.gap), far * 1000)
}

function triangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): { gap: number; behind: boolean } {
  const ab = less(b, a), ac = less(c, a), ap = less(p, a), bb = dot(ab, ab), bc = dot(ab, ac), cc = dot(ac, ac), pb = dot(ap, ab), pc = dot(ap, ac), size = bb * cc - bc * bc || 1e-20
  const off = ([v, w]: [number, number]): Vec3 => [ap[0] - ab[0] * v - ac[0] * w, ap[1] - ab[1] * v - ac[1] * w, ap[2] - ab[2] * v - ac[2] * w]
  const flat: [number, number] = [(cc * pb - bc * pc) / size, (bb * pc - bc * pb) / size], long = (v: Vec3) => Math.sqrt(dot(v, v))
  let rest = off(flat)
  if (flat[0] < 0 || flat[1] < 0 || flat[0] + flat[1] > 1) {
    const edge = less(c, b), s = clamp(dot(less(p, b), edge) / dot(edge, edge))
    const edges: [number, number][] = [[clamp(pb / bb), 0], [0, clamp(pc / cc)], [1 - s, s]]
    rest = edges.map(off).reduce((x, y) => (long(y) < long(x) ? y : x))
  }
  return { gap: long(rest), behind: dot(rest, cross(ab, ac)) < 0 }
}

/** How many times a skin goes round a point: one inside, nothing outside. */
function round(p: Vec3, triangles: [Vec3, Vec3, Vec3][]): number {
  let sum = 0
  for (const t of triangles) {
    const [a, b, c] = t.map((q) => less(q, p)), [x, y, z] = [a, b, c].map((v) => Math.sqrt(dot(v, v)))
    sum += 2 * Math.atan2(dot(a, cross(b, c)), x * y * z + dot(a, b) * z + dot(b, c) * x + dot(c, a) * y)
  }
  return Math.abs(sum) / (4 * Math.PI)
}
