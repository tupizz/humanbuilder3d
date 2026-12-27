/**
 * What the critics named, measured on the finished mesh without knowing how it was drawn. Each one is a
 * permanent probe: a change may move a curve, never a tolerance.
 */
import { cross, dot, length as size, sub, type Vec3 } from '../person/vec.ts'
import type { Body } from './build.ts'
import { POSES } from './poses.ts'
import { poser, posed } from './preview.ts'
import { BONES } from './skeleton.ts'
import { signedVolume } from './topology.ts'
import type { Angles } from './joints.ts'

/** where the mesh crosses the plane `axis` = value */
export function slice(positions: Float32Array, indices: Uint32Array, axis: 0 | 1, value: number): Vec3[] {
  const out: Vec3[] = []
  for (let t = 0; t < indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = indices[t + k] * 3, b = indices[t + ((k + 1) % 3)] * 3
      const da = positions[a + axis] - value, db = positions[b + axis] - value
      if (da > 0 === db > 0) continue
      const f = da / (da - db)
      out.push([0, 1, 2].map((c) => positions[a + c] + (positions[b + c] - positions[a + c]) * f) as Vec3)
    }
  }
  return out
}

/** the reach of the back (-z) or front of a cut at each of `bins` heights */
function profile(points: Vec3[], low: number, high: number, sign: 1 | -1, step = 0.003): [number, number][] {
  const best = new Map<number, number>()
  for (const [, y, z] of points) {
    if (y < low || y > high) continue
    const bin = Math.round(y / step)
    best.set(bin, Math.max(best.get(bin) ?? -Infinity, z * sign))
  }
  return [...best].sort((a, b) => a[0] - b[0]).map(([bin, v]) => [bin * step, v])
}

/** depth and height of the deepest notch under the hull of a profile */
function notch(line: [number, number][]): { depth: number; y: number } {
  const hull: [number, number][] = []
  for (const p of line) {
    while (hull.length > 1) {
      const [a, b] = hull.slice(-2)
      if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0) break
      hull.pop()
    }
    hull.push(p)
  }
  let best = { depth: 0, y: NaN }
  for (const [y, v] of line) {
    const i = hull.findIndex((h) => h[0] >= y)
    if (i < 1) continue
    const [a, b] = [hull[i - 1], hull[i]]
    const depth = a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0]) - v
    if (depth > best.depth) best = { depth, y }
  }
  return best
}

export function hipProbes(body: Body) {
  const { positions: p, indices: i, measures: m } = body
  const { crotch, buttock, waist } = m.heights
  // the left thigh under the seat
  const under = slice(p, i, 1, crotch - 0.05).filter((q) => q[0] > 0.001 && q[0] < 0.3)
  const inner = Math.min(...under.map((q) => q[0])), outer = Math.max(...under.map((q) => q[0]))
  const fold = (share: number) => notch(profile(slice(p, i, 0, inner + (outer - inner) * share).filter((q) => q[2] < 0), crotch - 0.09, buttock + 0.01, -1))
  const inside = [0.2, 0.3].map(fold).reduce((a, b) => (b.depth > a.depth ? b : a))
  const outside = Math.max(...[0.72, 0.82, 0.9].map((k) => fold(k).depth))
  // two buttocks: the middle stays behind the two masses
  let seat = { y: buttock, z: 0 }
  for (let v = 0; v < p.length; v += 3) if (p[v + 1] > crotch && p[v + 1] < waist && p[v + 2] < seat.z) seat = { y: p[v + 1], z: p[v + 2] }
  const level = slice(p, i, 1, seat.y)
  const reach = (from: number, to: number) => Math.min(...level.filter((q) => Math.abs(q[0]) >= from && Math.abs(q[0]) < to).map((q) => q[2]))
  const cleft = reach(0, 0.008) - reach(0.03, 0.13)
  // below a belly the front turns in by a curve, never by a flat plane or a corner
  const belly = profile(slice(p, i, 0, 0.004).filter((q) => q[2] > 0), crotch + 0.06, waist, 1, 0.012)
  let flat = 0, corner = 0
  for (let a = 0; a < belly.length; a++) {
    for (let b = a + 2; b < belly.length; b++) {
      const [y0, z0] = belly[a], [y1, z1] = belly[b]
      const off = Math.max(...belly.slice(a + 1, b).map(([y, z]) => Math.abs((z1 - z0) * (y - y0) - (y1 - y0) * (z - z0)) / Math.hypot(y1 - y0, z1 - z0)))
      if (off < 0.001 && Math.abs(z1 - z0) > 0.5 * Math.abs(y1 - y0)) flat = Math.max(flat, Math.hypot(y1 - y0, z1 - z0))
    }
  }
  const angle = (a: number) => Math.atan2(belly[a + 1][1] - belly[a][1], belly[a + 1][0] - belly[a][0])
  // the crease it rests in turns the other way and does not count
  for (let a = 0; a + 2 < belly.length; a++) corner = Math.max(corner, ((angle(a) - angle(a + 1)) * 180) / Math.PI)
  return { foldBelowCrotch: crotch - inside.y, foldDepth: inside.depth, foldOutside: outside, cleft, flat, corner }
}

