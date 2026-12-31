import { tracking } from './tracking.ts'
import { expect, test } from 'vitest'
import { createGaze } from '../../src/head/gaze.ts'
import { bone } from '../../src/body/skeleton.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { sample } from './check.ts'

test('the gaze controller has time to move the eyes and then the head before the pointing arm', () => {
  for (const p of sample) {
    const rig = createRig(measure(p)), { rest } = rig, pivot = rest[bone('head')]
    const face = { eyes: [rest[bone('eye_l')], rest[bone('eye_r')]] as const, pivot }
    const make = () => createGaze(p.seed, face, Math.max(0, p.age - 40) / 40)
    const gaze = make(), restGaze = make(), one = move(rig, p, here), still = move(rig, p, here)
    one.command({ action: 'point', to: () => [3, pivot[1], 4] })
    let eye = Infinity, head = Infinity, arm = Infinity
    for (let i = 0; i < 42; i++) {
      const a = gaze.advance(1 / 60, { finger: [3, pivot[1], 4] }), b = restGaze.advance(1 / 60, {})
      if (Math.abs(a.eyes[0].yaw - b.eyes[0].yaw) > 0.5) eye = Math.min(eye, i)
      if (Math.abs(a.head.yaw - b.head.yaw) > 0.2) head = Math.min(head, i)
      const delta = one.advance(1 / 60).angles.l!.arm!.flex! - still.advance(1 / 60).angles.l!.arm!.flex!
      if (Math.abs(delta) > 0.003) arm = Math.min(arm, i)
    }
    expect(eye, 'eyes on seed ' + p.seed).toBeLessThan(head)
    expect(head, 'head on seed ' + p.seed).toBeLessThan(arm)
    expect(arm).toBeLessThan(42)
  }
})

test('the eyes still face the world target when the torso, shoulder and head are turned', () => {
  const results = tracking()
  const worst = results.reduce((a, b) => a.error > b.error ? a : b)
  expect(worst.error, JSON.stringify(worst)).toBeLessThan(5)
}, 30000)
