import { expect, test } from 'vitest'
import { deg } from '../../src/motion/real/legs.ts'
import { bodies, target } from './boundaries.ts'
import { raised } from './orbit.ts'

test.each([-1, 1])('the hand comes up during a pursuit from behind, direction %i', sign => {
  const seconds = bodies.map(p => raised(p, t => target(sign * (180 + t * 1.3 / (3 * deg)))) / 60)
  expect(Math.min(...seconds), JSON.stringify(seconds)).toBeGreaterThan(10)
})
