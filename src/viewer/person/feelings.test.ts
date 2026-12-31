/**
 * What is asked of the worker for a face, and what is no longer.
 * What could go wrong: whoever is on the stage waits for the mouths of those who left it; a mouth that comes too late goes to somebody else; the bin is emptied of the one who is still
 * waited for; somebody whose mouth could not be made never gets another try, or gets one in every picture; the page waits for ever for a mouth that nobody makes; whoever is too
 * small to show anything takes the time of the others; people somebody waits for come after a mouth, or a mouth after people whom nobody has asked for yet.
 */
import { expect, it, vi } from 'vitest'
import { createPerson } from '../../person/person.ts'
import type { Placed } from '../../person/whole.ts'
import { threaded, type Made } from '../../three/testing.ts'
import { workshop, type Feeling } from '../../three/workshop.ts'
import { createFeelings, wishOf } from './feelings.ts'
import type { Figure } from './figure.ts'

const [ana, bia, eva] = [101, 102, 103].map((seed) => createPerson(seed)), head = { head: { origin: [0, 1.6, 0] }, size: 1 } as never, at: Placed = { origin: [0, 1.6, 0], size: 1 }
/** somebody who stands there and takes a mouth in one go */
const stands = (near = true) => { const got: Feeling[] = [], figure = { level: { now: 0 }, near, *feeling(one: Feeling) { got.push(one) }, express() {} }; return { got, figure: figure as unknown as Figure & { near: boolean } } }
type Feelings = ReturnType<typeof createFeelings>
/** as many pictures as it takes to know whether somebody is near */
const pictures = (feelings: Feelings, many = 4) => { for (let i = 0; i < many; i++) feelings.advance(1 / 60) }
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
  for (const [{ figure }, person] of [[first, ana], [second, bia], [third, eva]] as const) {
    feelings.wear(figure, person, head)
    pictures(feelings)
  }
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
  pictures(feelings)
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
  pictures(feelings)
  orders[0].no(new Error('no mouth'))
  await feelings.ready
  expect(failed).toHaveBeenCalledOnce()
  pictures(feelings)
  expect(orders.length).toBe(1)
  expect(feelings.advance(1 / 60)).toBeUndefined()
  feelings.feel('laugh', 1)
  pictures(feelings)
  orders[1].yes({} as Feeling)
  await soon()
  feelings.advance(1 / 60)
  expect(one.got.length).toBe(1)
})

it('asks for the mouth of somebody small in the picture once they are near, and lets nobody think it has come before', async () => {
  const { orders, feelings } = bench(), one = stands(false)
  let ready = false
  feelings.wear(one.figure, ana, head)
  feelings.feel('laugh', 1)
  void feelings.ready.then(() => (ready = true))
  pictures(feelings, 30)
  await soon()
  expect([orders.length, ready]).toEqual([0, false])
  one.figure.near = true
  pictures(feelings, 1)
  expect(orders.length).toBe(1)
  orders[0].yes({} as Feeling)
  await soon()
  expect(ready).toBe(true)
  // who was let go of before they came near asks for nothing
  const other = stands(false)
  feelings.wear(other.figure, bia, head)
  feelings.feel(null, 1)
  await feelings.ready
  other.figure.near = true
  pictures(feelings)
  expect(orders.length).toBe(1)
})

it('fits no mouth to another body of a face that is at rest, and one to the body of a face that is still on its way there', async () => {
  const { orders, feelings } = bench()
  feelings.wear(stands().figure, ana, head)
  feelings.feel('laugh', 1)
  pictures(feelings)
  orders[0].yes({} as Feeling)
  await soon()
  pictures(feelings, 120)
  feelings.feel(null, 1)
  pictures(feelings, 6)
  feelings.wear(stands().figure, { ...ana, fat: 0.4 }, head)
  pictures(feelings)
  expect(orders.length).toBe(2)
  orders[1].yes({} as Feeling)
  await soon()
  pictures(feelings, 240)
  feelings.wear(stands().figure, { ...ana, fat: 0.5 }, head)
  pictures(feelings, 30)
  expect(orders.length).toBe(2)
  feelings.feel('smile', 1)
  pictures(feelings)
  expect(orders.length).toBe(3)
})

it('makes whom somebody waits for, then the last mouth when the ones before it were forgotten, and then who is only expected', async () => {
  const made: Made[] = [], real = globalThis.fetch, { readFile } = await import('node:fs/promises')
  globalThis.fetch = async (url, ...more) => (String(url).startsWith('file:') ? new Response(new Uint8Array(await readFile(new URL(String(url))))) : real(url as string, ...more))
  const shop = workshop({ worker: threaded(made) }), later = { lids() {}, moves() {} }, make = (seed: number, expected = false) => { const order = shop.make(createPerson(seed), later, { painted: true, expected }); return { ...order, came: order.built.then(({ id }) => id) } }
  const maybe = make(201, true), sure = make(202, true), orders = [ana, bia, eva].map((person) => shop.feel(person, at)), last = make(203)
  orders[0].forget()
  orders[1].forget()
  // somebody asked for them after all
  sure.wanted(true)
  expect((await orders[2].feeling).mouth.parts.upper.positions.length).toBeGreaterThan(1000)
  expect(made.flatMap(({ said }) => said).filter(({ what }) => what === 'mouth').length).toBe(1)
  const [expected, wanted, added] = await Promise.all([maybe, sure, last].map(({ came }) => came)), order = made.flatMap(({ said }) => said).filter(({ what }) => what === 'mouth' || what === 'made').map(({ what, id }) => (what === 'mouth' ? what : id))
  expect(order).toEqual([wanted, added, 'mouth', expected])
  shop.dispose()
  globalThis.fetch = real
}, 60_000)

it('takes mood and force from the address, and all of the force for what is no number', () => {
  const of = (address: string) => { const { mood, amount } = wishOf(new URLSearchParams(address)); return [mood, amount] }
  expect(['', '?mood=laugh', '?mood=toString&force=0.5', '?mood=smile&force=abc', '?mood=smile&force=7', '?mood=smile&force=-1'].map(of)).toEqual([[null, 1], ['laugh', 1], [null, 0.5], ['smile', 1], ['smile', 1], ['smile', 0]])
})

it('asks for a mouth for a picture as well, in which time stands still', () => {
  const { orders, feelings } = bench()
  feelings.wear(stands().figure, ana, head)
  feelings.feel('laugh', 1)
  for (let i = 0; i < 4; i++) feelings.advance(0)
  expect(orders.length).toBe(1)
})
