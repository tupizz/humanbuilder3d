/**
 * What the library makes of orders that come at a bad moment. What went wrong, and is tried here: somebody on their way to a place is asked to take what they cannot, and walks on
 * for ever; the same with the files on their way, or that never come; a turn after a word to put something down never ends; and people of 60 and over stop short of every place.
 */
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { CURVE_FILES, curves, type CurveFile } from '../motion/moves.ts'
import { measure } from '../person/measure.ts'
import { createPerson, type PersonPatch } from '../person/person.ts'
import type { Job } from './act.ts'
import { Mind } from './mind.ts'

const files = Object.fromEntries(CURVE_FILES.map((n) => [n, n])) as Record<CurveFile, string>, held: { yes(v: unknown): void; no(why: Error): void }[] = []
const read = (n: string) => JSON.parse(readFileSync(new URL(`../motion/real/data/${n}`, import.meta.url), 'utf8')) as unknown
const here = curves(files, async (n) => read(n))
/** the curves of taking wait until somebody lets them in, or turns them away */
const later = () => curves(files, (n) => (n === 'acts.json' ? new Promise((yes, no) => held.push({ yes, no })) : Promise.resolve(read(n))))
const settled = () => new Promise((r) => setTimeout(r, 20))
const someone = async (patch: PersonPatch = { sex: 1, age: 30, height: 1.78 }, from = here, seed = 1) => {
  await from.bring('walk')
  if (from === here) await from.bring('crouch')
  const person = createPerson(seed, patch), mind = new Mind(person, measure(person), {}, from)
  mind.tick()
  return mind
}
const go = (mind: Mind, seconds: number) => { for (let i = 0; i < seconds * 60; i++) mind.tick() }
const until = (mind: Mind, job: Job, most = 25) => { for (let i = 0; i < most * 60 && job.status === 'running'; i++) mind.tick() }
const box = { size: [0.34, 0.28, 0.28], mass: 8 } as const, long = { size: [0.6, 0.2, 0.2], mass: 4 } as const

let said: ReturnType<typeof vi.spyOn>
beforeEach(() => { said = vi.spyOn(console, 'error').mockImplementation(() => {}); held.length = 0 })
afterEach(() => { said.mockRestore() })

test.each([
  ['what is too heavy', undefined, { thing: { size: [0.34, 0.28, 0.28], mass: 90 } }],
  ['a box too long for the shoulder', long, { to: 'shoulder' }],
  ['a second thing', box, { thing: { size: [0.3, 0.3, 0.3], mass: 2 } }],
] as const)('somebody on their way who is asked for %s goes on to the place and stops there', async (_, has, how) => {
  const mind = await someone()
  if (has) until(mind, mind.do('take', { thing: has }))
  const walk = mind.do('walk', { to: [0, 0, 3] })
  go(mind, 1)
  const take = mind.do('take', how as never)
  expect(take.status).toBe('interrupted')
  expect(take.error).toBeInstanceOf(Error)
  expect(walk.status).toBe('running')
  until(mind, walk)
  await expect(walk.done).resolves.toBe('done')
  go(mind, 5)
  expect(Math.abs(mind.at[2] - 3)).toBeLessThan(0.45)
  expect(mind.doing).toBe('stand')
  expect(mind.has?.thing).toBe(has)
})

test('what they are about to take is still taken when they are asked for something they cannot take', async () => {
  const mind = await someone(), take = mind.do('take', { thing: box })
  mind.tick()
  const no = mind.do('take', { thing: { size: [0.34, 0.28, 0.28], mass: 90 } })
  expect(no.status).toBe('interrupted')
  until(mind, take)
  await expect(take.done).resolves.toBe('done')
  expect(mind.has?.thing).toBe(box)
})

test.each(['come late', 'never come'])('somebody on their way who is asked for a box whose files %s does not walk on for ever', async (how) => {
  const mind = await someone(undefined, later())
  mind.do('walk', { to: [0, 0, 3] })
  go(mind, 1)
  const take = mind.do('take', { thing: box })
  go(mind, 10)
  expect(mind.doing).toBe('stand')
  expect(mind.at[2]).toBeLessThan(3)
  how === 'come late' ? held[0].yes(read('acts.json')) : held[0].no(new Error('404'))
  await settled()
  until(mind, take)
  await expect(take.done).resolves.toBe(how === 'come late' ? 'done' : 'interrupted')
  if (how === 'never come') expect(take.error?.message).toContain('acts.json')
  go(mind, 2)
  expect(mind.doing).toBe('stand')
})

test('what is too heavy is refused at once also before the files of taking are here, and they go on to the place', async () => {
  const mind = await someone(undefined, later()), walk = mind.do('walk', { to: [0, 0, 3] })
  go(mind, 1)
  for (const [thing, to] of [[{ size: [0.34, 0.28, 0.28], mass: 90 }, undefined], [{ size: [0.08, 0.12, 0.08], mass: 9 }, 'hand']] as const) {
    const take = mind.do('take', { thing, to })
    expect(take.status).toBe('interrupted')
    expect(take.error?.message).toMatch(/up to \d+(\.\d+)? kg/)
  }
  expect(held).toHaveLength(0)
  until(mind, walk)
  await expect(walk.done).resolves.toBe('done')
  expect(Math.abs(mind.at[2] - 3)).toBeLessThan(0.45)
})

