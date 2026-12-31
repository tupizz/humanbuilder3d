import { expect, test } from 'vitest'
import { forward } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { createPerson } from '../../src/person/person.ts'
import { figure } from '../preview/subjects/learned.ts'
import { handoff, people } from './handoffs.ts'
import { probe } from './handoff-clearance.ts'

test.each([5, 13])('the speaking hand clears the knee as the person rises, seed %i', seed => {
  const p = createPerson(seed), f = figure(p), gap = probe(f), mind = new Mind(p, f.measures, {}, here)
  mind.do('crouch', {})
  for (let t = 0; t < 60; t++) mind.tick()
  mind.do('talk', {})
  let clearance = Infinity, highest = 0
  for (let t = 0; t < 180; t++) {
    mind.tick()
    const pose = mind.pose(1).pose, { knee, thigh } = gap(pose)
    const { position } = forward(f.rest, pose)
    highest = Math.max(highest, position[bone('hand_l')][1], position[bone('hand_r')][1])
    clearance = Math.min(clearance, knee, thigh)
  }
  expect(highest / p.height).toBeGreaterThan(0.65)
  expect(clearance).toBeGreaterThanOrEqual(0)
})

// The earlier lap checks stop while the hands are still above the knees.
// The first step can swing one hand back in through the side of the thigh.
// One person per test: a slow machine needs two minutes for all of them.
test.each(people.flatMap(p => [94, 150].map(change => ({ p, seed: p.seed, change }))))('both hands clear the legs through the first step, seed $seed after tick $change', ({ p, change }) => {
  const contacts = [], gap = probe(figure(p)), { mind, tick } = handoff(p, 'crouch', change)
  for (let t = 0; t < change + 180; t++) {
    tick(t)
    if (t < change) continue
    const { knee, thigh } = gap(mind.pose(1).pose)
    if (!(knee >= 0 && thigh >= 0)) contacts.push({ t, knee, thigh })
  }
  expect(contacts).toEqual([])
}, 60000)
