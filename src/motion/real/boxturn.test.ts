/**
 * Somebody who has just taken a box is told to turn on the spot. Written from what went wrong: the order was lost without a word when they
 * had not walked with it yet. It could also turn them without the box, let go of it, or begin before they are up.
 */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import { CURVE_FILES, curves, move, type CurveFile, type Thing } from '../moves.ts'
import { FIVE } from '../scenarios.ts'
import { createRig } from '../solver.ts'

const FPS = 60
const files = Object.fromEntries(CURVE_FILES.map((n) => [n, n])) as Record<CurveFile, string>
const from = curves(files, async (n) => JSON.parse(readFileSync(new URL(`data/${n}`, import.meta.url), 'utf8')))

test.each([['belly', 'once they have it'], ['belly', 'on the way up'], ['shoulder', 'once they have it'], ['shoulder', 'on the way up']] as const)('who has a box at the %s turns on the spot, told %s, and the box turns with them', async (to, when) => {
  await from.bring('walk')
  await from.bring('crouch')
  const own = createPerson(1, FIVE.man as PersonPatch), m = move(createRig(measure(own)), own, from), thing: Thing = { size: [0.32, 0.24, 0.24], mass: 8, at: [0, 0, 0], yaw: 0, roll: 0 }
  const go = (s: number) => { for (let i = 0; i < s * FPS; i++) m.advance(1 / FPS) }
  /** where the box is from the feet, seen by who has it */
  const seen = () => { const { l, r } = m.current.step, x = thing.at[0] - (l.x + r.x) / 2, z = thing.at[2] - (l.z + r.z) / 2, h = m.current.heading; return [x * Math.cos(h) - z * Math.sin(h), x * Math.sin(h) + z * Math.cos(h)] }
  go(0.1)
  const has = m.take(thing, to)
  if (when === 'on the way up') go(3)
  else for (let i = 0; i < 16 * FPS && has.state !== 'done'; i++) m.advance(1 / FPS)
  if (when === 'on the way up') expect(has.state).not.toBe('done')
  m.command({ action: 'turn', heading: 2 })
  go(when === 'on the way up' ? 14 : 5)
  expect(has.state).toBe('done')
  expect(m.current.state).toBe('stand')
  expect(m.current.heading).toBeCloseTo(2, 1)
  expect(m.has).toBe(thing)
  const [side, ahead] = seen()
  expect(Math.abs(side)).toBeLessThan(to === 'belly' ? 0.05 : 0.3)
  if (to === 'belly') expect(ahead).toBeGreaterThan(0.15)
})
