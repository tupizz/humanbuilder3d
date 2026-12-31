/** node tools/free-moves/handoff-clearance.ts
 * Nearest signed distance in mm from either hand's skin vertices to the deformed
 * thigh and knee triangles on the way up. A negative value is inside the skin.
 * The full scan looks within 65 mm. This cannot detect crossings between sampled vertices. */
import { Box3, Triangle, Vector3 } from 'three'
import { bone, BONES } from '../../src/body/skeleton.ts'
import type { Pose } from '../../src/body/pose.ts'
import { figure, type Figure } from '../preview/subjects/learned.ts'
import { handoff, people } from './handoffs.ts'

export function probe(f: Figure, reach = 0.03) {
  const { indices, skinIndex, skinWeight, positions } = f.joined
  const names = Array.from({ length: positions.length / 3 }, (_, v) => {
    let best = 4 * v
    for (let j = best + 1; j < 4 * v + 4; j++) if (skinWeight[j] > skinWeight[best]) best = j
    return BONES[skinIndex[best]]
  })
  const hand = names.flatMap((n, i) => /^(hand|thumb|index|middle|ring|pinky)_/.test(n) ? [i] : [])
  const leg = names.map(n => /^(thigh|calf)_/.test(n))
  const triangles: number[] = []
  for (let i = 0; i < indices.length; i += 3) if (leg[indices[i]] && leg[indices[i + 1]] && leg[indices[i + 2]]) triangles.push(i)
  const tri = new Triangle(), box = new Box3(), point = new Vector3(), nearest = new Vector3(), normal = new Vector3()
  const distances = new Float64Array(hand.length)
  const knees = ['l', 'r'].map(s => bone('calf_' + s))
  return (pose: Pose) => {
    const { positions: skin, world } = f.pose(pose)
    const byHeight = new Map<number, number[]>()
    distances.fill(reach)
    for (const [i, v] of hand.entries()) {
      const y = Math.floor(skin[v * 3 + 1] / reach)
      if (!byHeight.has(y)) byHeight.set(y, [])
      byHeight.get(y)!.push(i)
    }
    for (const t of triangles) {
      tri.a.fromArray(skin, indices[t] * 3)
      tri.b.fromArray(skin, indices[t + 1] * 3)
      tri.c.fromArray(skin, indices[t + 2] * 3)
      box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c).expandByScalar(reach)
      for (let y = Math.floor(box.min.y / reach); y <= Math.floor(box.max.y / reach); y++) {
        const row = byHeight.get(y)
        if (!row) continue
        for (const i of row) {
          point.fromArray(skin, hand[i] * 3)
          if (!box.containsPoint(point)) continue
          tri.closestPointToPoint(point, nearest)
          const d = point.distanceTo(nearest)
          if (d < Math.abs(distances[i])) distances[i] = point.sub(nearest).dot(tri.getNormal(normal)) < 0 ? -d : d
        }
      }
    }
    let thigh = reach, knee = reach
    for (const [i, d] of distances.entries()) if (d < reach) {
      point.fromArray(skin, hand[i] * 3)
      if (knees.some(k => point.distanceTo(nearest.fromArray(world.position[k])) < 0.14)) knee = Math.min(knee, d)
      else thigh = Math.min(thigh, d)
    }
    return { knee: knee * 1000, thigh: thigh * 1000 }
  }
}

if (import.meta.main) for (const person of people) {
  const gap = probe(figure(person), 0.065)
  for (const change of [94, 150]) {
    const { mind, tick } = handoff(person, 'crouch', change), rows = []
    for (let t = 0; t < change + 180; t++) {
      tick(t)
      if (t >= change - 1) rows.push({ t, ...gap(mind.pose(1).pose) })
    }
    console.log(JSON.stringify({ seed: person.seed, change, rows }))
  }
}
