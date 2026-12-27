/** Row-major 3x3 matrices in flat arrays, and the few vectors the ports need. */
export type V3 = [number, number, number]
export type M3 = number[]

export const EYE: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]
export const add = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a: ArrayLike<number>): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
export const mulM = (a: M3, b: M3): M3 => {
  const out = new Array(9)
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]
  return out
}
export const mulV = (m: M3, v: ArrayLike<number>): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
export const transpose = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]

/** Quaternion x, y, z, w to matrix. */
export function fromQuat(q: ArrayLike<number>, at = 0): M3 {
  const l = Math.hypot(q[at], q[at + 1], q[at + 2], q[at + 3])
  const x = q[at] / l, y = q[at + 1] / l, z = q[at + 2] / l, w = q[at + 3] / l
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
}

/** Matrix to quaternion x, y, z, w, with w not negative. */
export function toQuat(r: M3): [number, number, number, number] {
  const t = r[0] + r[4] + r[8]
  let q: [number, number, number, number]
  if (t > 0) q = [r[7] - r[5], r[2] - r[6], r[3] - r[1], t + 1]
  else if (r[0] > r[4] && r[0] > r[8]) q = [1 + r[0] - r[4] - r[8], r[1] + r[3], r[2] + r[6], r[7] - r[5]]
  else if (r[4] > r[8]) q = [r[1] + r[3], 1 + r[4] - r[0] - r[8], r[5] + r[7], r[2] - r[6]]
  else q = [r[2] + r[6], r[5] + r[7], 1 + r[8] - r[0] - r[4], r[3] - r[1]]
  const l = Math.hypot(...q) * (q[3] < 0 ? -1 : 1)
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]
}

/** A frame with its third axis along the bone and its first towards a second direction. */
export function frame(long: V3, second: V3): M3 {
  const z = unit(long), y = unit(cross(z, second)), x = cross(y, z)
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]
}

/** First x, then y, then z. */
export function fromEuler(x: number, y: number, z: number): M3 {
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z)
  return [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz, cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz, -sy, sx * cy, cx * cy]
}

/** Adds up to `per` weighted 3x4 matrices per vertex. */
export function skin(rest: Float32Array, matrices: Float64Array, index: Int32Array, weight: Float32Array, per: number, out = new Float32Array(rest.length)): Float32Array {
  for (let v = 0, n = rest.length / 3; v < n; v++) {
    const x = rest[v * 3], y = rest[v * 3 + 1], z = rest[v * 3 + 2]
    let px = 0, py = 0, pz = 0
    for (let k = v * per; k < (v + 1) * per; k++) {
      const w = weight[k]
      if (!w) continue
      const b = index[k] * 12
      px += w * (matrices[b] * x + matrices[b + 1] * y + matrices[b + 2] * z + matrices[b + 3])
      py += w * (matrices[b + 4] * x + matrices[b + 5] * y + matrices[b + 6] * z + matrices[b + 7])
      pz += w * (matrices[b + 8] * x + matrices[b + 9] * y + matrices[b + 10] * z + matrices[b + 11])
    }
    out[v * 3] = px
    out[v * 3 + 1] = py
    out[v * 3 + 2] = pz
  }
  return out
}
