/** Every movement and every change between movements, on five bodies, against the rules. Failures are listed in docs/movement.md. */
import { describe, expect, test } from 'vitest'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { posed, record } from './analyse.ts'
import { JOINS, judge, seam } from './rules.ts'
import { FIVE, SCENES } from './scenarios.ts'
import { createRig } from './solver.ts'

describe.each(Object.entries(FIVE))('%s', (_, patch) => {
  const person = createPerson(1, patch), rig = createRig(measure(person))
  for (const { script, stretches } of SCENES) {
    const moments = record(rig, person, script, Math.max(...Object.values(stretches).map((s) => s.to!)))
    describe.each(Object.entries(stretches))('%s', (_, stretch) => {
      const findings = judge(rig, posed(moments), { ...stretch, ground: (x, z) => moments.mover.ground(x, z) })
      test.each(findings.map((f) => [f.check, f] as const))('%s', (_, f) => expect(f.value, f.at).toBeLessThanOrEqual(f.limit))
    })
  }
  describe.each(['walk', 'run'] as const)('one %s cycle into the next', (action) => {
    // the arms take three strides to come to a run, and those are not to repeat
    const joined = seam(rig, posed(record(rig, person, [{ at: 0.3, command: { action } }], 9.5, 240).slice(6 * 240)))
    test('has cycles to compare', () => expect(joined.cycles).toBeGreaterThan(1))
    test.each(Object.entries(JOINS[action]))('%s', (what, most) => expect(joined[what as keyof typeof JOINS.walk]).toBeLessThanOrEqual(most))
  })
})
