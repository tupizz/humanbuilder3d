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

function even(area: Relax, points: Float64Array): Float64Array {
  let now = points.slice(), next = points.slice()
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 0; i < area.vertex.length; i++) {
      const from = area.start[i], to = area.start[i + 1]
      for (let k = 0; k < 3; k++) {
        let sum = 0
        for (let n = from; n < to; n++) sum += now[area.near[n] * 3 + k]
        next[i * 3 + k] = now[i * 3 + k] * 0.5 + (sum / (to - from)) * 0.5
      }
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
  const points = Float64Array.from({ length: read.length * 3 }, (_, i) => positions[read[(i / 3) | 0] * 3 + (i % 3)]), smooth = even(area, points)
  for (let i = 0; i < area.relief.length; i++) area.relief[i] = points[i] - smooth[i]
  return area
}

/** Adds to `offset`, which moves the skin before the bones do. */
export function relax(area: Relax, positions: Float32Array, skinIndex: Uint16Array, skinWeight: Float32Array, matrices: Float64Array, offset: Float32Array): void {
  const { read, vertex, share, relief } = area, points = new Float64Array(read.length * 3), turns = new Float64Array(vertex.length * 9)
  for (let i = 0; i < read.length; i++) {
    const v = read[i], x = positions[v * 3] + offset[v * 3], y = positions[v * 3 + 1] + offset[v * 3 + 1], z = positions[v * 3 + 2] + offset[v * 3 + 2]
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const w = skinWeight[k], b = skinIndex[k] * 12
      if (!w) continue
      for (let r = 0; r < 3; r++) {
        points[i * 3 + r] += w * (matrices[b + r * 4] * x + matrices[b + r * 4 + 1] * y + matrices[b + r * 4 + 2] * z + matrices[b + r * 4 + 3])
        if (i < vertex.length) for (let c = 0; c < 3; c++) turns[i * 9 + r * 3 + c] += w * matrices[b + r * 4 + c]
      }
    }
  }
  const smooth = even(area, points)
  for (let i = 0; i < vertex.length; i++) {
    const m = turns.subarray(i * 9, i * 9 + 9)
    // back to before the bones; where they press the skin flat there is no way back, so the help fades out before that
    const c = [m[4] * m[8] - m[5] * m[7], m[5] * m[6] - m[3] * m[8], m[3] * m[7] - m[4] * m[6]], whole = m[0] * c[0] + m[1] * c[1] + m[2] * c[2]
    const help = share[i] * Math.min(1, Math.max(0, (whole - 0.05) / 0.2))
    if (!help) continue
    const d = [0, 1, 2].map((r) => (smooth[i * 3 + r] + m[r * 3] * relief[i * 3] + m[r * 3 + 1] * relief[i * 3 + 1] + m[r * 3 + 2] * relief[i * 3 + 2] - points[i * 3 + r]) * help)
    offset[vertex[i] * 3] += (c[0] * d[0] + (m[2] * m[7] - m[1] * m[8]) * d[1] + (m[1] * m[5] - m[2] * m[4]) * d[2]) / whole
    offset[vertex[i] * 3 + 1] += (c[1] * d[0] + (m[0] * m[8] - m[2] * m[6]) * d[1] + (m[2] * m[3] - m[0] * m[5]) * d[2]) / whole
    offset[vertex[i] * 3 + 2] += (c[2] * d[0] + (m[1] * m[6] - m[0] * m[7]) * d[1] + (m[0] * m[4] - m[1] * m[3]) * d[2]) / whole
  }
}
