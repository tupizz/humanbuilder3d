import { expect, test } from 'vitest'
import { descent, fitting, profile, subjects } from '../../tools/clothes/sections.ts'

test.each(subjects)('T-shirt and shorts on body %s rounds the belly and rests on both thighs', (id) => {
  const subject = descent(id), fit = fitting(subject, true)
  for (const { pose, percent } of subject.steps) {
    const { radius, sag, gap } = profile(fit(pose))
    expect(radius, `radius at ${percent}%`).toBeGreaterThanOrEqual(40)
    if (percent >= 60) {
      expect(sag).toBeGreaterThan(0)
      expect(gap).toBeLessThan(15)
    }
  }
}, 60000)
