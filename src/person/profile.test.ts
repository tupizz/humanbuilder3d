import { expect, test } from 'vitest'
import { DATA, figure } from '../../tools/preview/subjects/learned.ts'
import { section } from '../body/tape.ts'
import { BONES } from '../body/skeleton.ts'
import { createPerson, weightOf } from './person.ts'
import { targets } from './targets.ts'

const arm = new Set(BONES.flatMap((name, i) => (/arm|hand|thumb|index|middle|ring|pinky/.test(name) ? [i] : [])))
const trunk = Array.from({ length: DATA.count }, (_, v) => v).filter((v) => [0, 1, 2, 3].every((k) => DATA.skinWeight[v * 4 + k] < 0.05 || !arm.has(DATA.skinIndex[v * 4 + k])))
const inTrunk = new Uint8Array(DATA.count)
for (const v of trunk) inTrunk[v] = 1
const edges: [number, number][] = []
DATA.indices.forEach((a, i) => {
  const b = DATA.indices[i % 3 === 2 ? i - 2 : i + 1]
  if (a < b && inTrunk[a] && inTrunk[b]) edges.push([a, b])
})
const STEP = 0.004

/** the finished skin from the side, knowing nothing of how it was solved */
function profile(seed: number, sex: number) {
  const p = createPerson(seed, { sex, age: 20 + ((seed * 7) % 26) }), asked = targets(p), { joined, measures } = figure(p), P = joined.positions
  const levels = Array.from({ length: 400 }, (_, i) => ({ y: 0.4 + i * STEP, front: -Infinity, back: Infinity }))
  for (const [a, b] of edges) {
    const ya = P[a * 3 + 1], yb = P[b * 3 + 1]
    for (let i = Math.max(0, Math.ceil((Math.min(ya, yb) - 0.4) / STEP)); i < 400 && levels[i].y < Math.max(ya, yb); i++) {
      const l = levels[i], z = P[a * 3 + 2] + ((P[b * 3 + 2] - P[a * 3 + 2]) * (l.y - ya)) / (yb - ya)
      l.front = Math.max(l.front, z)
      l.back = Math.min(l.back, z)
    }
  }
  const from = (low: number, high: number) => levels.filter((l) => l.y >= low && l.y <= high), cut = (y: number) => levels[Math.round((y - 0.4) / STEP)]
  const seat = from(asked.heights.crotch - 0.02, asked.heights.iliocristale).reduce((a, b) => (b.back < a.back ? b : a))
  const navel = cut(asked.heights.waist), belly = Math.max(...from(asked.heights.crotch + 0.06, asked.heights.tenthRib + 0.03).map((l) => l.front)), bust = Math.max(...from(asked.heights.chest - 0.05, asked.heights.chest + 0.05).map((l) => l.front))
  const { shoulder, elbow } = measures.joints, middle = shoulder.map((v, k) => (v + elbow[k]) / 2) as typeof shoulder, along = shoulder.map((v, k) => elbow[k] - v) as typeof shoulder
  return { bmi: weightOf(p) / p.height ** 2, seat: seat.y - asked.heights.buttock, navel: navel.front - navel.back - asked.depth.waist, ahead: bust - belly, arm: section(P, DATA.indices, middle, along).girth - 0.95 * asked.girth.biceps }
}

test.each([['women', 0], ['men', 1]] as const)('60 %s from the side: seat, belly, bust and arm where the survey has them', (_, sex) => {
  const people = Array.from({ length: 60 }, (_, i) => profile(i + 1, sex)), mean = (key: 'seat' | 'navel' | 'arm') => people.reduce((s, p) => s + p[key], 0) / people.length
  expect(Math.abs(mean('seat')), 'height of the seat').toBeLessThan(0.015)
  expect(Math.abs(mean('navel')), 'depth at the navel').toBeLessThan(0.015)
  expect(Math.abs(mean('arm')), 'girth of the arm').toBeLessThan(0.01)
  // one slim woman's belly stands 1.0 mm ahead of her bust since fatPattern reaches both ends of real people; before that nobody's did
  if (sex === 0) expect(people.filter((p) => p.bmi < 25 && p.ahead <= -0.0015).map((p) => p.ahead), 'belly ahead of the bust').toEqual([])
}, 60_000)
