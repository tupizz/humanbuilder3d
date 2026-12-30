/** How a hand lies on the leg beside it, measured on the bent skin of the page and not on the tubes the movement goes by. */
import { BONES, bone } from '../../src/body/skeleton.ts'
import { localRotations } from '../../src/body/joints.ts'
import type { Pose } from '../../src/body/pose.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import type { Figure } from '../preview/subjects/learned.ts'

export interface Touch { /** from the nearest point of the palm to the leg, metres: less than nothing in it */ palm: number; /** the same of each finger, from the forefinger to the little one */ fingers: number[]; /** how deep any point of the hand is in the leg, and of which bone */ deep: number; bone: string }
const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const, FAR = 0.12
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** the nearest point of a triangle */
function nearest(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), on = (o: Vec3, d: Vec3, t: number): Vec3 => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], d1 = dot(ab, ap), d2 = dot(ac, ap)
  if (d1 <= 0 && d2 <= 0) return a
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp)
  if (d3 >= 0 && d4 <= d3) return b
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return on(a, ab, d1 / (d1 - d3))
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp)
  if (d6 >= 0 && d5 <= d6) return c
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return on(a, ac, d2 / (d2 - d6))
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return on(b, sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6))
  const n = 1 / (va + vb + vc)
  return on(on(a, ab, vb * n), ac, vc * n)
}

/** a triangle, the way it looks, and a ball round it */
function ball(a: Vec3, b: Vec3, c: Vec3) {
  const [x, y, z] = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3)
  return { a, b, c, out: cross(sub(b, a), sub(c, a)), x, y, z, r: Math.max(...[a, b, c].map((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z))) }
}

/** For one person: the parts of the skin once, and then any pose. */
export function touching(f: Figure, side: 'l' | 'r' = 'l') {
  const { skinIndex, skinWeight, indices, positions: rest } = f.joined, n = skinIndex.length / 4
  const top = Array.from({ length: n }, (_, v) => { let k = 0; for (let i = 1; i < 4; i++) if (skinWeight[v * 4 + i] > skinWeight[v * 4 + k]) k = i; return BONES[skinIndex[v * 4 + k]] })
  const part = (re: RegExp) => top.flatMap((t, v) => (re.test(t) && t.endsWith(`_${side}`) ? [v] : []))
  // the hollow of the hand is what looks away from its back
  const at = (b: string) => f.rest[bone(`${b}_${side}`)] as Vec3, back = cross(sub(at('middle_01'), at('hand')), sub(at('pinky_01'), at('index_01'))).map((v) => (side === 'l' ? v : -v)) as Vec3, inner = new Float32Array(n * 3)
  for (let t = 0; t < indices.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => { const v = indices[t + k]; return [rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]] as Vec3 }), o = cross(sub(b, a), sub(c, a)); for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) inner[indices[t + k] * 3 + i] += o[i] }
  const faces = (v: number) => (inner[v * 3] * back[0] + inner[v * 3 + 1] * back[1] + inner[v * 3 + 2] * back[2]) / (Math.hypot(inner[v * 3], inner[v * 3 + 1], inner[v * 3 + 2]) * Math.hypot(...back) || 1) < -0.5
  const hand = part(/^(hand|thumb|index|middle|ring|pinky)/), palm = part(/^(hand|(index|middle|ring|pinky)_metacarpal)/).filter(faces), fingers = FINGERS.map((d) => part(new RegExp(`^${d}_0`)).filter(faces)), leg: number[] = []
  for (let t = 0; t < indices.length; t += 3) if ([0, 1, 2].every((k) => /^(thigh|calf)/.test(top[indices[t + k]]) && top[indices[t + k]].endsWith(`_${side}`))) leg.push(t)
  return (pose: Pose): Touch => {
    const { positions: p } = f.pose(pose), gaps = apart(p, hand, indices, leg), least = (vs: number[]) => Math.min(...vs.map((v) => gaps.get(v)!)), most = hand.reduce((a, v) => (gaps.get(v)! < gaps.get(a)! ? v : a))
    return { palm: least(palm), fingers: fingers.map(least), deep: -gaps.get(most)!, bone: top[most] }
  }
}
/** how far each of these points of the skin is from these triangles of it, metres: less than nothing inside */
function apart(p: Float32Array, points: number[], indices: ArrayLike<number>, triangles: number[]): Map<number, number> {
  const of = (v: number): Vec3 => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]], pts = points.map(of), lo = [0, 1, 2].map((k) => Math.min(...pts.map((q) => q[k])) - FAR), hi = [0, 1, 2].map((k) => Math.max(...pts.map((q) => q[k])) + FAR)
  const near = triangles.flatMap((t) => { const [a, b, c] = [0, 1, 2].map((k) => of(indices[t + k])); return [0, 1, 2].every((k) => Math.max(a[k], b[k], c[k]) > lo[k] && Math.min(a[k], b[k], c[k]) < hi[k]) ? [ball(a, b, c)] : [] })
  return new Map(points.map((v, i) => {
    const q = pts[i]
    let far = FAR, sign = 1, square = 0
    for (const { a, b, c, out, x, y, z, r } of near) {
      // too far off to be nearer than the best so far
      const most = far + r + 1e-6, dx = q[0] - x, dy = q[1] - y, dz = q[2] - z
      if (dx * dx + dy * dy + dz * dz > most * most) continue
      const o = sub(q, nearest(q, a, b, c)), long = Math.hypot(...o), h = dot(o, out) / Math.hypot(...out)
      if (long < far - 1e-7 || (long < far + 1e-7 && Math.abs(h) > square)) (far = Math.min(far, long)), (sign = h < 0 ? -1 : 1), (square = Math.abs(h))
    }
    return [v, sign * far]
  }))
}
/** the skin of the trunk ends at neck and shoulders, and beside such an edge there is no inside: an elbow is no deeper in it than this, metres */
const THROUGH = 0.06
/** How deep the elbow of one side is in the trunk and in the legs, metres: the forearm and the last third of the upper arm, whose flesh lies against the armpit further up also in somebody who stands. */
export function elbowing(f: Figure, side: 'l' | 'r' = 'l') {
  const { skinIndex, skinWeight, indices, positions: rest } = f.joined, top = Array.from({ length: skinIndex.length / 4 }, (_, v) => { let k = 0; for (let i = 1; i < 4; i++) if (skinWeight[v * 4 + i] > skinWeight[v * 4 + k]) k = i; return BONES[skinIndex[v * 4 + k]] })
  const from = f.rest[bone(`upperarm_${side}`)] as Vec3, way = sub(f.rest[bone(`lowerarm_${side}`)] as Vec3, from), long = dot(way, way), arm = top.flatMap((t, v) => (t.endsWith(`_${side}`) && (t.startsWith('lowerarm') || (t.startsWith('upperarm') && dot(sub([rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]], from), way) > 0.7 * long)) ? [v] : []))
  const all = (is: (t: string) => boolean) => { const out: number[] = []; for (let t = 0; t < indices.length; t += 3) if ([0, 1, 2].every((k) => is(top[indices[t + k]]))) out.push(t); return out }, trunk = all((t) => /^(pelvis|spine)/.test(t)), legs = all((t) => /^(thigh|calf)/.test(t))
  return (pose: Pose): { trunk: number; legs: number } => { const { positions: p } = f.pose(pose), deep = (t: number[]) => -Math.min(...[...apart(p, arm, indices, t).values()].map((v) => (v < -THROUGH ? FAR : v))); return { trunk: deep(trunk), legs: deep(legs) } }
}

