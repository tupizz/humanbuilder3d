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
  for (const v of muscles.lids.at) moved[v] = 1
  for (const v of muscles.lids.on) moved[v] = 1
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
  /** How much of each muscle, and how far the lids are shut: a lid that comes down goes with the lower one, whatever the face does to that. `lids` is what they add by themselves, offset and normal: light falls on where both together have taken the skin. Gives offset and normal of each point, 6 numbers, the same memory every time */
  mix(weights: ArrayLike<number>, shut?: number, lids?: { points: Uint32Array; by: ArrayLike<number> }): Float32Array
  /** after the head took another shape */
  rest(positions: Float32Array, size: number): void
  /**
   * What else hangs on this skin: `roots` is the point by which each of its points is held. `positions` are those it grew at, on the head as it was given first.
   * `bends`: skin that comes down over it takes its tips along, as a fold does with the lashes; with the lids shut they lie below it.
   */
  carrier(positions: Float32Array, roots: ArrayLike<number>, bends?: boolean): { carried: Carried; carry(): Carried }
  /** the edges of the lips as they lie now, upper and lower by turns from the right corner to the left, 3 numbers each */
  rim(): Float32Array
  /** how much farther apart than at rest the lips are where they are farthest, metres */
  parted(): number
}

/** Skin has to come this much farther down than the root of a lash before the lash gives way altogether, metres. */
const GIVES = 0.0005

/** How many points of the skin a hair listens to, and how far away the nearest may be, metres. */
const HEARD = 4, NEAR = 0.008

