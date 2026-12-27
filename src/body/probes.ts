/**
 * What the critics named, measured on the finished mesh without knowing how it was drawn. Each one is a
 * permanent probe: a change may move a curve, never a tolerance.
 */
import type { Vec3 } from '../person/vec.ts'
import type { Body } from './build.ts'
import { POSES } from './poses.ts'
import { posed } from './preview.ts'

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