/** the vertex on top of the left shoulder, over the end of the collarbone */
export function shoulderTip(body: Body): number {
  const p = body.positions, j = body.measures.joints.shoulder
  let best = 0, high = -Infinity
  for (let v = 0; v < p.length / 3; v++) {
    if (Math.abs(p[v * 3] - j[0]) > 0.015 || Math.abs(p[v * 3 + 2] - j[2]) > 0.02 || p[v * 3 + 1] < high) continue
    best = v
    high = p[v * 3 + 1]
  }
  return best
}

export function shoulderProbes(body: Body) {
  const v = shoulderTip(body)
  const at = (name: string) => {
    const q = posed(body, POSES[name])
    return [q[v * 3], q[v * 3 + 1], q[v * 3 + 2]]
  }
  const stand = at('stand')
  // how far the outer side of the upper arm stands from its bone, at shares of the way to the elbow
  const { shoulder, elbow } = body.measures.joints
  const along: Vec3 = [elbow[0] - shoulder[0], elbow[1] - shoulder[1], elbow[2] - shoulder[2]]
  const length = Math.hypot(...along)
  const d = along.map((x) => x / length) as Vec3
  const outward: Vec3 = [-d[1], d[0], 0]
  const radius = (share: number) => {
    let best = 0
    for (let k = 0; k < body.positions.length / 3; k++) {
      const r: Vec3 = [body.positions[k * 3] - shoulder[0], body.positions[k * 3 + 1] - shoulder[1], body.positions[k * 3 + 2] - shoulder[2]]
      const t = (r[0] * d[0] + r[1] * d[1]) / length
      if (Math.abs(t - share) > 0.03 || Math.abs(r[2] - d[2] * t * length) > 0.015) continue
      best = Math.max(best, r[0] * outward[0] + r[1] * outward[1])
    }
    return best
  }
  return {
    rise: at('armsUp')[1] - stand[1],
    forward: at('armsForward')[2] - stand[2],
    /** fullest below the bone, then a dip near the middle of the upper arm */
    deltoid: Math.max(radius(0.14), radius(0.2), radius(0.26)) / radius(0.47),
    swell: radius(0.56) / radius(0.47),
  }
}

/** Does an edge of one triangle pass through the other? */
function pierces(p: Float32Array, a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  const at = (v: number): Vec3 => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]
  const through = (from: Vec3, to: Vec3, t: ArrayLike<number>) => {
    const o = at(t[0]), u = sub(at(t[1]), o), v = sub(at(t[2]), o), way = sub(to, from), h = cross(way, v), det = dot(u, h)
    if (Math.abs(det) < 1e-16) return false
    const s = sub(from, o), k = cross(s, u), x = dot(s, h) / det, y = dot(way, k) / det, z = dot(v, k) / det
    return x >= 0 && y >= 0 && x + y <= 1 && z > 0 && z < 1
  }
  return [0, 1, 2].some((k) => through(at(a[k]), at(a[(k + 1) % 3]), b) || through(at(b[k]), at(b[(k + 1) % 3]), a))
}

