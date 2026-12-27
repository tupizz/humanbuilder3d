/** Evens out the creases that the bones leave around the shoulder: the skin there keeps its own relief and loses the corners. */
import type { Vec3 } from '../person/vec.ts'
import { bone } from './skeleton.ts'

const REACH = 0.13, ROUNDS = 12

export interface Relax {
  vertex: Uint32Array
  /** 0 at the border, 1 around the joint */
  share: Float32Array
  /** the neighbours of each vertex, as places in `near` */
  start: Uint32Array
  near: Uint32Array
  /** every vertex that is read, the ones that move first */
  read: Uint32Array
  /** what evening out takes away at rest, given back turned with the bones */
  relief: Float32Array
}

/** Goes on in the two arrays by turns and says which one holds the end. */
function even({ vertex, start, near }: Relax, now: Float64Array, next: Float64Array): Float64Array {
  next.set(now)
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 0, n = 0; i < vertex.length; i++) {
      const to = start[i + 1], half = 0.5 / (to - n)
      let x = 0, y = 0, z = 0
      for (; n < to; n++) {
        const o = near[n] * 3
        x += now[o]
        y += now[o + 1]
        z += now[o + 2]
      }
      next[i * 3] = now[i * 3] * 0.5 + x * half
      next[i * 3 + 1] = now[i * 3 + 1] * 0.5 + y * half
      next[i * 3 + 2] = now[i * 3 + 2] * 0.5 + z * half
    }
    ;[now, next] = [next, now]
  }
  return now
}

/** `scale` is the size of this person against the average one. */
export function relaxed(positions: Float32Array, indices: Uint32Array, rest: Vec3[], scale: number): Relax {
  const joints = [rest[bone('upperarm_l')], rest[bone('upperarm_r')]], count = positions.length / 3, share = new Float32Array(count)
  for (let v = 0; v < count; v++) {
    const far = Math.min(...joints.map((j) => Math.hypot(positions[v * 3] - j[0], positions[v * 3 + 1] - j[1] + 0.05 * scale, positions[v * 3 + 2] - j[2]))) / (REACH * scale), t = Math.min(1, Math.max(0, (1 - far) * 2))
    share[v] = t * t * (3 - 2 * t)
  }
  const around = new Map<number, Set<number>>()
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i], t = i - (i % 3)
    if (!share[v]) continue
    if (!around.has(v)) around.set(v, new Set())
    for (let k = 0; k < 3; k++) if (indices[t + k] !== v) around.get(v)!.add(indices[t + k])
  }
  const vertex = [...around.keys()], read = [...new Set([...vertex, ...[...around.values()].flatMap((s) => [...s])])], place = new Map(read.map((v, i) => [v, i]))
  const start = [0], near: number[] = []
  for (const v of vertex) near.push(...[...around.get(v)!].map((n) => place.get(n)!)), start.push(near.length)
  const area: Relax = { vertex: Uint32Array.from(vertex), share: Float32Array.from(vertex, (v) => share[v]), start: Uint32Array.from(start), near: Uint32Array.from(near), read: Uint32Array.from(read), relief: new Float32Array(vertex.length * 3) }
  const points = Float64Array.from({ length: read.length * 3 }, (_, i) => positions[read[(i / 3) | 0] * 3 + (i % 3)]), smooth = even(area, points.slice(), points.slice())
  for (let i = 0; i < area.relief.length; i++) area.relief[i] = points[i] - smooth[i]
  return area
}

let points = new Float64Array(0), smoothed = [points, points], turns = new Float64Array(0)

/** Adds to `offset`, which moves the skin before the bones do. */
export function relax(area: Relax, positions: Float32Array, skinIndex: Uint16Array, skinWeight: Float32Array, matrices: Float64Array, offset: Float32Array): void {
  const { read, vertex, share, relief } = area
  if (points.length < read.length * 3) {
    points = new Float64Array(read.length * 3)
    smoothed = [new Float64Array(points.length), new Float64Array(points.length)]
    turns = new Float64Array(read.length * 9)
  }
  const m = new Float64Array(12)
  for (let i = 0; i < read.length; i++) {
    const v = read[i], x = positions[v * 3] + offset[v * 3], y = positions[v * 3 + 1] + offset[v * 3 + 1], z = positions[v * 3 + 2] + offset[v * 3 + 2]
    m.fill(0)
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const w = skinWeight[k], b = skinIndex[k] * 12
      if (w) for (let c = 0; c < 12; c++) m[c] += w * matrices[b + c]
    }
    for (let r = 0; r < 3; r++) {
      points[i * 3 + r] = m[r * 4] * x + m[r * 4 + 1] * y + m[r * 4 + 2] * z + m[r * 4 + 3]
      for (let c = 0; c < 3; c++) turns[i * 9 + r * 3 + c] = m[r * 4 + c]
    }
  }
  smoothed[0].set(points)
  const smooth = even(area, smoothed[0], smoothed[1])
  for (let i = 0; i < vertex.length; i++) {
    const t = i * 9, a = turns[t], b = turns[t + 1], c = turns[t + 2], d = turns[t + 3], e = turns[t + 4], f = turns[t + 5], g = turns[t + 6], h = turns[t + 7], j = turns[t + 8]
    // back to before the bones; where they press the skin flat there is no way back, so the help fades out before that
    const p = e * j - f * h, q = f * g - d * j, r = d * h - e * g, whole = a * p + b * q + c * r
    const help = (share[i] * Math.min(1, Math.max(0, (whole - 0.05) / 0.2))) / whole
    if (!(help > 0)) continue
    const l = i * 3, u = relief[l], v = relief[l + 1], w = relief[l + 2], o = vertex[i] * 3
    const x = (smooth[l] + a * u + b * v + c * w - points[l]) * help, y = (smooth[l + 1] + d * u + e * v + f * w - points[l + 1]) * help, z = (smooth[l + 2] + g * u + h * v + j * w - points[l + 2]) * help
    offset[o] += p * x + (c * h - b * j) * y + (b * f - c * e) * z
    offset[o + 1] += q * x + (a * j - c * g) * y + (c * d - a * f) * z
    offset[o + 2] += r * x + (b * g - a * h) * y + (a * e - b * d) * z
  }
}
