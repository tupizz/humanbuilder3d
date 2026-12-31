/**
 * The skin of a face that moves, added up here like the lids are (lidded.ts): what each muscle does is the same for everybody, so the page keeps one table,
 * and a person only keeps where their own points lie. Nobody has any of it before their face moves for the first time.
 */
import type { Muscles } from '../head/base/muscles.ts'
import type { WornMouth } from '../person/whole.ts'
import type { Carried } from './lidded.ts'

/** The points that some muscle moves or whose light changes with it, the corners around them, and the triangles between; the same for everybody. */
interface Net { points: Uint32Array; corners: Uint32Array; slot: Int32Array; faces: Uint16Array; at: Uint16Array }
const nets = new WeakMap<Muscles, Net>()
function netOf(muscles: Muscles, indices: Uint32Array, count: number, lining: ArrayLike<number>): Net {
  const known = nets.get(muscles)
  if (known) return known
  const moved = new Uint8Array(count), lit = new Uint8Array(count)
  for (const v of muscles.at) moved[v] = 1
  for (let i = 0; i < lining.length; i++) moved[lining[i]] = 1
  for (let t = 0; t < indices.length; t += 3) if (moved[indices[t]] || moved[indices[t + 1]] || moved[indices[t + 2]]) lit[indices[t]] = lit[indices[t + 1]] = lit[indices[t + 2]] = 1
  const slot = new Int32Array(count).fill(-1), points = Uint32Array.from([...lit.keys()].filter((v) => lit[v])), corners = [...points], faces: number[] = []
  points.forEach((v, i) => (slot[v] = i))
  for (let t = 0; t < indices.length; t += 3) {
    const face = [indices[t], indices[t + 1], indices[t + 2]]
    if (face.some((v) => lit[v])) for (const v of face) faces.push(slot[v] < 0 ? (slot[v] = corners.push(v) - 1) : slot[v])
  }
  const made = { points, corners: Uint32Array.from(corners), slot, faces: Uint16Array.from(faces), at: Uint16Array.from(muscles.at, (v) => slot[v]) }
  nets.set(muscles, made)
  return made
}

export interface Faced {
  points: Uint32Array
  /** how much of each muscle; gives offset and normal of each point, 6 numbers, the same memory every time */
  mix(weights: ArrayLike<number>): Float32Array
  /** after the head took another shape */
  rest(positions: Float32Array, size: number): void
  /** what else hangs on this skin: `roots` is the point by which each of its points is held */
  carrier(positions: Float32Array, roots: ArrayLike<number>): { carried: Carried; carry(): Carried }
  /** the edges of the lips as they lie now, upper and lower by turns from the right corner to the left, 3 numbers each */
  rim(): Float32Array
}

/** How many points of the skin a hair listens to, and how far away the nearest may be, metres. */
const HEARD = 4, NEAR = 0.008

function normals(at: Float32Array, faces: Uint16Array, count: number, out: Float32Array): void {
  out.fill(0)
  for (let t = 0; t < faces.length; t += 3) {
    const a = faces[t] * 3, b = faces[t + 1] * 3, c = faces[t + 2] * 3, x = at[a], y = at[a + 1], z = at[a + 2]
    const ux = at[b] - x, uy = at[b + 1] - y, uz = at[b + 2] - z, vx = at[c] - x, vy = at[c + 1] - y, vz = at[c + 2] - z
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    out[a] += nx, out[a + 1] += ny, out[a + 2] += nz
    out[b] += nx, out[b + 1] += ny, out[b + 2] += nz
    out[c] += nx, out[c + 1] += ny, out[c + 2] += nz
  }
  for (let p = 0; p < count * 3; p += 3) {
    const long = Math.sqrt(out[p] * out[p] + out[p + 1] * out[p + 1] + out[p + 2] * out[p + 2]) || 1
    out[p] /= long, out[p + 1] /= long, out[p + 2] /= long
  }
}

