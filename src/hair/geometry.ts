// Strands -> camera facing ribbons: what the renderer draws, with the shade inside the mass baked in.
import type { V3 } from '../head/math.ts'
import { bone } from '../body/skeleton.ts'
import type { Measures } from '../person/measure.ts'
import type { Strand } from './strand.ts'

export interface Ribbons {
  positions: Float32Array
  /** unit, root to tip */
  tangents: Float32Array
  /** signed half width in metres, atlas column, share of the length, light that reaches in (0..1) */
  hair: Float32Array
  /** outward normal of the whole mass, and the strand's own shade (+2 for a white hair) */
  mass: Float32Array
  indices: Uint32Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
}

/** How much hair stands between a point and the sky, from a grid of where hair is. */
export function shadeOf(strands: Strand[]) {
  const size = 0.009
  const key = (x: number, y: number, z: number) => (Math.floor(x / size) + 512) + 1024 * (Math.floor(y / size) + 512) + 1048576 * (Math.floor(z / size) + 512)
  const grid = new Map<number, number>()
  for (const s of strands) {
    const p = s.points
    for (let i = 0; i + 5 < p.length; i += 3) {
      const length = Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2])
      const k = key((p[i] + p[i + 3]) / 2, (p[i + 1] + p[i + 4]) / 2, (p[i + 2] + p[i + 5]) / 2)
      grid.set(k, (grid.get(k) ?? 0) + (length * s.width * 2) / (size * size))
    }
  }
  return (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    const l = Math.hypot(nx, ny + 0.9, nz) || 1
    const dx = nx / l, dy = (ny + 0.9) / l, dz = nz / l
    let through = 0
    for (let k = 1; k <= 5; k++) through += grid.get(key(x + dx * size * k, y + dy * size * k, z + dz * size * k)) ?? 0
    return Math.exp(-0.34 * through)
  }
}

/** Head hair follows the head; what hangs below the chin goes over to the neck and the chest. */
export function weightsBelow(measures: Measures) {
  const bones = [bone('head'), bone('neck_02'), bone('neck_01'), bone('spine_03')]
  const chin = measures.head.chinY, chest = measures.heights.suprasternale
  return (y: number): { bones: number[]; weights: number[] } => {
    const t = Math.max(0, Math.min(1, (chin + 0.01 - y) / (chin - chest + 0.05)))
    const weights = t < 0.5 ? [1 - t * 2, t * 2, 0, 0] : [0, 0, 2 - t * 2, t * 2 - 1]
    return { bones, weights }
  }
}

export interface RibbonOptions {
  centre: V3
  shade: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number
  weights: (y: number) => { bones: number[]; weights: number[] }
}

export function ribbons(strands: Strand[], { centre, shade, weights }: RibbonOptions): Ribbons {
  let points = 0
  for (const s of strands) points += s.points.length / 3
  const verts = points * 2
  const out: Ribbons = {
    positions: new Float32Array(verts * 3), tangents: new Float32Array(verts * 3), hair: new Float32Array(verts * 4), mass: new Float32Array(verts * 4),
    indices: new Uint32Array((points - strands.length) * 6), skinIndex: new Uint16Array(verts * 4), skinWeight: new Float32Array(verts * 4),
  }
  let v = 0, t = 0
  for (const s of strands) {
    const p = s.points, n = p.length / 3
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, c = i * 3
      const tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2]
      const tl = Math.hypot(tx, ty, tz) || 1
      let nx = p[c] - centre[0], ny = p[c + 1] - centre[1], nz = p[c + 2] - centre[2]
      // Below the head the mass faces away from the body's axis, not from the middle of the skull.
      if (ny < 0) ny *= Math.max(0, 1 + ny / 0.09)
      const nl = Math.hypot(nx, ny, nz) || 1
      nx /= nl; ny /= nl; nz /= nl
      const along = i / (n - 1)
      const taper = s.column === 4 || s.column === 7 ? 1 - (1 - s.tip) * along * along : 1 - (1 - s.tip) * Math.max(0, (along - 0.6) / 0.4)
      const half = s.width * taper
      const light = shade(p[c], p[c + 1], p[c + 2], nx, ny, nz)
      const w = weights(p[c + 1])
      for (const side of [-1, 1]) {
        out.positions.set([p[c], p[c + 1], p[c + 2]], v * 3)
        out.tangents.set([tx / tl, ty / tl, tz / tl], v * 3)
        out.hair.set([side * half, s.column, along, light], v * 4)
        out.mass.set([nx, ny, nz, s.random * 0.999 + (s.white ? 2 : 0)], v * 4)
        out.skinIndex.set(w.bones, v * 4)
        out.skinWeight.set(w.weights, v * 4)
        v++
      }
      if (i > 0) {
        out.indices.set([v - 4, v - 3, v - 1, v - 4, v - 1, v - 2], t)
        t += 6
      }
    }
  }
  return out
}
