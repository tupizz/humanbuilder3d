/** Cross sections of the drawn clothes. Measurements are in millimetres. */
import { forward, skin, skinMatrices, type Pose } from '../../src/body/pose.ts'
import { createCharacter, personOf } from '../../src/character/character.ts'
import { at, type Garment } from '../../src/clothes/drape.ts'
import { separate } from '../../src/clothes/bend.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { learning, lying, moving } from '../../src/clothes/moves.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { atOnce } from '../../src/clothes/ride.ts'
import { usual } from '../../src/clothes/usual.ts'
import { here } from '../../src/motion/analyse.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, cut, data, folds, plan } from '../levels/people.ts'
import { bodies } from './cases.ts'
import { poses } from './poses.ts'

export const subjects = ['seed7', '7', '3', '14', '15']
export const plain = (id: string) => createCharacter({
  person: id === 'seed7' ? { seed: 7, height: 1.68, weight: 64 } : bodies[Number(id)],
  clothes: { top: { color: '#bd624c' }, bottom: { color: '#374365' } },
})
export function descent(id: string, hz = 60) {
  const person = personOf(plain(id)), shape = shapeWhole(data, base, plan, person)
  const all = poses(person, shape.measures, hz), down = all.filter((p) => p.name === 'crouch')
  const hip = (pose: Pose) => forward(shape.measures.rest as Vec3[], pose).position[at('pelvis')][1]
  const start = hip(down[0].pose), end = hip(down.at(-1)!.pose)
  const steps = [30, 60, 100].map((percent) => {
    const goal = start + (end - start) * percent / 100
    const step = down.reduce((a, b) => Math.abs(hip(a.pose) - goal) < Math.abs(hip(b.pose) - goal) ? a : b)
    return { ...step, percent, height: hip(step.pose) }
  })
  return { person, shape, steps, all, down }
}

const design = patterns(data, cut)
export function fitting(subject: ReturnType<typeof descent>, short = false) {
  const { person, shape: { body, measures, scale } } = subject
  const worn = outfit(design({ short, long: false, sock: undefined, shoe: 'plain' }), body, measures)
  const { shirt, trousers, rest } = worn, first = shirt.positions.length
  const exact = lying(worn, body, measures, folds, scale), split = short && separate(trousers)
  const learned = moving(atOnce(learning(worn, body, measures, folds, scale, usual(measures, person, here))))
  return (pose: Pose) => {
    const J = forward(rest, pose), matrices = skinMatrices(rest, J)
    const cloth = new Float32Array(first + trousers.positions.length), need = learned(pose, cloth)
    if (need) {
      const p = exact(pose)
      cloth.forEach((x, i) => { cloth[i] += need * (p[i] - x) })
    }
    if (split) split(cloth.subarray(first), J.position as Vec3[], matrices)
    const points = (g: Garment, start: number) => skin(cloth.subarray(start, start + g.positions.length), g.skinIndex, g.skinWeight, matrices)
    return { J: J.position as Vec3[], worn, high: points(shirt, 0), low: points(trousers, first) }
  }
}

type Point = { y: number; z: number; h: number }
type Segment = [Point, Point]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const distance = (a: Point, b: Point) => Math.hypot(a.y - b.y, a.z - b.z)
function section(g: Garment, p: Float32Array, x: number, front: boolean) {
  const lines: Segment[] = []
  for (let t = 0; t < g.outerIndices; t += 3) {
    const ends: Point[] = []
    for (let i = 0; i < 3; i++) {
      const a = g.indices[t + i] * 3, b = g.indices[t + (i + 1) % 3] * 3
      if ((p[a] > x) === (p[b] > x) || (front && g.positions[a + 2] < 0)) continue
      const w = (x - p[a]) / (p[b] - p[a])
      ends.push({ y: lerp(p[a + 1], p[b + 1], w), z: lerp(p[a + 2], p[b + 2], w), h: lerp(g.positions[a + 1], g.positions[b + 1], w) })
    }
    if (ends.length === 2) lines.push(ends as Segment)
  }
  return lines
}
function trace(lines: Segment[]) {
  const sorted = lines.flat().sort((a, b) => a.h - b.h)
  const arc = [sorted[0]]
  let next = 0.005
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1], b = sorted[i], d = distance(a, b)
    while (d >= next) {
      arc.push({ y: lerp(a.y, b.y, next / d), z: lerp(a.z, b.z, next / d), h: lerp(a.h, b.h, next / d) })
      next += 0.005
    }
    next -= d
  }
  return arc
}
function gap(p: Point, lines: Segment[]) {
  return Math.min(...lines.map(([a, b]) => {
    const t = Math.max(0, Math.min(1, ((p.y - a.y) * (b.y - a.y) + (p.z - a.z) * (b.z - a.z)) / (distance(a, b) ** 2 || 1)))
    return Math.hypot(p.y - lerp(a.y, b.y, t), p.z - lerp(a.z, b.z, t))
  }))
}

/** The middle profile passes through the waist. The two others pass through
 * the thighs, a third of the way from each hip to its knee. */
export function profile({ J, worn, high, low }: ReturnType<ReturnType<typeof fitting>>) {
  const cutAt = (x: number) => trace(section(worn.shirt, high, x, true))
  const center = cutAt((J[at('thigh_l')][0] + J[at('thigh_r')][0]) / 2)
  const sides = ['l', 'r'].map((s) => {
    const x = lerp(J[at('thigh_' + s)][0], J[at('calf_' + s)][0], 1 / 3)
    const thigh = section(worn.trousers, low, x, false)
    const points = cutAt(x).slice(0, 21)
    return { points, gaps: points.map((p) => gap(p, thigh) * 1000) }
  })
  const sag = 1000 * ((sides[0].points[0].y + sides[1].points[0].y) / 2 - center[0].y)
  const radii: number[] = []
  for (let i = 4; i + 4 < center.length && center[i].h < center[0].h + 0.35; i++) {
    const a = center[i - 4], b = center[i], c = center[i + 4]
    const twice = Math.abs((b.z - a.z) * (c.y - a.y) - (b.y - a.y) * (c.z - a.z))
    radii.push(500 * distance(a, b) * distance(b, c) * distance(a, c) / twice)
  }
  const radius = Math.min(...radii)
  return { radius, sag, sides, center, radii, gap: Math.max(...sides.flatMap((s) => s.gaps)) }
}

if (import.meta.main) {
  console.log('body,percent,frame,radius_mm,sag_mm,left_hem_mm,right_hem_mm,max_gap_mm')
  for (const id of process.argv.slice(2).length ? process.argv.slice(2) : subjects) {
    const subject = descent(id), fit = fitting(subject)
    for (const { pose, percent, frame } of subject.steps) {
      const { radius, sag, sides, gap, center, radii } = profile(fit(pose))
      console.log([id, percent, frame, ...[radius, sag, ...sides.map((s) => s.gaps[0]), gap].map((v) => v.toFixed(2))].join(','))
      if (process.env.DETAIL && percent === 100) {
        console.log('center y,z by height', center.filter((_, i) => i % 3 === 0).slice(0, 22).map(({ y, z, h }) => [h, y, z].map((d) => Math.round(d * 1000)).join('/')).join(' '))
        console.log('radii', radii.map(Math.round).join(' '), 'gaps', sides[0].gaps.map(Math.round).join(' '))
      }
      if (percent >= 60 && !(radius >= 40 && sag > 0 && gap < 15)) process.exitCode = 1
    }
  }
}
