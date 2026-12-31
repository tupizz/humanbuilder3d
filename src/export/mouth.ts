import { rimOf } from '../head/base/mouth.ts'
import type { Base } from '../head/base/face.ts'
import { thinned } from '../levels/thin.ts'
import { vertexNormals } from '../person/part.ts'

/** As on the page, measure separation relative to each pair of lips at rest. */
export function openLips(base: Base, rest: Float32Array, posed: Float32Array, size: number) {
  const rim = rimOf(base)
  for (let i = 0; i < rim.length; i += 2) {
    const a = 3 * rim[i], b = 3 * rim[i + 1]
    const gap = (p: Float32Array) => Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2])
    if (size * (gap(posed) - gap(rest)) > 0.00005) return true
  }
  return false
}

/** Collapse disjoint short edges twice. Keep the borders, the sharper edges of the
 * teeth and the original vertices, including their skin weights and morphs. */
export function thinMouth(p: Float32Array, indices: Uint32Array) {
  const count = p.length / 3
  for (let pass = 0; pass < 2; pass++) {
    const normals = vertexNormals(p, indices), edges = new Map<number, number>()
    const used = new Uint8Array(count), onto = Uint16Array.from({ length: count }, (_, i) => i)
    for (let i = 0; i < indices.length; i++) {
      const a = indices[i], b = indices[i % 3 === 2 ? i - 2 : i + 1]
      const key = Math.min(a, b) * count + Math.max(a, b)
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
    const pairs = []
    for (const [key, faces] of edges) {
      const a = Math.floor(key / count), b = key % count
      if (faces !== 2) { used[a] = used[b] = 1; continue }
      let distance = 0, dot = 0
      for (let k = 0; k < 3; k++) {
        distance += (p[3 * a + k] - p[3 * b + k]) ** 2
        dot += normals[3 * a + k] * normals[3 * b + k]
      }
      if (dot > 0) pairs.push({ a, b, cost: distance * (5 - 4 * dot) })
    }
    for (const { a, b } of pairs.sort((x, y) => x.cost - y.cost)) {
      if (used[a] || used[b]) continue
      used[a] = used[b] = 1
      onto[b] = a
    }
    indices = thinned(indices, onto)
  }
  return indices
}
