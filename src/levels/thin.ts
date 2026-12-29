/** The same person in fewer triangles: every point goes over to one of its neighbours that stays, so nothing else about the person changes. */

import type { Garment } from '../clothes/drape.ts'
import { vertexNormals } from '../person/part.ts'

/** The four surfaces of a person, each with its own points. */
export const SHEETS = ['body', 'head', 'shirt', 'trousers'] as const
export type Sheet = (typeof SHEETS)[number]
/** For each point the point it goes over to; a point that stays goes to itself. */
export type Onto = Record<Sheet, Uint16Array>

/** The triangles that are left of a list when its points go over. */
export function thinned(indices: ArrayLike<number>, onto: Uint16Array): Uint32Array {
  const left = new Map<number, [number, number, number]>()
  for (let i = 0; i < indices.length; i += 3) {
    const a = onto[indices[i]], b = onto[indices[i + 1]], c = onto[indices[i + 2]]
    if (a === b || b === c || c === a) continue
    // two triangles that lay side by side may come to lie on each other: back to back neither is left of them
    const low = Math.min(a, b, c), [p, q] = low === a ? [b, c] : low === b ? [c, a] : [a, b]
    if (!left.delete((low * 65536 + q) * 65536 + p)) left.set((low * 65536 + p) * 65536 + q, [a, b, c])
  }
  return Uint32Array.from([...left.values()].flat())
}

/** What a version draws of a piece of clothing: the turned-in cloth only close by, for once thinned it would come through at the hem, and the band laid round the neck not from far away. */
export function outside(g: Pick<Garment, 'outer' | 'band'>, indices: Uint32Array, level: number): Uint32Array {
  const drawn = (v: number) => v < g.outer || (level < 2 && g.band[v] === 1)
  return level ? indices.filter((_, i) => { const t = i - (i % 3); return drawn(indices[t]) && drawn(indices[t + 1]) && drawn(indices[t + 2]) }) : indices
}

/** Turns the triangles round that face away from the `normals` of their points: cloth is lit from both sides, and one that has folded over would show as a bright speck. In place. */
export function upright(indices: Uint32Array, positions: ArrayLike<number>, normals: ArrayLike<number>): Uint32Array {
  const P = positions, N = normals
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3, u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), w = [0, 1, 2].map((k) => P[c + k] - P[a + k])
    const way = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].reduce((sum, n, k) => sum + n * (N[a + k] + N[b + k] + N[c + k]), 0)
    if (way < 0) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]]
  }
  return indices
}

/** The reduced versions of a piece of clothing, of which `indices` is drawn close by. */
export function reduced(g: Pick<Garment, 'outer' | 'band' | 'positions'>, indices: Uint32Array, ontos: Uint16Array[]): Uint32Array[] {
  const normals = ontos.length ? vertexNormals(g.positions, indices) : []
  return ontos.map((onto, i) => upright(thinned(outside(g, indices, i + 1), onto), g.positions, normals))
}
