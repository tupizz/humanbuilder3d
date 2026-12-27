import { cross, dot, normalize, type Vec3 } from '../person/vec.ts'

/** x, y, z, w */
export type Quat = [number, number, number, number]

export const IDENTITY: Quat = [0, 0, 0, 1]

export function axisAngle(axis: Vec3, angle: number): Quat {
  const a = normalize(axis)
  const s = Math.sin(angle / 2)
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(angle / 2)]
}

export const rx = (a: number): Quat => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]
export const ry = (a: number): Quat => [0, Math.sin(a / 2), 0, Math.cos(a / 2)]
export const rz = (a: number): Quat => [0, 0, Math.sin(a / 2), Math.cos(a / 2)]

export function mul(...q: Quat[]): Quat {
  return q.reduce((a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ])
}

export const inverse = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]

export function rotate(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]]
  const t = cross(u, v)
  const t2: Vec3 = [2 * t[0], 2 * t[1], 2 * t[2]]
  const c = cross(u, t2)
  return [v[0] + q[3] * t2[0] + c[0], v[1] + q[3] * t2[1] + c[1], v[2] + q[3] * t2[2] + c[2]]
}

/** The shortest turn that takes direction `a` onto direction `b`. */
export function between(a: Vec3, b: Vec3): Quat {
  const x = normalize(a), y = normalize(b)
  const d = dot(x, y)
  if (d < -0.999999) return axisAngle(Math.abs(x[0]) < 0.9 ? cross(x, [1, 0, 0]) : cross(x, [0, 1, 0]), Math.PI)
  const c = cross(x, y)
  const q: Quat = [c[0], c[1], c[2], 1 + d]
  const l = Math.hypot(...q)
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]
}

/** Half of the rotation `q`, the short way round. */
export function halfOf(q: Quat): Quat {
  const sign = q[3] < 0 ? -1 : 1
  const [x, y, z, w] = [q[0] * sign, q[1] * sign, q[2] * sign, q[3] * sign + 1]
  const l = Math.hypot(x, y, z, w)
  return [x / l, y / l, z / l, w / l]
}
