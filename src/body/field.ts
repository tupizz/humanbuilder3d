/**
 * Implicit volumes, negative inside. Distances are approximate near the surface, which is all that
 * smooth blending and ray casting need.
 */
import { cross, dot, length, normalize, scale, sub, type Vec3 } from '../person/vec.ts'
import type { LimbFrame } from './cage.ts'

export type Sdf = (x: number, y: number, z: number) => number

export function smoothMin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (h * h * k) / 4
}

/** An ellipsoid with half sizes along its own axes; `up` is its second axis and `side` leans its first. */
export function ellipsoid(c: Vec3, r: Vec3, up: Vec3 = [0, 1, 0], side: Vec3 = [1, 0, 0]): Sdf {
  const b = normalize(up)
  const a = normalize(sub(side, scale(b, dot(side, b))))
  const n = cross(a, b)
  const bound = Math.max(...r) + 0.09
  return (x, y, z) => {
    const dx = x - c[0], dy = y - c[1], dz = z - c[2]
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (far > bound) return far - bound + 0.09
    const u = dx * a[0] + dy * a[1] + dz * a[2]
    const v = dx * b[0] + dy * b[1] + dz * b[2]
    const w = dx * n[0] + dy * n[1] + dz * n[2]
    const k0 = Math.sqrt((u / r[0]) ** 2 + (v / r[1]) ** 2 + (w / r[2]) ** 2)
    const k1 = Math.sqrt((u / r[0] ** 2) ** 2 + (v / r[1] ** 2) ** 2 + (w / r[2] ** 2) ** 2)
    return k1 === 0 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1
  }
}

/** A muscle or ridge: a polyline with a radius at each point. `flat` squeezes it along `normal`. */
export function strand(points: Vec3[], radii: number[], normal?: Vec3, flat = 1): Sdf {
  const n = normal ? normalize(normal) : undefined
  const squeeze = (x: number, y: number, z: number): Vec3 => {
    if (!n) return [x, y, z]
    const k = (x * n[0] + y * n[1] + z * n[2]) * (1 / flat - 1)
    return [x + n[0] * k, y + n[1] * k, z + n[2] * k]
  }
  const segments = points.slice(1).map((end, i) => {
    const a = points[i]
    const d = sub(end, a)
    return { a, d, l: dot(d, d) || 1e-9, ra: radii[i], rb: radii[i + 1] }
  })
  return (x, y, z) => {
    let best = 1
    for (const s of segments) {
      const px = x - s.a[0], py = y - s.a[1], pz = z - s.a[2]
      const t = Math.max(0, Math.min(1, (px * s.d[0] + py * s.d[1] + pz * s.d[2]) / s.l))
      const q = squeeze(px - s.d[0] * t, py - s.d[1] * t, pz - s.d[2] * t)
      const dist = (Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]) - (s.ra + (s.rb - s.ra) * t)) * (n ? Math.min(1, flat) : 1)
      if (dist < best) best = dist
    }
    return best
  }
}

export interface Section { y: number; a: number; front: number; back: number; e: number }

/** Cross-sections stacked along the vertical, blended with monotone steps. */
export function column(sections: Section[]): Sdf {
  const bottom = sections[0].y, top = sections[sections.length - 1].y
  return (x, y, z) => {
    let i = 1
    while (i < sections.length - 1 && sections[i].y < y) i++
    const p = sections[i - 1], q = sections[i]
    const t = Math.max(0, Math.min(1, (y - p.y) / (q.y - p.y)))
    const a = p.a + (q.a - p.a) * t, front = p.front + (q.front - p.front) * t, back = p.back + (q.back - p.back) * t, e = p.e + (q.e - p.e) * t
    const zc = (front + back) / 2
    const half = z >= zc ? front - zc : zc - back
    const r = (Math.abs(x / a) ** e + Math.abs((z - zc) / half) ** e) ** (1 / e)
    return Math.max((r - 1) * Math.min(a, half), bottom - y, y - top)
  }
}

export interface LimbSection { s: number; a: number; b: number }

/** Elliptical cross-sections along a two-bone limb. */
export function limb(frame: LimbFrame, rings: LimbSection[]): Sdf {
  const samples = rings.map((r) => ({ ...r, c: frame.at(r.s), u: frame.u(r.s), w: frame.w(r.s) }))
  const top = frame.at(0), middle = frame.at(1), end = frame.at(2)
  const bones = [
    { a: top, d: sub(middle, top), offset: 0 },
    { a: middle, d: sub(end, middle), offset: 1 },
  ]
  const first = samples[0], last = samples[samples.length - 1]
  const upper = length(bones[0].d), lower = length(bones[1].d)
  return (x, y, z) => {
    let s = 0, nearest = Infinity
    for (const bone of bones) {
      const px = x - bone.a[0], py = y - bone.a[1], pz = z - bone.a[2]
      let t = (px * bone.d[0] + py * bone.d[1] + pz * bone.d[2]) / dot(bone.d, bone.d)
      t = Math.max(bone.offset === 0 ? -0.5 : 0, Math.min(bone.offset === 0 ? 1 : 1.5, t))
      const dx = px - bone.d[0] * t, dy = py - bone.d[1] * t, dz = pz - bone.d[2] * t
      const dist = dx * dx + dy * dy + dz * dz
      if (dist < nearest) (nearest = dist), (s = bone.offset + t)
    }
    let i = 1
    while (i < samples.length - 1 && samples[i].s < s) i++
    const p = samples[i - 1], q = samples[i]
    const t = Math.max(0, Math.min(1, (s - p.s) / (q.s - p.s)))
    const dx = x - (p.c[0] + (q.c[0] - p.c[0]) * t), dy = y - (p.c[1] + (q.c[1] - p.c[1]) * t), dz = z - (p.c[2] + (q.c[2] - p.c[2]) * t)
    const u = p.u, w = p.w
    const a = p.a + (q.a - p.a) * t, b = p.b + (q.b - p.b) * t
    const along = dx * u[0] + dy * u[1] + dz * u[2], side = dx * w[0] + dy * w[1] + dz * w[2]
    const r = Math.sqrt((along / a) ** 2 + (side / b) ** 2)
    const cap = Math.max((first.s - s) * upper, (s - last.s) * lower)
    return Math.max((r - 1) * Math.min(a, b), cap)
  }
}

export interface Part { f: Sdf; k: number; carve?: boolean }

/** Parts joined in order, each with its own blending width; carving parts hollow what came before. */
export function blend(parts: Part[]): Sdf {
  return (x, y, z) => {
    let d = 1
    for (const part of parts) {
      const v = part.f(x, y, z)
      d = part.carve ? -smoothMin(-d, v, part.k) : smoothMin(d, v, part.k)
    }
    return d
  }
}
