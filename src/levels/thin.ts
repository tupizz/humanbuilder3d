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
  const left = new Uint32Array(indices.length), at = new Map<number, number>()
  let n = 0, gone = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = onto[indices[i]], b = onto[indices[i + 1]], c = onto[indices[i + 2]]
    if (a === b || b === c || c === a) continue
    // two triangles that lay side by side may come to lie on each other: back to back neither is left of them
    const low = Math.min(a, b, c), p = low === a ? b : low === b ? c : a, q = low === a ? c : low === b ? a : b, back = at.get((low * 65536 + q) * 65536 + p)
    if (back !== undefined) {
      at.delete((low * 65536 + q) * 65536 + p)
      left[back] = left[back + 1] = left[back + 2] = 0
      gone++
      continue
    }
    const key = (low * 65536 + p) * 65536 + q, same = at.get(key), to = same ?? n
    if (same === undefined) at.set(key, n), (n += 3)
    left[to] = a
    left[to + 1] = b
    left[to + 2] = c
  }
  if (!gone) return left.slice(0, n)
  let kept = 0
  for (let i = 0; i < n; i += 3) if (left[i] !== left[i + 1]) {
    left[kept] = left[i]
    left[kept + 1] = left[i + 1]
    left[kept + 2] = left[i + 2]
    kept += 3
  }
  return left.slice(0, kept)
}

/** What a version draws of a piece of clothing: the turned-in cloth only close by, for once thinned it would come through at the hem, and the band laid round the neck not from far away. */
export function outside(g: Pick<Garment, 'outer' | 'band'>, indices: Uint32Array, level: number): Uint32Array {
  if (!level) return indices
  const { outer, band } = g, drawn = (v: number) => v < outer || (level < 2 && band[v] === 1), out = new Uint32Array(indices.length)
  let n = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2]
    if (!drawn(a) || !drawn(b) || !drawn(c)) continue
    out[n++] = a
    out[n++] = b
    out[n++] = c
  }
  return out.subarray(0, n)
}

/** Turns the triangles round that face away from the `normals` of their points: cloth is lit from both sides, and one that has folded over would show as a bright speck. In place. */
export function upright(indices: Uint32Array, positions: ArrayLike<number>, normals: ArrayLike<number>): Uint32Array {
  const P = positions, N = normals
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
    const x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], u = P[c] - P[a], v = P[c + 1] - P[a + 1], w = P[c + 2] - P[a + 2]
    const way = (y * w - z * v) * (N[a] + N[b] + N[c]) + (z * u - x * w) * (N[a + 1] + N[b + 1] + N[c + 1]) + (x * v - y * u) * (N[a + 2] + N[b + 2] + N[c + 2])
    if (way < 0) {
      const second = indices[i + 1]
      indices[i + 1] = indices[i + 2]
      indices[i + 2] = second
    }
  }
  return indices
}

/** The reduced versions of a piece of clothing, of which `indices` is drawn close by. */
export function reduced(g: Pick<Garment, 'outer' | 'band' | 'positions'>, indices: Uint32Array, ontos: Uint16Array[]): Uint32Array[] {
  const normals = ontos.length ? vertexNormals(g.positions, indices) : []
  return ontos.map((onto, i) => upright(thinned(outside(g, indices, i + 1), onto), g.positions, normals))
}
