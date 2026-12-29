/** People who are seen before anybody knows how their hands lie on them, and fits that were made earlier. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { readFolds } from '../body/folds.ts'
import { restJoints } from '../body/rig.ts'
import { learnedSkin, readSkin } from '../body/skin.ts'
import { learnedMeasures } from '../person/learned.ts'
import type { Person } from '../person/person.ts'
import { solve } from '../person/solve.ts'
import { targets } from '../person/targets.ts'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { keyOf, markOf, pack, same, unpack } from './kept.ts'
import { skinOf } from './skin.ts'
import { version } from '../../tools/life-fits.ts'
import { fit, WAYS } from './touch.ts'
import { Waiting, type Someone } from './waiting.ts'

const FOLDS = await readFolds(readFileSync(new URL('../body/data/folds-2.bin', import.meta.url)))
const DATA = await readSkin(readFileSync(new URL('../body/data/person-2.bin', import.meta.url)))
const bodyOf = (person: Person) => {
  const asked = targets(person), body = solve(person, asked)
  return { rest: restJoints(learnedMeasures(person, asked, body)), skin: learnedSkin(DATA, body), scale: body.scale }
}
const deg = Math.PI / 180, SIDES = ['l', 'r'] as const
const touching = ({ life }: Someone) => Math.max(...SIDES.flatMap((s) => WAYS.map((w) => life!['moment'].hold[s][w])))
const spread = (v: number[]) => Math.max(...v) - Math.min(...v)
const [first] = cast(0), { rest, skin, scale } = bodyOf(first.person), FIT = fit(rest, skinOf(skin, rest, FOLDS, scale))

test.each([0, 1, 2])('group %i lives with loose arms until its hands are known', (number) => {
  const waiting = new Waiting(cast(number), true, undefined, undefined, here)
  for (const p of waiting.people) p.life!.loose()
  const seen = waiting.people.map(() => ({ hips: [] as number[], head: [] as number[], breath: [] as number[], elbow: 0, touching: 0 }))
  for (let i = 0; i < 50 * 60; i++) {
    waiting.step()
    waiting.people.forEach((p, k) => {
      seen[k].touching = Math.max(seen[k].touching, touching(p))
      const { l, r } = p.frame.angles
      // nor does an arm go up on its own to where a hand would lie
      seen[k].elbow = Math.max(seen[k].elbow, l!.arm!.elbow!, r!.arm!.elbow!)
      seen[k].hips.push(p.frame.com[0])
      seen[k].head.push((p.frame.angles.neck?.twist ?? 0) + (p.frame.angles.head?.twist ?? 0))
      seen[k].breath.push(p.frame.breath)
    })
  }
  for (const { hips, head, breath, elbow, touching } of seen) {
    expect(touching).toBe(0)
    expect(elbow).toBeLessThan(70 * deg)
    expect(spread(hips)).toBeGreaterThan(0.01)
    expect(spread(head)).toBeGreaterThan(5 * deg)
    expect(spread(breath)).toBeGreaterThan(0.5)
  }
}, 180_000)

test('whoever gets their hands first rests them first, without a jump', () => {
  const waiting = new Waiting(cast(0), true, undefined, undefined, here)
  for (const p of waiting.people) p.life!.loose()
  for (let i = 0; i < 10 * 60; i++) waiting.step()
  const [a, b, c] = waiting.people, elbow = () => SIDES.map((s) => a.frame.angles[s]!.arm!.elbow!)
  let last = elbow(), most = 0, rested = 0, others = 0
  a.life!.hands(FIT)
  for (let i = 0; i < 90 * 60; i++) {
    waiting.step()
    const now = elbow()
    most = Math.max(most, ...now.map((v, k) => Math.abs(v - last[k])))
    last = now
    rested = Math.max(rested, touching(a))
    others = Math.max(others, touching(b), touching(c))
  }
  expect(others).toBe(0)
  expect(rested).toBeGreaterThan(0.99)
  // an arm let go turns at most 3.6 radians a second
  expect(most).toBeLessThan(3.7 / 60)
}, 180_000)

test('a fit comes back from the file as it went in', () => {
  // as Node reads a file: a view into memory that others use too
  const mark = markOf(skin), file = pack('v', [{ key: 'a', mark, fit: FIT }]), [back] = unpack(Buffer.concat([Buffer.alloc(4), file]).subarray(4)).kept
  expect(back.key).toBe('a')
  expect(same(back.mark, mark)).toBe(true)
  const flat = (v: unknown): number[] => (typeof v === 'number' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : [])
  const were = flat(FIT), are = flat(back.fit)
  expect(are.length).toBe(were.length)
  expect(Math.max(...are.map((v, i) => Math.abs(v - were[i])))).toBeLessThan(1e-5)
})

test('a fit of another body or other clothes is told apart, another engine is not', () => {
  const mark = markOf(skin), clothes = { shirt: skin, trousers: skin }
  expect(same(mark, markOf({ positions: skin.positions.map((v) => v + 1e-6) }))).toBe(true)
  expect(same(mark, markOf(bodyOf({ ...first.person, height: first.person.height + 0.01 }).skin))).toBe(false)
  expect(same(mark, markOf(bodyOf({ ...first.person, fat: first.person.fat + 0.02 }).skin))).toBe(false)
  expect(same(mark, markOf(skin, clothes))).toBe(false)
  expect(same(markOf(skin, clothes), markOf(skin, { ...clothes, shirt: { positions: skin.positions.map((v) => v * 1.01) } }))).toBe(false)
})

test('the fits that come with the page are of its people and of the code as it is: else run node tools/life-fits.ts', () => {
  const file = unpack(readFileSync(new URL('./data/fits-1.bin', import.meta.url)))
  expect(file.version).toBe(version())
  expect(file.kept.map((k) => k.key)).toEqual(cast(0).map(({ person }) => keyOf(person, true)))
})
