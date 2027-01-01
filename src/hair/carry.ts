// Hair is drawn on the head its seed gives. Where the controls of the face move that skin, the hair before it goes along, lock by lock the same.
import { clamp, smoothstep } from '../head/math.ts'
import type { Strand } from './strand.ts'

/** Metres: how close the places lie at which the way is worked out, how far skin takes the hair over it along, and from where on that begins to fade. */
const CELL = 0.008, REACH = 0.026, WHOLE = 0.012
/** metres that skin has to move before hair over it does */
const STILL = 1e-5

/** Moves the strands in place as far as the skin under them goes: each vertex of `from` by its `shift`. */
export function carry(strands: Strand[], from: Float32Array, shift: Float32Array): void {
  const least = [Infinity, Infinity, Infinity], most = [-Infinity, -Infinity, -Infinity]
  for (let v = 0; v < from.length; v += 3) if (Math.abs(shift[v]) + Math.abs(shift[v + 1]) + Math.abs(shift[v + 2]) > STILL) for (let k = 0; k < 3; k++) (least[k] = Math.min(least[k], from[v + k])), (most[k] = Math.max(most[k], from[v + k]))
  if (least[0] === Infinity) return
  const start = least.map((v) => v - REACH - CELL), [nx, ny, nz] = most.map((v, k) => Math.ceil((v + REACH + CELL - start[k]) / CELL) + 1), size = nx * ny * nz
  const sum = new Float32Array(size * 3), weight = new Float32Array(size), near = new Float32Array(size).fill(REACH * REACH)
  const reach = REACH / CELL, n = [nx, ny, nz], low = [0, 0, 0], high = [0, 0, 0], at = [0, 0, 0]
  for (let v = 0; v < from.length; v += 3) {
    for (let k = 0; k < 3; k++) (at[k] = (from[v + k] - start[k]) / CELL), (low[k] = Math.max(0, Math.ceil(at[k] - reach))), (high[k] = Math.min(n[k] - 1, Math.floor(at[k] + reach)))
    const [x, y, z] = at, [sx, sy, sz] = [shift[v], shift[v + 1], shift[v + 2]]
    for (let k = low[2]; k <= high[2]; k++) for (let j = low[1]; j <= high[1]; j++) for (let i = low[0]; i <= high[0]; i++) {
      const d = ((i - x) ** 2 + (j - y) ** 2 + (k - z) ** 2) * CELL * CELL
      if (d >= REACH * REACH) continue
      // The nearest skin counts most, smoothed over a centimetre.
      const c = i + nx * (j + ny * k), w = 1 / (d + 25e-6) ** 2
      weight[c] += w
      if (d < near[c]) near[c] = d
      sum[c * 3] += w * sx
      sum[c * 3 + 1] += w * sy
      sum[c * 3 + 2] += w * sz
    }
  }
  for (let c = 0; c < size; c++) if (weight[c]) { const much = smoothstep(REACH, WHOLE, Math.sqrt(near[c])) / weight[c]; for (let m = 0; m < 3; m++) sum[c * 3 + m] *= much }
  for (const { points: P } of strands) for (let p = 0; p < P.length; p += 3) {
    const x = (P[p] - start[0]) / CELL, y = (P[p + 1] - start[1]) / CELL, z = (P[p + 2] - start[2]) / CELL
    if (x < 0 || y < 0 || z < 0 || x >= nx - 1 || y >= ny - 1 || z >= nz - 1) continue
    const i = clamp(Math.floor(x), 0, nx - 2), j = clamp(Math.floor(y), 0, ny - 2), k = clamp(Math.floor(z), 0, nz - 2), fx = x - i, fy = y - j, fz = z - k
    for (let c = 0; c < 8; c++) {
      const w = (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy) * (c & 4 ? fz : 1 - fz), at = (i + (c & 1) + nx * (j + ((c >> 1) & 1) + ny * (k + (c >> 2)))) * 3
      for (let m = 0; m < 3; m++) P[p + m] += w * sum[at + m]
    }
  }
}
