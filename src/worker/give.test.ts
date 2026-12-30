/** What the worker gives away: it goes over without a copy, whole, and nobody misses it afterwards. */
import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { CURVE_FILES } from '../motion/where.ts'
import { createPerson } from '../person/person.ts'
import { threaded, type Made as Heard } from '../three/testing.ts'
import { memoryOf } from './give.ts'
import type { Answer, Made } from './people.ts'

const sent = <T>(message: T, ...gives: unknown[]): T => structuredClone(message, { transfer: memoryOf(...gives) })

test('memory that two arrays share goes over once, and both arrive', () => {
  const both = Float32Array.of(1, 2, 3, 4), message = { near: { a: both, b: new Uint8Array(both.buffer) }, far: [both] }
  const { near, far } = sent(message, message.near, message.far)
  expect([...near.a]).toEqual([1, 2, 3, 4])
  expect(near.b.buffer).toBe(near.a.buffer)
  expect(far[0].buffer).toBe(near.a.buffer)
  expect(both).toHaveLength(0)
})

test('an array that is only a part of its memory is copied, and whoever has the rest keeps it', () => {
  const all = Float32Array.of(1, 2, 3, 4, 5, 6), part = all.subarray(2, 4), own = Uint16Array.of(7, 8)
  const there = sent({ part, own }, part, own)
  expect([...there.part]).toEqual([3, 4])
  expect([...there.own]).toEqual([7, 8])
  expect([...all]).toEqual([1, 2, 3, 4, 5, 6])
  expect(own).toHaveLength(0)
})

test('nothing to give is no failure: a bald head, no beard, and what is not there at all', () => {
  const none = new Float32Array(0)
  expect(sent({ none, on: undefined }, { none, on: undefined }, undefined)).toEqual({ none: new Float32Array(0), on: undefined })
})

const beside = (path: string) => new URL(path, import.meta.url).href
const files = { 'person-2.bin': beside('../body/data/person-2.bin'), 'folds-2.bin': beside('../body/data/folds-2.bin'), 'head-1.bin': beside('../head/data/head-1.bin'), 'neck-1.bin': beside('../person/data/neck-1.bin'), 'levels-1.bin': beside('../levels/data/levels-1.bin') }
const curves = Object.fromEntries(CURVE_FILES.map((name) => [name, beside(`../motion/real/data/${name}`)]))
const bytes = (value: unknown): number => (ArrayBuffer.isView(value) ? value.byteLength : value && typeof value === 'object' ? Object.values(value).reduce((sum: number, one) => sum + bytes(one), 0) : 0)
/** How many things of a message are copied one by one: every object, list and number, an array of bytes being one. */
const things = (value: unknown): number => (value && typeof value === 'object' && !ArrayBuffer.isView(value) ? Object.values(value).reduce((sum: number, one) => sum + things(one), 1) : 1)
/** Every array and number of a message by its place in it, but for whose it is and how long the making took. */
function print(value: unknown, path = '', out: Record<string, unknown> = {}): Record<string, unknown> {
  if (ArrayBuffer.isView(value)) out[path] = `${value.constructor.name} ${value.byteLength} ${createHash('sha256').update(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)).digest('hex')}`
  else if (value && typeof value === 'object') for (const [key, one] of Object.entries(value)) print(one, `${path}.${key}`, out)
  else if (!/(Ms|\.id)$/.test(path)) out[path] = value
  return out
}

/*
 * What could go wrong when memory is given away: a step that comes later reads what is gone, and lids, clothes or lap come out empty; what everybody shares goes with the first person, and
 * the next one is broken; the copy comes back one day and nobody notices. The same person asked for again shows the first two: all that is said of them has to be the same, byte for byte.
 */
test('hair, lids and clothes come without a copy, and the same person made again is the same, byte for byte', { timeout: 240_000 }, async () => {
  const heard: Heard[] = [], worker = threaded(heard)(), said: Record<number, Record<string, unknown>> = { 1: {}, 2: {} }
  await new Promise<void>((yes, no) => {
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('error' in data) return no(new Error(data.error))
      if (!('id' in data) || data.id === undefined) return
      const [what, value] = Object.entries(data).find(([key]) => key !== 'id')!
      // to the byte, because what the worker still reads must stay; and at once, because a step that misses something says nothing and never ends
      try { expect({ [what]: heard[0].said.at(-1)!.given }).toEqual({ [what]: bytes('made' in data ? [data.made.hair.parts, data.made.roots] : value) }) } catch (why) { return no(why) }
      Object.assign(said[data.id], data)
      if ('lap' in data) data.id === 1 ? worker.postMessage({ make: createPerson(7), id: 2 }) : yes()
    }
    worker.onerror = ({ message }) => no(new Error(message))
    worker.postMessage({ files, curves })
    worker.postMessage({ alone: true })
    worker.postMessage({ make: createPerson(7), id: 1 })
  }).finally(() => worker.terminate())
  expect(Object.keys(said[1])).toEqual(['id', 'made', 'hung', 'lids', 'moves', 'lap'])
  expect(bytes((said[1] as { made: Made }).made.hair.parts)).toBeGreaterThan(5e6)
  expect(print(said[2])).toEqual(print(said[1]))
  // an object for every point of the cloth would hold both sides up for longer than all the arrays together
  expect(things((said[1] as { made: Made }).made)).toBeLessThan(5000)
})
