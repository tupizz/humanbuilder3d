/** People made by the real workers, without a picture. */
import { expect, test } from 'vitest'
import { createPerson } from '../index.ts'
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
