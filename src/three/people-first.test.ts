/**
 * Somebody touches the page as soon as there is a person on it.
 * What could go wrong: the weight does nothing until the exact body is made, because the worker that follows a finger is not ready; the answer comes, but later there is none, or the exact body never does;
 * somebody else who was made ahead comes only when they have learnt all, and so later than whoever was not.
 */
import { getEventListeners } from 'node:events'
import { expect, test } from 'vitest'
import { createPerson, weigh } from '../index.ts'
import { threaded, unseen, type Made } from './testing.ts'
import { steps } from './testing-box.ts'

const pause = (ms = 4) => new Promise((next) => setTimeout(next, ms))

// A long-lived signal must not keep an entire figure alive through a completed request.
test('adding someone releases all abort listeners as soon as they stand there', async () => {
  const people = await unseen(), { signal } = new AbortController()
  try {
    await people.add({ seed: 7 }, { signal })
    expect(getEventListeners(signal, 'abort')).toHaveLength(0)
  } finally { people.dispose() }
})

test('an urgent preparation comes before the person on screen finishes learning', async () => {
  const made: Made[] = [], people = await unseen({ worker: threaded(made) })
  try {
    const first = await people.add({ seed: 7 })
    await people.prepare([{ seed: 8 }], { sooner: true })
    expect(made[0].said.filter(one => one.what === 'made')).toHaveLength(2)
    expect(made[0].said.some(one => one.what === 'moves')).toBe(false)
    await first.ready
  } finally { people.dispose() }
})

test('an urgent request takes over an unfinished preparation without waiting for movement', async () => {
  const made: Made[] = [], people = await unseen({ worker: threaded(made) }), next = { seed: 7 }
  try {
    const idle = people.prepare([next])
    while (!made[0].said.some(one => one.what === 'made')) await pause()
    await people.prepare([next], { sooner: true })
    expect(made[0].said.some(one => one.what === 'moves')).toBe(false)
    const human = await people.add(next)
    await Promise.all([idle, human.ready])
    expect(made[0].said.filter(one => one.what === 'made')).toHaveLength(1)
  } finally { people.dispose() }
})

test('canceling a second caller leaves the first preparation available', async () => {
  const made: Made[] = [], people = await unseen({ worker: threaded(made) }), next = { seed: 7 }
  try {
    const idle = people.prepare([next]), stop = new AbortController(), shares: number[] = []
    const joined = people.prepare([next], { sooner: true, signal: stop.signal, progress: ({ share }) => shares.push(share) })
    stop.abort()
    const [result] = await Promise.allSettled([joined])
    const built = made[0].said.some(one => one.what === 'made')
    await idle
    await people.add(next)
    expect(result).toEqual({ status: 'rejected', reason: stop.signal.reason })
    expect(built).toBe(false)
    expect(shares).toEqual([])
    expect(made[0].said.filter(one => one.what === 'made')).toHaveLength(1)
  } finally { people.dispose() }
})

test('the weight answers a finger that comes with the first person, while they still learn to move', { timeout: 240_000 }, async () => {
  const made: Made[] = [], began = performance.now(), people = await unseen({ worker: threaded(made), hold: true }), ana = await people.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }), said = (what: string) => made[0].said.filter((one) => one.what === what).length
  const long = performance.now() - began
  // the two that make people, and the one that follows a finger: it opened its files meanwhile, so the first touch does not wait for them
  expect(made).toHaveLength(3)
  people.hold(ana)
  // the page draws them before anybody can touch it
  await pause(300)
  const seen = new Set<number>(), touch = (weight: number) => people.change(ana, { weight })
  // The finger does not rest, so whatever is seen is an answer to it. A slow computer answers later and learns later: what counts is which of the two comes first, and not when.
  // Whoever is made anew at each touch never learns. That is given up after twice the time that making them took; the answers need a fifth of it.
  for (let i = 0, from = performance.now(); seen.size < 4 && !said('moves') && performance.now() - from < 2 * long; i++) {
    void touch(65 + (i % 25))
    await pause(33)
    steps(people, 1 / 60)
    if (ana.shown !== ana.person) seen.add(Math.round(weigh(ana.shown)))
  }
  expect(said('moves')).toBe(0)
  expect(seen.size).toBe(4)
  // nobody else was made: what was seen came from the finger alone
  expect(said('made')).toBe(1)
  await touch(90)
  expect(weigh(ana.person)).toBeCloseTo(90, 1)
  expect(ana.shown).toBe(ana.person)
  await ana.ready
  people.dispose()
})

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

// A canceled order can still be in the cache before its promise rejects, or finish during upload.
// Use real workers and a renderer that accepts the upload without drawing.
test('canceling a preparation allows an immediate retry of the same request', { timeout: 240_000 }, async () => {
  const people = await unseen({ renderer: { isWebGPURenderer: true, compileAsync: async () => {}, backend: {} } as never })
  try {
    const person = createPerson({ seed: 7 }), first = new AbortController(), second = new AbortController()
    const canceled = people.prepare([person], { signal: first.signal })
    first.abort()
    const retry = people.prepare([person], {
      signal: second.signal, sooner: true, scene: {} as never,
      progress: ({ part, share }) => { if (part === 'upload' && share < 1) second.abort() },
    })
    const [one, two] = await Promise.allSettled([canceled, retry])
    expect(one).toMatchObject({ status: 'rejected', reason: first.signal.reason })
    expect(second.signal.aborted).toBe(true)
    expect(two).toMatchObject({ status: 'rejected', reason: second.signal.reason })
    expect((await people.add(person)).person).toEqual(person)
  } finally { people.dispose() }
})
