/**
 * Whom the worker makes first when somebody touches the page right after it opened.
 * What could go wrong: whoever was made ahead and is asked for now learns only after all the others who may come; somebody new waits until a person nobody asked for is finished;
 * a finger waits for either; and with all that going ahead, whoever is only expected is never made, or half of somebody is lost.
 */
import { readFile } from 'node:fs/promises'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { createPerson } from '../person/person.ts'
import { threaded, type Made } from '../three/testing.ts'
import { workshop } from '../three/workshop.ts'

const real = globalThis.fetch
beforeAll(() => void (globalThis.fetch = async (url, ...more) => (String(url).startsWith('file:') ? new Response(new Uint8Array(await readFile(new URL(String(url))))) : real(url as string, ...more))))
afterAll(() => void (globalThis.fetch = real))

/** A shop, and what its worker has said of people so far, such as `made 2` for the second who was asked for. */
function opened() {
  const made: Made[] = [], shop = workshop({ worker: threaded(made) })
  const said = () => (made[0]?.said ?? []).filter(({ id }) => id !== undefined).map(({ what, id }) => `${what} ${id}`)
  const until = async (what: string) => { while (!said().includes(what)) await new Promise((next) => setTimeout(next, 2)) }
  const make = (seed: number, expected = false) => {
    const order = shop.make(createPerson(seed), { hung() {}, lids() {}, moves() {} }, { expected })
    order.built.catch(() => {})
    return order
  }
  return { shop, said, until, make }
}

test('whoever was made ahead and is asked for now has learnt to move before the others who may come are made', { timeout: 240_000 }, async () => {
  const { shop, said, until, make } = opened(), next = make(201, true)
  for (const seed of [202, 203, 204, 205]) make(seed, true)
  await until('made 1')
  next.wanted(true)
  await until('moves 1')
  // one of them may have been on the way already
  expect(said().filter((one) => one.startsWith('made')).length).toBeLessThanOrEqual(2)
  // and all of them come in the end, in their order
  await until('moves 5')
  shop.dispose()
  expect(said().filter((one) => one.startsWith('made'))).toEqual(['made 1', 'made 2', 'made 3', 'made 4', 'made 5'])
  expect(new Set(said()).size).toBe(said().length)
})

test('somebody new does not wait until a person nobody asked for is finished', { timeout: 240_000 }, async () => {
  const { shop, said, until, make } = opened()
  make(201)
  make(202, true)
  // the second one is begun as soon as the first has learnt
  await until('moves 1')
  await new Promise((next) => setTimeout(next, 30))
  make(203)
  await until('hung 3')
  expect(said()).not.toContain('made 2')
  await until('moves 2')
  shop.dispose()
})
