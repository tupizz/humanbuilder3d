import { expect, test } from 'vitest'
import { fingers, people, turns } from './handoffs.ts'

test('both hands ease out of a point directly into speech', () => {
  const rows = people.map(p => fingers(p, 'point', 110))
  expect(rows.filter(r => !(r.wrist >= 0.65 && r.jump < 5))).toEqual([])
})

test('a forward point cancels the turn away from it, including a turn towards a destination', () => {
  const rows = people.flatMap(turns)
  expect(rows.filter(r => !(r.extra <= 25 && r.wrist >= 0.65))).toEqual([])
}, 90000)

test.each([94, 150])('fingers leave the knees smoothly when walking from a crouch at tick %i', change => {
  const rows = people.map(p => fingers(p, 'crouch', change))
  expect(rows.filter(r => !(r.pelvis <= 0.50 && r.speed >= 0.3 && r.jump < 5))).toEqual([])
})
