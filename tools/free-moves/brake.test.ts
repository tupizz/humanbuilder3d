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
