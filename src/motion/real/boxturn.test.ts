/**
 * Somebody who has just taken a box is told to turn on the spot. Written from what went wrong: the order was lost without a word when they
 * had not walked with it yet. It could also turn them without the box, let go of it, or begin before they are up. And whoever turns looks
 * where they turn to, which put the face up to 28 mm into a box on that shoulder.
 */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { rotate } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { figure } from '../../../tools/preview/subjects/learned.ts'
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

test.each(Object.keys(FIVE).flatMap((who) => (who === 'man' ? ['r', 'l'] : ['r']).map((side) => [who, side] as [keyof typeof FIVE, 'l' | 'r'])))('%s turns to both sides with a box on the shoulder, %s, and keeps the face out of it', async (who, side) => {
  await from.bring('walk')
  await from.bring('crouch')
  const own = createPerson(1, FIVE[who] as PersonPatch), f = figure(own), m = move(createRig(measure(own)), own, from), thing: Thing = { size: [0.32, 0.24, 0.24], mass: 8, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  const has = m.take(thing, 'shoulder', side)
  for (let i = 0; i < 16 * FPS && has.state !== 'done'; i++) m.advance(1 / FPS)
  const looks: number[] = []
  // to the side of the box first, then back
  for (const by of side === 'r' ? [-2, 0] : [2, 0]) {
    let inside = 0, looked = 0
    m.command({ action: 'turn', heading: by })
    for (let i = 0; i < 4.5 * FPS; i++) {
      const { pose, world } = m.advance(1 / FPS), way = (n: string) => { const d = rotate(world.rotation[bone(n)], [0, 0, 1]); return Math.atan2(d[0], d[2]) }, off = way('head') - way('spine_03')
      looked = Math.max(looked, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) * 180 / Math.PI)
      if (i % 9) continue
      const p = f.pose(pose).positions, c = Math.cos(thing.yaw), s = Math.sin(thing.yaw), h = thing.size.map((v) => v / 2)
      for (let v = 0; v < p.length; v += 3) {
        const [x, y, z] = [0, 1, 2].map((k) => p[v + k] - thing.at[k]) as Vec3, deep = Math.min(h[0] - Math.abs(x * c - z * s), h[1] - Math.abs(y), h[2] - Math.abs(x * s + z * c))
        // what it lies on gives by twice as much, as in the test of a walk with it
        if (deep > 0) inside = Math.max(inside, y + h[1] < 0.035 ? deep / 2 : deep)
      }
    }
    expect(inside, `turning to ${by}`).toBeLessThan(0.012)
    looks.push(looked)
  }
  // away from it they still look where they go
  expect(looks[1]).toBeGreaterThan(14)
}, 240_000)
