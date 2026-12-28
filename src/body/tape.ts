/**
 * Measures a finished mesh the way an anthropometrist would, knowing nothing of how it was built:
 * cut it with a plane and take the outline nearest a point.
 */
import { cross, dot, normalize, sub, type Vec3 } from '../person/vec.ts'

export interface Outline {
  /** tape around the outline, which spans hollows */
  girth: number
  /** extent along world x and z */
  width: number
  depth: number
}

export function section(positions: Float32Array, indices: Uint32Array, point: Vec3, normal: Vec3): Outline {
  const n = normalize(normal)
  const at = (v: number): Vec3 => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]
  const side = (v: number) => (positions[v * 3] - point[0]) * n[0] + (positions[v * 3 + 1] - point[1]) * n[1] + (positions[v * 3 + 2] - point[2]) * n[2]
  const cuts = new Map<string, Vec3>()
  const links = new Map<string, string[]>()
  const cut = (a: number, b: number): string => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`
    if (!cuts.has(key)) {
      const da = side(a), db = side(b), p = at(a), q = at(b), t = da / (da - db)
      cuts.set(key, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t])
    }
    return key
  }
  const over = new Uint8Array(positions.length / 3)
  for (let v = 0; v < over.length; v++) over[v] = +(side(v) > 0)
  for (let t = 0; t < indices.length; t += 3) {
    if (over[indices[t]] === over[indices[t + 1]] && over[indices[t]] === over[indices[t + 2]]) continue
    const tri = [indices[t], indices[t + 1], indices[t + 2]]
    const keys: string[] = []
    for (let k = 0; k < 3; k++) if (over[tri[k]] !== over[tri[(k + 1) % 3]]) keys.push(cut(tri[k], tri[(k + 1) % 3]))
    if (keys.length !== 2) continue
    for (const [a, b] of [keys, [keys[1], keys[0]]]) links.set(a, [...(links.get(a) ?? []), b])
  }
  let best: Vec3[] = [], nearest = Infinity
  const seen = new Set<string>()
  for (const start of links.keys()) {
    if (seen.has(start)) continue
    const stack = [start], loop: Vec3[] = []
    seen.add(start)
    while (stack.length) {
      const key = stack.pop()!
      loop.push(cuts.get(key)!)
      for (const next of links.get(key)!) if (!seen.has(next)) seen.add(next), stack.push(next)
    }
    if (loop.length < 8) continue
    const centre = loop.reduce<Vec3>((s, p) => [s[0] + p[0] / loop.length, s[1] + p[1] / loop.length, s[2] + p[2] / loop.length], [0, 0, 0])
    const away = Math.hypot(...sub(centre, point))
    if (away < nearest) (nearest = away), (best = loop)
  }
  const x = normalize(cross(n, Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]))
  const y = cross(n, x)
  const flat = best.map((p) => [dot(sub(p, point), x), dot(sub(p, point), y)]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: number[][]) => {
    const hull: number[][] = []
    for (const p of list) {
      while (hull.length > 1 && turn(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop()
      hull.push(p)
    }
    hull.pop()
    return hull
  }
  const hull = [...half(flat), ...half([...flat].reverse())]
  const extent = (c: number) => Math.max(...best.map((p) => p[c])) - Math.min(...best.map((p) => p[c]))
  return { girth: hull.reduce((s, p, i) => s + Math.hypot(hull[(i + 1) % hull.length][0] - p[0], hull[(i + 1) % hull.length][1] - p[1]), 0), width: extent(0), depth: extent(2) }
}
