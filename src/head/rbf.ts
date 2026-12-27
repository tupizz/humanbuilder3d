// Radial basis warp with an affine part: moves landmarks exactly, everything else smoothly.
// The kernel is rounded at its centre, or every landmark would stand out as the tip of a small cone.
import type { V3 } from './math.ts'

const ROUND = 14
const kernel = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z + ROUND * ROUND)

export function createWarp(from: V3[], to: V3[], stiffness = 0): (p: V3) => V3 {
  const n = from.length, size = n + 4
  const a = Array.from({ length: size }, () => new Float64Array(size + 3))
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) a[i][j] = kernel(from[i][0] - from[j][0], from[i][1] - from[j][1], from[i][2] - from[j][2])
    a[i][i] -= stiffness
    const row = [1, ...from[i]]
    for (let k = 0; k < 4; k++) a[i][n + k] = a[n + k][i] = row[k]
    for (let d = 0; d < 3; d++) a[i][size + d] = to[i][d] - from[i][d]
  }
  for (let col = 0; col < size; col++) {
    let pivot = col
    for (let r = col + 1; r < size; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r
    ;[a[col], a[pivot]] = [a[pivot], a[col]]
    for (let r = col + 1; r < size; r++) {
      const f = a[r][col] / a[col][col]
      if (f) for (let c = col; c < size + 3; c++) a[r][c] -= f * a[col][c]
    }
  }
  const solution = Array.from({ length: size }, () => [0, 0, 0])
  for (let r = size - 1; r >= 0; r--) {
    for (let d = 0; d < 3; d++) {
      let s = a[r][size + d]
      for (let c = r + 1; c < size; c++) s -= a[r][c] * solution[c][d]
      solution[r][d] = s / a[r][r]
    }
  }
  return (p) => {
    const out: V3 = [p[0], p[1], p[2]]
    for (let i = 0; i < n; i++) {
      const r = kernel(p[0] - from[i][0], p[1] - from[i][1], p[2] - from[i][2])
      for (let d = 0; d < 3; d++) out[d] += solution[i][d] * r
    }
    for (let d = 0; d < 3; d++) {
      out[d] += solution[n][d] + solution[n + 1][d] * p[0] + solution[n + 2][d] * p[1] + solution[n + 3][d] * p[2]
    }
    return out
  }
}
