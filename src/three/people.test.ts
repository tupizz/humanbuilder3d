/** People made by the real workers, without a picture. */
import { expect, test, vi } from 'vitest'
import type { Anchors, Garment } from '../clothes/drape.ts'
import { createPerson } from '../index.ts'
import type { Made as Told } from '../worker/people.ts'
import { threaded, unseen, type Made } from './testing.ts'
import { soon } from './testing-box.ts'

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

test('a worker.js from before the lighter versions, kept by a browser, still shows people, and the console says what to do', { timeout: 240_000 }, async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const people = await unseen({ worker: () => {
    const real = threaded()(), old = { onmessage: null, onerror: null, postMessage: real.postMessage, terminate: real.terminate } as unknown as Worker
    real.onmessage = (event) => void ('levels' in event.data || old.onmessage?.(event))
    return old
  } })
  expect(await soon(people.add({ seed: 1 }))).toBe('came')
  expect(await soon(people.add({ seed: 2 }))).toBe('came')
  people.dispose()
  expect(warned.mock.calls.map(([said]) => said).filter((said) => /worker\.js.*older/.test(said))).toHaveLength(1)
  warned.mockRestore()
})

test('a page from before the lighter versions, with a worker.js of today, gets its people and hears of all its files', { timeout: 240_000 }, async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {}), made: Made[] = [], shares: number[] = []
  const people = await unseen({ progress: ({ part, share }) => void (part === 'files' && shares.push(share)), worker: () => {
    const worker = threaded(made)(), send = worker.postMessage.bind(worker) as (message: unknown, transfer?: Transferable[]) => void
    // that page knows four files
    worker.postMessage = ((message: { files?: Record<string, string> }, transfer?: Transferable[]) => { if (message.files) delete message.files['levels-1.bin']; send(message, transfer) }) as Worker['postMessage']
    return worker
  } })
  expect(await soon(people.add({ seed: 1 }))).toBe('came')
  people.dispose()
  expect(made.flatMap(({ said }) => said.map(({ what }) => what)).filter((what) => what === 'levels' || what === 'error')).toEqual([])
  expect(shares.at(-1)).toBe(1)
  warned.mockRestore()
})

/** What a worker.js of an earlier version, kept by a browser, says of somebody it made, out of what the one of today says. */
const EARLIER: Record<string, (made: Told) => Told> = {
  'does not send the new layers'({ outfit, ...made }) {
    const { layers: _, ...older } = outfit!
    return { ...made, outfit: older as Told['outfit'] }
  },
  'lays the clothes out as before'({ outfit, ...made }) {
    const lists = ({ start, vertex, share }: Anchors) => Array.from({ length: start.length - 1 }, (_, i) => Array.from(vertex.subarray(start[i], start[i + 1]), (v, k) => [v, share[start[i] + k]]))
    const before = <G extends Garment>({ from, turnedIn: { on, inward }, ...rest }: G) => ({ ...rest, from: lists(from), turnedIn: lists(on).map((on, i) => ({ on, inward: inward[i] })) })
    return { ...made, outfit: { ...outfit!, shirt: before(outfit!.shirt), trousers: before(outfit!.trousers) } as unknown as Told['outfit'] }
  },
  'does not measure how the skin bends': unbent,
  'does not measure how the skin bends, for clothes that are painted on it': ({ outfit: _, ...made }) => unbent(made),
}
function unbent({ whole, ...made }: Told): Told {
  const { body: { bend: _, ...body }, head: { bend: __, ...head } } = whole.paint
  return { ...made, whole: { ...whole, paint: { body, head } as Told['whole']['paint'] } }
}

test.each(Object.keys(EARLIER))('a worker.js that %s, kept by a browser, is refused at once, with what to do about it', { timeout: 240_000 }, async (how) => {
  const people = await unseen({ worker: () => {
    const real = threaded()(), old = { onmessage: null, onerror: null, postMessage: real.postMessage, terminate: real.terminate } as unknown as Worker
    real.onmessage = ({ data }) => void old.onmessage?.({ data: data.made ? { ...data, made: EARLIER[how](data.made) } : data } as MessageEvent)
    return old
  } })
  const says = /worker\.js .*another version.*Copy dist\/worker\.js and dist\/data again, or empty the cache/
  expect(await soon(people.add({ seed: 1 }))).toMatch(says)
  expect(await soon(people.add({ seed: 2 }))).toMatch(says)
  // nobody stands there who would stop the picture as soon as they crouch
  expect(people.humans.size).toBe(0)
  people.step(1 / 60)
  people.dispose()
})
