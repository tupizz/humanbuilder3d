import { expect, test } from 'vitest'
import { descent, fitting } from '../../tools/clothes/sections.ts'
import { rearFlare } from '../../tools/clothes/shorts.ts'

test('the rear hem on heavy thighs follows the last 40 mm of the leg', () => {
  const subject = descent('15', 12), fit = fitting(subject, true)
  for (const name of ['walk', 'run', 'stairs']) {
    const samples = subject.all.filter(row => row.name === name)
    expect(samples.length).toBe(12)
    let peak = -Infinity
    for (const { pose } of samples) {
      const worn = fit(pose)
      for (const left of [true, false]) {
        peak = Math.max(peak, rearFlare(worn, left))
      }
    }
    expect.soft(peak, name + ' flare in mm').toBeLessThan(10)
  }
})
