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
  const first = q[0]
  let x = first[0], y = first[1], z = first[2], w = first[3]
  for (let i = 1; i < q.length; i++) {
    const next = q[i], a = next[0], b = next[1], c = next[2], d = next[3], u = x, v = y, t = z
    x = w * a + u * d + v * c - t * b
    y = w * b - u * c + v * d + t * a
    z = w * c + u * b - v * a + t * d
    w = w * d - u * a - v * b - t * c
  }
  return [x, y, z, w]
}

export const inverse = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]

export function rotate(q: Quat, v: Vec3): Vec3 {
  const a = q[0], b = q[1], c = q[2], w = q[3], x = 2 * (b * v[2] - c * v[1]), y = 2 * (c * v[0] - a * v[2]), z = 2 * (a * v[1] - b * v[0])
  return [v[0] + w * x + (b * z - c * y), v[1] + w * y + (c * x - a * z), v[2] + w * z + (a * y - b * x)]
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