/** `indices` are the triangles of the worn skin, all of them, and `positions` its points at rest. */
export function faced(muscles: Muscles, { lining }: WornMouth, indices: Uint32Array, positions: Float32Array, size: number): Faced {
  const net = netOf(muscles, indices, positions.length / 3, lining.at), { points, corners, slot, faces, at } = net, { start, by, unit, rim } = muscles, count = points.length
  const from = new Float32Array(corners.length * 3), now = new Float32Array(from.length), move = new Float32Array(from.length), flat = new Float32Array(from.length), turned = new Float32Array(from.length), out = new Float32Array(count * 6), edge = new Float32Array(rim.length * 3)
  let scale = size
  const read = (all: Float32Array) => {
    corners.forEach((v, i) => { for (let k = 0; k < 3; k++) from[i * 3 + k] = all[v * 3 + k] })
    normals(from, faces, count, flat)
  }
  read(positions)
  return {
    points,
    mix(weights) {
      move.fill(0)
      for (let m = 0; m < unit.length; m++) {
        const weight = weights[m] * unit[m] * scale
        if (weight) for (let e = start[m]; e < start[m + 1]; e++) {
          const p = at[e] * 3, q = e * 3
          move[p] += weight * by[q], move[p + 1] += weight * by[q + 1], move[p + 2] += weight * by[q + 2]
        }
      }
      for (let i = 0; i < lining.at.length; i++) for (let k = 0, p = slot[lining.at[i]] * 3; k < 3; k++) move[p + k] += lining.by[i * 3 + k]
      for (let i = 0; i < now.length; i++) now[i] = from[i] + move[i]
      normals(now, faces, count, turned)
      for (let i = 0; i < count; i++) for (let k = 0, p = i * 3, q = i * 6; k < 3; k++) (out[q + k] = move[p + k]), (out[q + 3 + k] = turned[p + k] - flat[p + k])
      return out
    },
    rest(all, size) {
      scale = size
      read(all)
    },
    carrier(positions, roots) {
      const cells = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / NEAR) + 200) * 1e6 + (Math.floor(y / NEAR) + 400) * 1e3 + Math.floor(z / NEAR) + 200
      for (let i = 0; i < from.length; i += 3) { const k = key(from[i], from[i + 1], from[i + 2]); (cells.get(k) ?? cells.set(k, []).get(k)!).push(i / 3) }
      const own: number[] = [], held: number[] = [], place = new Map<number, number>(), on: number[] = [], share: number[] = []
      for (let v = 0; v < roots.length; v++) {
        const root = roots[v]
        let held1 = place.get(root)
        if (held1 === undefined) {
          const [x, y, z] = positions.subarray(root * 3, root * 3 + 3), near: [number, number][] = []
          const hear = (i: number, d: number) => {
            let k = near.length
            if (k > HEARD && d >= near[HEARD][1]) return
            while (k && near[k - 1][1] > d) k--
            near.splice(k, 0, [i, d])
            if (near.length > HEARD + 1) near.pop()
          }
          for (let c = 0; c < 27; c++) for (const i of cells.get(key(x + ((c % 3) - 1) * NEAR, y + ((((c / 3) | 0) % 3) - 1) * NEAR, z + (((c / 9) | 0) - 1) * NEAR)) ?? []) hear(i, Math.sqrt((from[i * 3] - x) ** 2 + (from[i * 3 + 1] - y) ** 2 + (from[i * 3 + 2] - z) ** 2))
          // each by how much nearer it is than the first one left out, so that neighbours go alike
          const far = Math.min(NEAR, near[HEARD]?.[1] ?? NEAR), heard = near.slice(0, HEARD).map(([i, d]): [number, number] => [i, (Math.max(0, far - d) / (d + 1e-5)) ** 2]), sum = heard.reduce((sum, [, w]) => sum + w, 0)
          held1 = sum ? on.length / HEARD : -1
          if (sum) for (let k = 0; k < HEARD; k++) on.push(heard[k]?.[0] ?? 0), share.push((heard[k]?.[1] ?? 0) / sum)
          place.set(root, held1)
        }
        if (held1 >= 0) own.push(v), held.push(held1)
      }
      const carried: Carried = { points: Uint32Array.from(own), by: new Float32Array(own.length * 3) }, hold = Uint32Array.from(held), ons = Uint16Array.from(on), shares = Float32Array.from(share), step = new Float32Array((on.length / HEARD) * 3)
      return {
        carried,
        carry() {
          step.fill(0)
          for (let i = 0; i < ons.length; i++) { const w = shares[i], p = ((i / HEARD) | 0) * 3, q = ons[i] * 3; if (w) step[p] += w * move[q], step[p + 1] += w * move[q + 1], step[p + 2] += w * move[q + 2] }
          for (let i = 0; i < hold.length; i++) { const p = hold[i] * 3; carried.by[i * 3] = step[p], carried.by[i * 3 + 1] = step[p + 1], carried.by[i * 3 + 2] = step[p + 2] }
          return carried
        },
      }
    },
    rim() {
      for (let i = 0; i < rim.length; i++) for (let k = 0, p = slot[rim[i]] * 3; k < 3; k++) edge[i * 3 + k] = from[p + k] + move[p + k]
      return edge
    },
  }
}

/** The point each point of a ribbon is held by: its first one. Ribbons are rows of pairs, each tied to the next by two triangles. */
export function rootsOf(count: number, indices: ArrayLike<number>): Uint32Array {
  const tied = new Uint8Array(count / 2), roots = new Uint32Array(count)
  for (let t = 0; t < indices.length; t += 6) tied[indices[t] / 2] = 1
  for (let p = 0; p < count / 2; p++) roots[p * 2] = roots[p * 2 + 1] = p && tied[p - 1] ? roots[p * 2 - 2] : p * 2
  return roots
}
