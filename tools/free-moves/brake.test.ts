import { expect, test } from 'vitest'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { createPerson } from '../../src/person/person.ts'
import { measure } from '../../src/person/measure.ts'

test('waving at 9.4 m in a 12 m run brakes exactly as an explicit stop', () => {
  const p = createPerson(11), m = measure(p)
  const stop = new Mind(p, m, {}, here), wave = new Mind(p, m, {}, here)
  for (const a of [stop, wave]) {
    a.do('run', { to: [0,0,12] })
    for (let i = 0; i < 600 && a.at[2] < 9.4; i++) a.tick()
    expect(a.at[2]).toBeGreaterThanOrEqual(9.4)
  }
  stop.do('stop', {})
  const job = wave.do('wave', {})
  for (let i = 0; i < 1200; i++) {
    stop.tick()
    wave.tick()
  }
  expect(job.status).toBe('running')
  expect(wave.at[2]).toBeCloseTo(stop.at[2], 1)
  expect(wave.doing).toBe('stand')
})

test('a wave cancels the old pace even before the first tick of a run to a place', () => {
  for (const seed of [3, 7, 11]) for (const steps of [0, 1, 2]) {
    const p = createPerson(seed), a = new Mind(p, measure(p), {}, here)
    a.do('walk', { speed: 1.3 })
    for (let i = 0; i < 120; i++) a.tick()
    const run = a.do('run', { to: [0, 0, 12] })
    for (let i = 0; i < steps; i++) a.tick()
    const wave = a.do('wave', {})
    for (let i = 0; i < 402; i++) a.tick()
    expect.soft([a.doing, run.status, wave.status], JSON.stringify({ seed, steps, z: a.at[2] }))
      .toEqual(['stand', 'interrupted', 'running'])
  }
})
