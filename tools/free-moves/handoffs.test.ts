import { expect, test } from 'vitest'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson } from '../../src/person/person.ts'
import { fingerPeak, fingers, people, turns } from './handoffs.ts'

test.each([60, 130])('open fingers leave the knees smoothly when speech begins at tick %i', change => {
  const rows = [1, 2, 3, 5, 8, 11, 13, 21, 34].map(seed => {
    const p = createPerson(seed), mind = new Mind(p, measure(p), {}, here)
    mind.do('crouch', {})
    for (let i = 0; i < change; i++) mind.tick()
    expect(mind.doing).toBe('crouch')
    const talk = mind.do('talk', {})
    const peak = fingerPeak(mind)
    expect(talk.status).toBe('running')
    return { seed, ...peak }
  })
  expect(rows.filter(r => r.jump >= 5)).toEqual([])
})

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
