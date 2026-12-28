// Quads back from triangles, loops across them, and the closest point of a surface.
import { dot, sub, type V3 } from '../../src/head/math.ts'

export const at = (p: ArrayLike<number>, v: number): V3 => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]

/** Pairs triangles into quads: neighbours in the list that share an edge. */
export function polygons(indices: ArrayLike<number>): number[][] {
  const out: number[][] = [], corners = (t: number) => [indices[t], indices[t + 1], indices[t + 2]]
  for (let t = 0; t < indices.length; t += 3) {
    const a = corners(t), b = t + 3 < indices.length ? corners(t + 3) : [], shared = a.filter((v) => b.includes(v))
    if (shared.length !== 2) { out.push(a); continue }
    const i = a.findIndex((v) => !shared.includes(v))
    out.push([a[i], a[(i + 1) % 3], b.find((v) => !a.includes(v))!, a[(i + 2) % 3]])
    t += 3
  }
  return out
}

export const triangles = (polys: number[][]) => polys.flatMap((q) => (q.length === 4 ? [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] : [q]))

/** The polygons around each vertex. */
export function around(polys: number[][]): Map<number, number[]> {
  const map = new Map<number, number[]>()
  polys.forEach((q, i) => q.forEach((v) => (map.get(v) ?? map.set(v, []).get(v)!).push(i)))
  return map
}

/** The vertices that share an edge with `v`, each with the polygons on that edge. */
export function edges(polys: number[][], touching: Map<number, number[]>, v: number): Map<number, number[]> {
  const out = new Map<number, number[]>()
  for (const f of touching.get(v) ?? []) {
    const q = polys[f], k = q.indexOf(v)
    for (const w of [q[(k + 1) % q.length], q[(k + q.length - 1) % q.length]]) (out.get(w) ?? out.set(w, []).get(w)!).push(f)
  }
  return out
}

/** Follows the edge loop that starts with a, b through vertices of four edges, if it closes. */
export function loop(polys: number[][], touching: Map<number, number[]>, a: number, b: number): number[] | undefined {
  const out = [a, b]
  for (;;) {
    const near = edges(polys, touching, out[out.length - 1]), from = out[out.length - 2]
    if (near.size !== 4) return
    const mine = near.get(from)!, next = [...near.keys()].find((w) => w !== from && near.get(w)!.every((f) => !mine.includes(f)))
    if (next === out[0]) return out
    if (next === undefined || out.includes(next)) return
    out.push(next)
  }
}

export type Hit = { at: V3; shares: number[]; distance: number; triangle: number }

/** The closest point of one triangle, after Ericson. */
function closest(q: V3, A: V3, B: V3, C: V3): { at: V3; shares: number[]; distance: number } {
  const ab = sub(B, A), ac = sub(C, A), ap = sub(q, A), bp = sub(q, B), cp = sub(q, C)
  const d1 = dot(ab, ap), d2 = dot(ac, ap), d3 = dot(ab, bp), d4 = dot(ac, bp), d5 = dot(ab, cp), d6 = dot(ac, cp)
  const va = d3 * d6 - d5 * d4, vb = d5 * d2 - d1 * d6, vc = d1 * d4 - d3 * d2
  let w: number[]
  if (d1 <= 0 && d2 <= 0) w = [1, 0, 0]
  else if (d3 >= 0 && d4 <= d3) w = [0, 1, 0]
  else if (vc <= 0 && d1 >= 0 && d3 <= 0) w = [1 - d1 / (d1 - d3), d1 / (d1 - d3), 0]
  else if (d6 >= 0 && d5 <= d6) w = [0, 0, 1]
  else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = [1 - d2 / (d2 - d6), 0, d2 / (d2 - d6)]
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const v = (d4 - d3) / (d4 - d3 + (d5 - d6)); w = [0, 1 - v, v] }
  else { const n = 1 / (va + vb + vc); w = [va * n, vb * n, vc * n] }
  const p = [0, 1, 2].map((k) => w[0] * A[k] + w[1] * B[k] + w[2] * C[k]) as V3
  return { at: p, shares: w, distance: Math.hypot(...sub(p, q)) }
}

/** Finds the closest point of a triangle surface. The patch is small: every triangle is tried, those out of reach by their box. */
export function surface(p: ArrayLike<number>, tris: number[][]): (q: V3) => Hit {
  const corners = tris.map((t) => t.map((v) => at(p, v))), box = corners.map((c) => [0, 1, 2].map((k) => [Math.min(...c.map((v) => v[k])), Math.max(...c.map((v) => v[k]))]))
  return (q) => {
    let best: Hit | undefined
    corners.forEach(([a, b, c], triangle) => {
      const away = Math.hypot(...box[triangle].map(([low, high], k) => Math.max(low - q[k], 0, q[k] - high)))
      if (best && away >= best.distance) return
      const hit = closest(q, a, b, c)
      if (!best || hit.distance < best.distance) best = { ...hit, triangle }
    })
    return best!
  }
}