test('on the stairs nothing is taken also before the files of taking are here, and they go on up', async () => {
  const from = later()
  await from.bring('stairs')
  const mind = await someone(undefined, from), climb = mind.do('stairs', { direction: 'up', count: 8 })
  go(mind, 3.5)
  const take = mind.do('take', { thing: box })
  expect(take.status).toBe('interrupted')
  expect(take.error?.message).toMatch(/stairs/)
  until(mind, climb)
  await expect(climb.done).resolves.toBe('done')
  expect(mind.at[1]).toBeGreaterThan(1.2)
})

test('what is too deep for the arms says how deep would do, and that is so', async () => {
  const mind = await someone(), take = async (deep: number) => { const job = mind.do('take', { thing: { size: [0.34, 0.28, deep], mass: 8 } }); until(mind, job); return { how: await job.done, says: job.error?.message } }
  const no = await take(0.9)
  expect(no.how).toBe('interrupted')
  const most = Number(/too deep for these arms: up to (\d+) cm/.exec(no.says ?? '')?.[1])
  expect(most).toBeGreaterThan(30)
  expect(most).toBeLessThan(90)
  expect((await take(most / 100)).how).toBe('done')
})

test.each([
  ['put', 0.05], ['put', 0.3], ['put', 1.5], ['shoulder', 0.05], ['shoulder', 0.3], ['shoulder', 1.5],
] as const)('a turn asked for soon after "%s" (%f s) gets there, and ends', async (what, after) => {
  const mind = await someone()
  until(mind, mind.do('take', { thing: box }))
  if (what === 'put') mind.do('put', {})
  else mind.do('take', { to: 'shoulder' })
  go(mind, after)
  const turn = mind.do('turn', { to: 2 })
  until(mind, turn, 30)
  await expect(turn.done).resolves.toBe('done')
  expect(Math.abs(mind.facing - 2)).toBeLessThan(0.06)
})

test('a second "put" while it goes down ends with it, and the next box stays in the hands', async () => {
  const mind = await someone()
  until(mind, mind.do('take', { thing: box }))
  mind.do('put', {})
  go(mind, 2)
  const second = mind.do('put', {})
  until(mind, second)
  await expect(second.done).resolves.toBe('done')
  expect(mind.free).toBe(true)
  until(mind, mind.do('take', { thing: box }))
  go(mind, 5)
  expect(mind.has?.thing).toBe(box)
})

const tin = { size: [0.08, 0.12, 0.08], mass: 1 } as const
/** nobody goes anywhere for so many seconds once every order has ended */
const stays = (mind: Mind, seconds = 8) => { go(mind, 2); const [x, , z] = mind.at; go(mind, seconds); expect(mind.doing).toBe('stand'); expect(Math.hypot(mind.at[0] - x, mind.at[2] - z)).toBeLessThan(0.1) }
test.each([
  ['a box', box, 'belly', { to: [0, 0, 2] }], ['a box', box, 'belly', { heading: 0 }], ['a tin', tin, 'hand', { to: [0, 0, 2] }],
] as const)('told to put %s down, to walk and to put it down again, they put it down and stay', async (_, thing, to, walk) => {
  const mind = await someone()
  until(mind, mind.do('take', { thing, to }))
  mind.do('put', {})
  go(mind, 1.5)
  mind.do('walk', walk as never)
  go(mind, 0.5)
  const put = mind.do('put', {})
  until(mind, put)
  await expect(put.done).resolves.toBe('done')
  expect(mind.has).toBeUndefined()
  stays(mind)
})

test.each([['woman of 78', { sex: 0, age: 78, height: 1.58 }], ['man of 72', { sex: 1, age: 72, height: 1.75 }]] as const)('a %s told to go somewhere while a tin is on its way to the floor goes there afterwards', async (_, who) => {
  const mind = await someone(who)
  until(mind, mind.do('take', { thing: tin, to: 'hand' }))
  mind.do('put', {})
  go(mind, 1)
  const walk = mind.do('walk', { to: [0, 0, 2] })
  until(mind, walk, 30)
  await expect(walk.done).resolves.toBe('done')
  expect(Math.abs(mind.at[2] - 2)).toBeLessThan(0.45)
  stays(mind)
})

test('whoever gives up on a place stands still after that', async () => {
  const mind = await someone(), { mover } = mind as unknown as { mover: { command(c: { action: string }): void } }, says = mover.command.bind(mover)
  // an engine that does what it is told only after the order has ended
  const heard: { action: string }[] = []
  mover.command = (c) => void heard.push(c)
  const walk = mind.do('walk', { to: [2, 0, 0] })
  until(mind, walk, 6)
  expect(walk.status).toBe('interrupted')
  expect(walk.error?.message).toContain('did not get to')
  for (const c of heard) says(c)
  stays(mind, 3)
})

test('people of 70 and over end about as often short of the place as past it, as the young do', async () => {
  const off = async (age: number) => {
    let sum = 0, n = 0
    for (const seed of [1, 2, 3, 4]) for (const far of [3.1, 3.7, 4.3]) {
      const mind = await someone({ age }, here, seed), job = mind.do('walk', { to: [0, 0, far] })
      until(mind, job)
      sum += mind.at[2] - far
      n++
    }
    return sum / n
  }
  expect(Math.abs(await off(30))).toBeLessThan(0.1)
  expect(Math.abs(await off(72))).toBeLessThan(0.1)
})
