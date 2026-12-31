import { expect, test } from 'vitest'
import { figure } from '../preview/subjects/learned.ts'
import { handoff, people } from './handoffs.ts'
import { probe } from './handoff-clearance.ts'

// The earlier lap checks stop while the hands are still above the knees.
// The first step can swing one hand back in through the side of the thigh.
test.each([94, 150])('both hands clear the legs through the first step after tick %i', change => {
  const contacts = []
  for (const p of people) {
    const gap = probe(figure(p)), { mind, tick } = handoff(p, 'crouch', change)
    for (let t = 0; t < change + 120; t++) {
      tick(t)
      if (t < change || (t - change) % 6) continue
      const { knee, thigh } = gap(mind.pose(1).pose)
      if (!(knee >= 0 && thigh >= 0)) contacts.push({ seed: p.seed, t, knee, thigh })
    }
  }
  expect(contacts).toEqual([])
}, 120000)
