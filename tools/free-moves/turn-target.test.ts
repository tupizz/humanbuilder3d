import { expect, test } from 'vitest'
import { bone } from '../../src/body/skeleton.ts'
import { forward } from '../../src/body/pose.ts'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { gesture } from '../../src/motion/real/gesture.ts'
import { deg, wrap } from '../../src/motion/real/legs.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'
import { distance, type Vec3 } from '../../src/person/vec.ts'
import { bodies, target } from './boundaries.ts'

test('the turn still follows a new target after the pointing hand has been chosen', () => {
  const p = bodies[0], m = measure(p)
  for (const tick of [22, 150, 165, 180]) {
    const a = new Mind(p, m, {}, here), to = { at: target(150) }
    const hands = () => {
      const { position } = forward(m.rest as Vec3[], a.pose(1).pose)
      return [position[bone('hand_l')], position[bone('hand_r')]]
    }
    a.do('point', { to })
    for (let t = 0; t < tick; t++) a.tick()
    const heading = a.facing
    to.at = target(heading / deg)
    let last = hands(), jump = 0, early = 0
    for (let t = 0; t < 310; t++) {
      a.tick()
      const now = hands()
      for (const i of [0, 1]) {
        jump = Math.max(jump, distance(last[i], now[i]))
        if (tick === 22 && Math.abs(wrap(a.facing - heading)) > 15 * deg) early = Math.max(early, now[i][1])
      }
      last = now
    }
    expect.soft(early / p.height, String(tick)).toBeLessThan(0.65)
    expect.soft(Math.abs(wrap(a.facing - heading)) / deg, String(tick)).toBeLessThan(16)
    expect.soft(jump, String(tick)).toBeLessThan(0.12)
    expect.soft(Math.max(...last.map(v => v[1])) / p.height).toBeGreaterThan(0.7)
  }
})

test('a reach cancelled before choosing a hand needs no further target sample', () => {
  const p = bodies[0], rig = createRig(measure(p)), start = move(rig, p, here).current
  const file = here.known!.gestures.point!
  const play = gesture(rig, p.seed, file.pieces, { action: 'point', to() { throw Error('target removed') } }, file.point)
  play.stop()
  expect(play.advance(start, 1 / 60)).toBe(start)
})
