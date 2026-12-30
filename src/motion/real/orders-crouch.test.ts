/** Orders for somebody who is down with the hands on the knees. */
import { expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson } from '../../person/person.ts'
import { known } from '../analyse.ts'
import { createRig } from '../solver.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import { go } from './testing-orders.ts'

// hands on the knees were written down as they lay there, with the room they keep from the body, and got that room a second time
test.each([['walk', { action: 'walk' }], ['turn', { action: 'turn', heading: 2 }], ['run', { action: 'run' }]] as const)('told to %s out of a crouch nobody has a hand that jumps', (_, order) => {
  const wrong: string[] = []
  for (const seed of [5, 12, 20, 25, 34, 35, 1, 2, 3, 4]) for (const down of [0.9, 2.6]) {
    const own = createPerson(seed), m = new People(createRig(measure(own)), own, known, drawOf(seed)), at = () => ['hand_l', 'hand_r', 'pelvis'].map((n) => [...m.current.world.position[bone(n)]])
    m.advance(1)
    m.command({ action: 'crouch' })
    go(m, down)
    m.command(order)
    let was = at(), before: number[][] | undefined, far = 0
    go(m, 5, () => {
      // how each hand goes past the hips in this tick, against the tick before: one that falls from the knee is quick, and quick for many ticks. In the walk that follows it is up to 3 cm for people whose hands never jumped
      const now = at(), goes = [0, 1].map((i) => now[i].map((v, k) => v - was[i][k] - (now[2][k] - was[2][k])))
      if (before) far = Math.max(far, ...goes.map((v, i) => Math.hypot(...v.map((c, k) => c - before![i][k]))))
      before = goes
      was = now
    })
    if (far > 0.032) wrong.push(`person ${seed} after ${down} s: ${(100 * far).toFixed(1)} cm`)
  }
  expect(wrong).toEqual([])
}, 120_000)