const cellAt = (v: number, k: number) => Math.floor(v / NEAR) + (k === 1 ? 400 : 200)
function gridOf(points: Float32Array): Map<number, number[]> {
  const cells = new Map<number, number[]>()
  for (let i = 0; i < points.length; i += 3) { const at = cellAt(points[i], 0) + cellAt(points[i + 1], 1) * 1e3 + cellAt(points[i + 2], 2) * 1e6, cell = cells.get(at); cell ? cell.push(i / 3) : cells.set(at, [i / 3]) }
  return cells
}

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
export function faced(muscles: Muscles, { lining, brows }: WornMouth, indices: Uint32Array, positions: Float32Array, size: number): Faced {
  const net = netOf(muscles, indices, positions.length / 3, lining.at), { points, corners, slot, faces, at } = net, { names, start, by, unit, rim, lids } = muscles, count = points.length, bears = names.map((name) => (name.startsWith('brow_lowerer') ? brows[name.endsWith('_l') ? 0 : 1] : 1))
  const from = new Float32Array(corners.length * 3), now = new Float32Array(from.length), move = new Float32Array(from.length), flat = new Float32Array(from.length), turned = new Float32Array(from.length), out = new Float32Array(count * 6), edge = new Float32Array(rim.length * 3)
  let scale = size, closed = 0, born = from, grid: Map<number, number[]> | undefined
  const read = (all: Float32Array) => {
    corners.forEach((v, i) => { for (let k = 0; k < 3; k++) from[i * 3 + k] = all[v * 3 + k] })
    normals(from, faces, count, flat)
  }
  read(positions)
  return {
    points,
    mix(weights, shut = 0, lidded) {
      move.fill(0)
      closed = shut
      for (let m = 0; m < unit.length; m++) {
        const weight = weights[m] * bears[m] * unit[m] * scale
        if (weight) for (let e = start[m]; e < start[m + 1]; e++) {
          const p = at[e] * 3, q = e * 3
          move[p] += weight * by[q], move[p + 1] += weight * by[q + 1], move[p + 2] += weight * by[q + 2]
        }
      }
      if (shut) for (let i = 0; i < lids.at.length; i++) {
        const p = slot[lids.at[i]] * 3, a = slot[lids.on[i * 2]] * 3, b = slot[lids.on[i * 2 + 1]] * 3, t = lids.along[i], much = shut * lids.much[i]
        for (let k = 0; k < 3; k++) move[p + k] += much * (move[a + k] + t * (move[b + k] - move[a + k]) - move[p + k])
      }
      for (let i = 0; i < lining.at.length; i++) for (let k = 0, p = slot[lining.at[i]] * 3; k < 3; k++) move[p + k] += lining.by[i * 3 + k]
      for (let i = 0; i < now.length; i++) now[i] = from[i] + move[i]
      if (lidded) for (let i = 0, { points, by } = lidded; i < points.length; i++) { const p = slot[points[i]] * 3; if (p >= 0) now[p] += by[i * 6], now[p + 1] += by[i * 6 + 1], now[p + 2] += by[i * 6 + 2] }
      normals(now, faces, count, turned)
      // the normals of the lids are added by themselves
      if (lidded) for (let i = 0, { points, by } = lidded; i < points.length; i++) { const p = slot[points[i]] * 3; if (p >= 0) turned[p] -= by[i * 6 + 3], turned[p + 1] -= by[i * 6 + 4], turned[p + 2] -= by[i * 6 + 5] }
      for (let i = 0; i < count; i++) for (let k = 0, p = i * 3, q = i * 6; k < 3; k++) (out[q + k] = move[p + k]), (out[q + 3 + k] = turned[p + k] - flat[p + k])
      return out
    },
    rest(all, size) {
      scale = size
      if (born === from) born = from.slice()
      read(all)
    },
    carrier(positions, roots, bends) {
      const cells = (grid ??= gridOf(born))
      const own: number[] = [], held: number[] = [], place = new Int32Array(positions.length / 3).fill(-2), on: number[] = [], share: number[] = [], near = new Int32Array(HEARD + 1), away = new Float64Array(HEARD + 1)
      const hang = (root: number): number => {
        if (place[root] === -2) {
          const x = positions[root * 3], y = positions[root * 3 + 1], z = positions[root * 3 + 2], a = cellAt(x, 0), b = cellAt(y, 1), c = cellAt(z, 2)
          let many = 0
          for (let dz = -1; dz < 2; dz++) for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
            const cell = cells.get(a + dx + (b + dy) * 1e3 + (c + dz) * 1e6)
            if (cell) for (const i of cell) {
              const d = Math.sqrt((born[i * 3] - x) ** 2 + (born[i * 3 + 1] - y) ** 2 + (born[i * 3 + 2] - z) ** 2)
              if (many > HEARD && d >= away[HEARD]) continue
              // the nearest first
              let k = many > HEARD ? HEARD : many++
              while (k && away[k - 1] > d) (away[k] = away[k - 1]), (near[k] = near[k - 1]), k--
              ;(away[k] = d), (near[k] = i)
            }
          }
          // each by how much nearer it is than the first one left out, so that neighbours go alike
          const far = many > HEARD ? Math.min(NEAR, away[HEARD]) : NEAR, first = share.length
          let sum = 0
          for (let k = 0; k < HEARD; k++) {
            const w = k < many ? (Math.max(0, far - away[k]) / (away[k] + 1e-5)) ** 2 : 0
            on.push(k < many ? near[k] : 0), share.push(w)
            sum += w
          }
          if (sum) for (let k = first; k < first + HEARD; k++) share[k] /= sum
          else on.length = share.length = first
          place[root] = sum ? first / HEARD : -1
        }
        return place[root]
      }
      /** where the skin next to the point itself is listened to, and how far up the hair it lies, 0 to 1 */
      const beside: number[] = [], along: number[] = []
      for (let v = 0; v < roots.length; v++) {
        const root = hang(roots[v])
        if (root < 0) continue
        own.push(v), held.push(root)
        if (!bends) continue
        // both sides of a ribbon go alike
        let end = v
        while (end + 1 < roots.length && roots[end + 1] === roots[v]) end++
        const next = hang(v & ~1), up = ((v - roots[v]) >> 1) / Math.max(1, (end - roots[v]) >> 1)
        beside.push(next < 0 ? root : next), along.push(up * (2 - up))
      }
      const carried: Carried = { points: Uint32Array.from(own), by: new Float32Array(own.length * 3) }, hold = Uint32Array.from(held), ons = Uint16Array.from(on), shares = Float32Array.from(share), step = new Float32Array((on.length / HEARD) * 3)
      return {
        carried,
        carry() {
          step.fill(0)
          for (let i = 0; i < ons.length; i++) { const w = shares[i], p = ((i / HEARD) | 0) * 3, q = ons[i] * 3; if (w) step[p] += w * move[q], step[p + 1] += w * move[q + 1], step[p + 2] += w * move[q + 2] }
          for (let i = 0; i < hold.length; i++) { const p = hold[i] * 3; carried.by[i * 3] = step[p], carried.by[i * 3 + 1] = step[p + 1], carried.by[i * 3 + 2] = step[p + 2] }
          for (let i = 0; i < beside.length; i++) {
            const p = hold[i] * 3, q = beside[i] * 3, lower = step[p + 1] - step[q + 1]
            if (lower > 0) for (let k = 0, w = along[i] * Math.min(1, lower / (GIVES * scale)) * (1 - closed); k < 3; k++) carried.by[i * 3 + k] += w * (step[q + k] - step[p + k])
          }
          return carried
        },
      }
    },
    rim() {
      for (let i = 0; i < rim.length; i++) for (let k = 0, p = slot[rim[i]] * 3; k < 3; k++) edge[i * 3 + k] = from[p + k] + move[p + k]
      return edge
    },
    parted() {
      let most = 0
      for (let i = 0; i < rim.length; i += 2) {
        const a = slot[rim[i]] * 3, b = slot[rim[i + 1]] * 3, x = from[a] - from[b], y = from[a + 1] - from[b + 1], z = from[a + 2] - from[b + 2]
        most = Math.max(most, Math.hypot(x + move[a] - move[b], y + move[a + 1] - move[b + 1], z + move[a + 2] - move[b + 2]) - Math.hypot(x, y, z))
      }
      return most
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
