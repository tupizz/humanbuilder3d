/**
 * What is asked of the worker for a face, and what is no longer.
 * What could go wrong: whoever is on the stage waits for the mouths of those who left it; a mouth that comes too late goes to somebody else; the bin is emptied of the one who is still
 * waited for; somebody whose mouth could not be made never gets another try; the page waits for ever for a mouth that nobody makes.
 */
import { expect, it, vi } from 'vitest'
import { createPerson } from '../../person/person.ts'
import type { Placed } from '../../person/whole.ts'
import { threaded, type Made } from '../../three/testing.ts'
import { workshop, type Feeling } from '../../three/workshop.ts'
import { createFeelings } from './feelings.ts'
import type { Figure } from './figure.ts'

const [ana, bia, eva] = [101, 102, 103].map((seed) => createPerson(seed)), head = { head: { origin: [0, 1.6, 0] }, size: 1 } as never, at: Placed = { origin: [0, 1.6, 0], size: 1 }
/** somebody who stands there and takes a mouth in one go */
const stands = () => { const got: Feeling[] = []; return { got, figure: { level: { now: 0 }, *feeling(one: Feeling) { got.push(one) }, express() {} } as unknown as Figure } }
function bench() {
  const orders: { seed: number; yes(one: Feeling): void; no(why: Error): void; forgotten: boolean }[] = [], failed = vi.fn()
  const feelings = createFeelings((person) => {
    const order = { seed: person.seed, forgotten: false } as (typeof orders)[number], feeling = new Promise<Feeling>((yes, no) => ((order.yes = yes), (order.no = no)))
    orders.push(order)
    return { feeling, forget: () => void (order.forgotten = true) }
  }, failed)
  return { orders, failed, feelings }
}
const soon = () => new Promise((next) => setTimeout(next))

it('forgets the mouths of all who left before they came, and keeps that of whoever is there', async () => {
  const { orders, feelings } = bench(), [first, second, third] = [stands(), stands(), stands()]
  feelings.feel('laugh', 1)
  feelings.wear(first.figure, ana, head)
  feelings.wear(second.figure, bia, head)
  feelings.wear(third.figure, eva, head)
  expect(orders.map(({ seed, forgotten }) => [seed, forgotten])).toEqual([[101, true], [102, true], [103, false]])
  for (const { yes } of orders) yes({} as Feeling)
  await soon()
  for (let i = 0; i < 3; i++) feelings.advance(1 / 60)
  expect([first, second, third].map(({ got }) => got.length)).toEqual([0, 0, 1])
  // what has come is nothing to forget
  feelings.end()
  expect(orders[2].forgotten).toBe(false)
})

it('forgets it with the tab, and nobody waits for it any more', async () => {
  const { orders, failed, feelings } = bench()
  feelings.wear(stands().figure, ana, head)
  feelings.feel('smile', 1)
  feelings.end()
  expect(orders.map(({ forgotten }) => forgotten)).toEqual([true])
  orders[0].no(new Error('too late'))
  await feelings.ready
  expect(failed).not.toHaveBeenCalled()
})

it('tries again with the next wish after a mouth could not be made', async () => {
  const { orders, failed, feelings } = bench(), one = stands()
  feelings.wear(one.figure, ana, head)
  feelings.feel('smile', 1)
  orders[0].no(new Error('no mouth'))
  await soon()
  expect(failed).toHaveBeenCalledOnce()
  expect(feelings.advance(1 / 60)).toBeUndefined()
  feelings.feel('laugh', 1)
  orders[1].yes({} as Feeling)
  await soon()
  feelings.advance(1 / 60)
  expect(one.got.length).toBe(1)
})

it('makes whom somebody waits for, then the last mouth when the ones before it were forgotten, and then who is only expected', async () => {
  const made: Made[] = [], real = globalThis.fetch, { readFile } = await import('node:fs/promises')
  globalThis.fetch = async (url, ...more) => (String(url).startsWith('file:') ? new Response(new Uint8Array(await readFile(new URL(String(url))))) : real(url as string, ...more))
  const shop = workshop({ worker: threaded(made) }), later = { lids() {}, moves() {} }, make = (seed: number, expected = false) => { const order = shop.make(createPerson(seed), later, { painted: true, expected }); return { ...order, came: order.built.then(({ id }) => id) } }
  const maybe = make(201, true), sure = make(202, true), orders = [ana, bia, eva].map((person) => shop.feel(person, at)), last = make(203)
  orders[0].forget()
  orders[1].forget()
  // somebody asked for them after all
  sure.wanted()
  expect((await orders[2].feeling).mouth.parts.upper.positions.length).toBeGreaterThan(1000)
  expect(made.flatMap(({ said }) => said).filter(({ what }) => what === 'mouth').length).toBe(1)
  const [expected, wanted, added] = await Promise.all([maybe, sure, last].map(({ came }) => came)), order = made.flatMap(({ said }) => said).filter(({ what }) => what === 'mouth' || what === 'made').map(({ what, id }) => (what === 'mouth' ? what : id))
  expect(order).toEqual([wanted, added, 'mouth', expected])
  shop.dispose()
  globalThis.fetch = real
}, 60_000)
