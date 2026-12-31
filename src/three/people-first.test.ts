/**
 * Somebody touches the page as soon as there is a person on it.
 * What could go wrong: somebody else who was made ahead comes only when they have learnt all, and so later than whoever was not.
 */
import { expect, test } from 'vitest'
import { createPerson } from '../index.ts'
import { threaded, unseen, type Made } from './testing.ts'

const pause = (ms = 4) => new Promise((next) => setTimeout(next, ms))

test('whoever was made ahead and is asked for before they have learnt all comes as soon as they can stand there', { timeout: 240_000 }, async () => {
  const made: Made[] = [], people = await unseen({ worker: threaded(made) }), ana = await people.add({ seed: 7 }), next = createPerson({ seed: 8 }), said = (what: string) => made[0].said.filter((one) => one.what === what).length
  await ana.ready
  const ahead = people.prepare([next])
  while (said('made') < 2) await pause()
  await people.change(ana, next)
  expect(ana.person.seed).toBe(8)
  expect(said('moves')).toBe(1)
  // they learn while they stand there
  await ana.ready
  expect(said('moves')).toBe(2)
  await ahead
  people.dispose()
})

test('of three people asked for in a row the last one does not wait for those in between, who are kept for later', { timeout: 240_000 }, async () => {
  const made: Made[] = [], people = await unseen({ worker: threaded(made) }), ana = await people.add({ seed: 7 }), three = [8, 9, 10].map((seed) => createPerson({ seed })), said = (what: string) => made[0].said.filter((one) => one.what === what).length
  await ana.ready
  const ahead = people.prepare(three), ends: Promise<void>[] = []
  for (const one of three) {
    ends.push(people.change(ana, one))
    await pause(20)
  }
  await Promise.all(ends)
  expect(ana.person.seed).toBe(10)
  // the first of all, the last of the three, and at most one who was nearly there
  expect(said('made')).toBeLessThanOrEqual(3)
  await ahead
  expect(said('made')).toBe(4)
  // nobody is made again
  await people.change(ana, three[0])
  expect(ana.person.seed).toBe(8)
  expect(said('made')).toBe(4)
  people.dispose()
})
