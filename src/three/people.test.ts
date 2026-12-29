/** People made by the real workers, without a picture. */
import { expect, test } from 'vitest'
import { createPerson, weigh } from '../index.ts'
import { threaded, unseen, type Made } from './testing.ts'

const soon = <T>(what: Promise<T>, ms = 30_000) => Promise.race([what.then(() => 'came', (why: Error) => why.message), new Promise<string>((no) => setTimeout(() => no('never settled'), ms))])
/** Waits until a worker has said something about somebody. */
const until = async (made: Made[], what: string) => { while (!made.some(({ said }) => said.some((one) => one.what === what))) await new Promise((next) => setTimeout(next, 5)) }

test('a group appears in the order it was asked for, and nobody learns before all are there', { timeout: 240_000 }, async () => {
  const made: Made[] = [], people = await unseen({ worker: threaded(made) }), order: number[] = []
  await Promise.all([1, 2, 3].map((seed) => people.add({ seed }).then(() => order.push(seed))))
  const { said } = made[0], hung = said.filter(({ what }) => what === 'hung'), taught = said.find(({ what }) => what === 'moves')
  people.dispose()
  expect(order).toEqual([1, 2, 3])
  expect(taught?.at ?? Infinity).toBeGreaterThan(hung[2].at)
})

test.each(['dispose', 'a worker that dies'])('whoever is on the way is not left waiting: %s', { timeout: 240_000 }, async (how) => {
  const made: Made[] = [], people = await unseen({ worker: threaded(made) }), here = await people.add({ seed: 1 })
  made[0].said.length = 0
  const adding = people.add({ seed: 2 }), changing = people.change(here, createPerson({ seed: 3 }))
  // the body is made, and the clothes do not hang yet
  await until(made, 'made')
  how === 'dispose' ? people.dispose() : made[0].die()
  // who is made when the worker dies stands there, with clothes that are fitted in every picture
  expect(await soon(adding)).toMatch(how === 'dispose' ? /disposed/ : /came/)
  // nobody is there to be changed any more, and nobody is left who could make the next one
  expect(await soon(changing)).toMatch(how === 'dispose' ? /came/ : /worker/)
  if (how !== 'dispose') expect(await soon(people.add({ seed: 4 }))).toMatch(/worker/)
  people.dispose()
})

/*
 * What could go wrong when a body is changed while its owner has something: the box is gone with the old body, or jumps; the new body comes while the box is still in the air;
 * the promise ends before anything changed, or never; somebody who takes a box while their new body is being made loses it; setting it down counts as broken off, or the change
 * takes the box away from whoever takes it again at once; of several changes an older one shows; somebody who is removed meanwhile comes back or keeps the promise waiting.
 */
const box = { size: [0.34, 0.28, 0.28], mass: 8 } as const, settled = () => new Promise((r) => setTimeout(r, 60))
async function somebody() {
  const made: Made[] = [], all = await unseen({ worker: threaded(made) })
  await all.bring('crouch')
  return { made, all, ana: await all.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }, { at: [2, 0, 1], facing: 1 }) }
}
type Somebody = Awaited<ReturnType<typeof somebody>>
const steps = (all: Somebody['all'], seconds: number, each?: () => void) => { for (let i = 0; i < seconds * 60; i++) { all.step(1 / 60); each?.() } }
const takes = ({ all, ana }: Somebody) => { const job = ana.do('take', { thing: box }); for (let i = 0; i < 1500 && job.status === 'running'; i++) all.step(1 / 60); expect(job.status).toBe('done') }
/** Sees to it that something never jumps from one picture to the next. */
const follows = ({ ana }: Somebody) => { let was: readonly number[] | undefined; return () => { const { has } = ana; expect(has?.thing).toBe(box); if (was) expect(Math.hypot(...has!.at.map((v, k) => v - was![k]))).toBeLessThan(0.02); was = has!.at } }
/** Asks for another weight; `ready` waits until the workers have made that body and its clothes. */
const changed = ({ all, ana, made }: Somebody, weight: number) => {
  const is = { over: false }, count = () => made.reduce((n, { said }) => n + said.filter(({ what }) => what === 'hung').length, 0), before = count(), end = all.change(ana, { weight }).then(() => void (is.over = true))
  return { is, end, ready: async () => { while (count() === before) await new Promise((next) => setTimeout(next, 5)); await settled() } }
}

test('somebody with a box keeps their body and the box until it is on the floor, and only then has the new one', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some
  takes(some)
  const old = ana.person, [body] = ana.object.children, { is, ready } = changed(some, 95)
  await ready()
  steps(all, 3, follows(some))
  await settled()
  expect(ana.person).toBe(old)
  expect(ana.object.children[0]).toBe(body)
  expect(is.over).toBe(false)
  const down = ana.do('put')
  let last: readonly number[] = [], had = true
  for (let i = 0; i < 1500 && ana.person === old; i++) {
    const at = ana.at
    all.step(1 / 60)
    if (ana.has) { last = ana.has.at; expect(ana.person).toBe(old) }
    had = !!ana.has
    expect(Math.hypot(...ana.at.map((v, k) => v - at[k]))).toBeLessThan(0.02)
  }
  await settled()
  expect(had).toBe(false)
  expect(last[1]).toBeCloseTo(0.14, 2)
  await expect(down.done).resolves.toBe('done')
  expect(is.over).toBe(true)
  expect(ana.person).not.toBe(old)
  expect(ana.object.children).toHaveLength(1)
  // and they go on in it
  takes(some)
  all.dispose()
})

test('a box taken while the new body is being made is not lost, nor one that is taken again as soon as it is down', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some, old = ana.person, { is, ready } = changed(some, 95)
  takes(some)
  await ready()
  steps(all, 1, follows(some))
  await settled()
  expect(ana.person).toBe(old)
  expect(is.over).toBe(false)
  const down = ana.do('put'), again = down.done.then(() => ana.do('take', { thing: box }))
  for (let i = 0; i < 900 && down.status === 'running'; i++) { all.step(1 / 60); await Promise.resolve() }
  expect(down.status).toBe('done')
  const job = await again
  expect(ana.person).not.toBe(old)
  for (let i = 0; i < 1500 && job.status === 'running'; i++) all.step(1 / 60)
  await settled()
  expect(job.status).toBe('done')
  expect(ana.has?.thing).toBe(box)
  expect(is.over).toBe(true)
  all.dispose()
})

test('of several changes that wait for the box only the last shows, and all of them end', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some
  takes(some)
  const seen = new Set<unknown>([ana.person]), first = changed(some, 95)
  await first.ready()
  const second = changed(some, 50)
  await second.ready()
  steps(all, 0.5, follows(some))
  expect(seen).toContain(ana.person)
  ana.do('put')
  steps(all, 15, () => seen.add(ana.person))
  await Promise.all([first.end, second.end])
  seen.add(ana.person)
  expect(seen.size).toBe(2)
  expect(weigh(ana.person)).toBeLessThan(60)
  all.dispose()
})

test('somebody with empty hands is changed at once, and somebody removed with a box ends the wait', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some, old = ana.person
  await all.change(ana, { weight: 80 })
  expect(ana.person).not.toBe(old)
  takes(some)
  const now = ana.person, { end, ready } = changed(some, 60)
  await ready()
  all.remove(ana)
  expect(await soon(end)).toBe('came')
  expect(ana.person).toBe(now)
  expect(ana.object.children).toHaveLength(0)
  all.dispose()
})
