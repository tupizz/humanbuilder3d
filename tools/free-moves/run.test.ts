import { expect, test } from 'vitest'
import { mobile, posed, record, slide } from '../../src/motion/analyse.ts'
import { judge } from '../../src/motion/rules.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'
import { runner } from './run.ts'
import gait from '../../src/motion/real/data/gait.json' with { type: 'json' }
import { Known } from '../../src/motion/real/known.ts'

const rig = createRig(measure(runner))
test.each([[2.5, 162, 94], [3.5, 171, 109], [4.5, 183, 119]])('from standing at %f m/s and back without a single restricted sample', (speed, cadence, peak) => {
  const free = Known.running(gait)
  const film = record(rig, runner, [{ at: 0.5, command: { action: 'run', speed } }, { at: 8, command: { action: 'stop' } }], 14, 60, mobile(free))
  const steady = film.slice(6 * 60, 8 * 60), a = steady[0].frame, b = steady.at(-1)!.frame
  const steps = steady.filter(({ frame }, i) => i && frame.contact.l && !steady[i - 1].frame.contact.l)
  const rate = 120 * (steps.length - 1) / (steps.at(-1)!.frame.time - steps[0].frame.time)
  expect(Math.abs(rate - cadence)).toBeLessThan(8)
  expect(Math.abs((b.com[2] - a.com[2]) / (b.time - a.time) - speed)).toBeLessThan(0.15)
  expect(Math.abs(Math.max(...steady.map(m => m.leg.l.knee)) - peak)).toBeLessThan(10)
  expect(steady.some(m => !m.frame.contact.l && !m.frame.contact.r)).toBe(true)
  expect(film.at(-1)!.frame.state).toBe('stand')
  expect(slide(film)).toBeLessThan(0.005)
  const checks = judge(rig, posed(film), { like: 'run', still: { end: true } })
  expect(checks.filter(c => c.value > c.limit)).toEqual([])
})

test('the rear elbow clears the torso and the hands stay folded up during a steady run', () => {
  const film = record(rig, runner, [{ at: 0, command: { action: 'run', speed: 3.5 } }], 8, 60, mobile(Known.running(gait)))
  const arms = film.slice(-120).map(m => m.frame.angles.l!.arm!)
  const degrees = 180 / Math.PI
  expect(Math.min(...arms.map(a => a.flex!)) * degrees).toBeLessThan(-35)
  expect(arms.reduce((a, b) => a + b.elbow!, 0) * degrees / arms.length).toBeGreaterThan(98)
})
