/**
 * A tape measure for the mesh, and the radial correction that brings each measured ring to its target.
 * A tape spans hollows, so a girth is the perimeter of the ring's convex hull.
 */
import type { Measures } from '../person/measure.ts'
import { cross, dot, normalize, sub, type Vec3 } from '../person/vec.ts'

export function girth(positions: Float32Array, ring: ArrayLike<number>): number {
  const n = ring.length
  const points: Vec3[] = Array.from({ length: n }, (_, i) => [positions[ring[i] * 3], positions[ring[i] * 3 + 1], positions[ring[i] * 3 + 2]])
  // Newell's normal of the loop gives the plane the tape lies in
  const normal: Vec3 = [0, 0, 0]
  points.forEach((p, i) => {
    const q = points[(i + 1) % n]
    normal[0] += (p[1] - q[1]) * (p[2] + q[2])
    normal[1] += (p[2] - q[2]) * (p[0] + q[0])
    normal[2] += (p[0] - q[0]) * (p[1] + q[1])
  })
  const z = normalize(normal)
  const x = normalize(cross(z, Math.abs(z[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]))
  const y = cross(z, x)
  const flat = points.map((p) => [dot(sub(p, points[0]), x), dot(sub(p, points[0]), y)]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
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
  return hull.reduce((sum, p, i) => sum + Math.hypot(hull[(i + 1) % hull.length][0] - p[0], hull[(i + 1) % hull.length][1] - p[1]), 0)
}

/** Which girth each named ring of the cage should show. Relaxed limbs are a little under the flexed survey values. */
export function targets(m: Measures): Record<string, number> {
  const g = m.girth
  return { waist: g.waist, chest: g.chest, buttock: g.buttock, thigh: g.thigh, lowerThigh: g.lowerThigh, calf: g.calf, ankle: g.ankle, biceps: g.biceps * 0.915, forearm: g.forearm * 0.93, wrist: g.wrist }
}