const degrees = Math.PI / 180
const turn = (height: number) => (Math.max(0, height - 60) / 2) * degrees
/** the heights a raised arm is judged at, some of them between the solved ones, and a hand behind the head */
export const RAISED: Record<string, NonNullable<NonNullable<Angles['l']>['arm']>> = {
  ...Object.fromEntries([60, 75, 90, 120, 150, 165, 180].flatMap((h) => [
    [`forward ${h}`, { flex: h * degrees, rot: turn(h), elbow: 11 * degrees }],
    [`side ${h}`, { abd: h * degrees, rot: -turn(h), elbow: 11 * degrees }],
  ])),
  'behind the head': POSES.handsBehindHead.l!.arm!,
}

/** The left shoulder in each raised pose: worst stretch, folds, self crossings, and volume and outline against standing. */
export function raisedProbes(body: Body) {
  const pose = poser(body), rest = body.positions, m = body.measures, s = m.stature / 1.7, joint = m.joints.shoulder
  const fore = BONES.map((b) => /lowerarm|hand|thumb|index|middle|ring|pinky/.test(b))
  const isFore = (v: number) => [0, 1, 2, 3].reduce((sum, k) => sum + (fore[body.skinIndex[v * 4 + k]] ? body.skinWeight[v * 4 + k] : 0), 0)
  const all = Array.from({ length: body.indices.length / 3 }, (_, t) => [...body.indices.subarray(t * 3, t * 3 + 3)])
  const region = all.filter((f) => f.every((v) => rest[v * 3] > 0.02 && isFore(v) < 0.01 && Math.hypot(rest[v * 3] - joint[0], rest[v * 3 + 1] - joint[1], rest[v * 3 + 2] - joint[2]) < 0.3 * s))
  const pairs: [number, number][] = [], open = new Map<string, number>()
  region.forEach((f, i) => f.forEach((a, k) => {
    const b = f[(k + 1) % 3], key = a < b ? `${a} ${b}` : `${b} ${a}`
    if (open.has(key)) pairs.push([open.get(key)!, i])
    open.set(key, i)
  }))
  const gap = (p: Float32Array, a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])
  // half the trunk from the shoulder to below the chest, and the arm to its middle
  const litres = ((Math.PI * m.breadth.chest * m.depth.chest) / 8) * (joint[1] - m.heights.chest + 0.06) + Math.PI * (m.girth.biceps / (2 * Math.PI)) ** 2 * 0.17
  return Object.entries(RAISED).map(([name, arm]) => {
    const p = pose({ l: { arm }, r: { arm } }), low = { arm: { abd: 7 * degrees, elbow: arm.elbow } }
    const stretch = Math.max(...region.flatMap((f) => f.map((a, k) => gap(p, a, f[(k + 1) % 3]) / Math.max(0.004, gap(rest, a, f[(k + 1) % 3])))))
    const at = (v: number): Vec3 => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]
    const normals = region.map(([a, b, c]) => {
      const n = cross(sub(at(b), at(a)), sub(at(c), at(a))), l = size(n)
      return [n[0] / l, n[1] / l, n[2] / l] as Vec3
    })
    const folds = pairs.filter(([a, b]) => dot(normals[a], normals[b]) < -0.5).length
    const cells = new Map<string, number[]>(), met = new Set<number>()
    region.forEach((f, i) => {
      const [lo, hi] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((c) => Math.floor(pick(...f.map((v) => p[v * 3 + c])) / 0.02)))
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) cells.set(`${x} ${y} ${z}`, [...(cells.get(`${x} ${y} ${z}`) ?? []), i])
    })
    let crossings = 0
    for (const list of cells.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const key = list[i] * region.length + list[j], a = region[list[i]], b = region[list[j]]
      if (met.has(key) || a.some((v) => b.includes(v))) continue
      met.add(key)
      if (pierces(p, a, b)) crossings++
    }
    const volume = Math.abs(signedVolume(p, body.indices) - signedVolume(pose({ l: low, r: low }), body.indices)) / 2 / litres
    return { name, stretch, folds, crossings, volume }
  })
}