/** the bottom of a crouch, as src/clothes/lap.ts bends people to measure the same over their clothes, radians */
const leg = { flex: 1.09, knee: 1.9, abd: 0.12, rot: -0.04, dorsi: 0.66 }, arm = { flex: 1.25, abd: 0.5, rot: 1.38, elbow: 1.3 }
/** What the page tells the movement of somebody whose thighs are bare: `lap` of `Worn`, on the skin alone. */
export function bareLap(f: Figure): [number, number, number, number] {
  const { positions: p, world } = f.pose({ rotations: localRotations(f.measures, { pelvis: { tilt: -0.12 }, spine: { flex: 1.11 }, l: { leg, arm }, r: { leg, arm } }), translation: [0, 0, 0] })
  const { skinIndex, skinWeight, indices } = f.joined, hip = world.position[bone('thigh_l')], way = sub(world.position[bone('calf_l')], hip), long = Math.hypot(...way), [x, y, z] = way.map((v) => v / long), flat = Math.hypot(x, z), top: [number, number, number, number] = [0, 0, 0, 0]
  const legs = Array.from({ length: skinIndex.length / 4 }, (_, v) => [0, 1, 2, 3].reduce((s, k) => s + (/^(thigh|calf)/.test(BONES[skinIndex[v * 4 + k]]) ? skinWeight[v * 4 + k] : 0), 0) > 0.5)
  const seen = (v: number) => { const a = p[v * 3] - hip[0], b = p[v * 3 + 1] - hip[1], c = p[v * 3 + 2] - hip[2]; return [(a * x + b * y + c * z) / long, b * flat - ((a * x + c * z) * y) / flat, (a * z - c * x) / flat] }
  for (let t = 0; t < indices.length; t += 3) if ([0, 1, 2].every((k) => legs[indices[t + k]])) {
    const corners = [0, 1, 2].map((k) => seen(indices[t + k]))
    if (corners.every((q) => q[0] < 0.7) || corners.every((q) => q[0] > 1.2)) continue
    ;[0.8, 0.9, 1, 1.1].forEach((u, i) => [-0.024, 0, 0.024].forEach((near) => [-0.25, -0.125, 0, 0.125, 0.25].forEach((slant) => {
      const [f0, g, h] = corners.map((q) => [q[0] - u - near, q[2] - slant * q[1]]), F = g[0] * h[1] - g[1] * h[0], G = h[0] * f0[1] - h[1] * f0[0], H = f0[0] * g[1] - f0[1] * g[0]
      if ((F < 0 || G < 0 || H < 0) && (F > 0 || G > 0 || H > 0)) return
      const up = (F * corners[0][1] + G * corners[1][1] + H * corners[2][1]) / (F + G + H)
      if (up < 0.2) top[i] = Math.max(top[i], up)
    })))
  }
  return top
}
