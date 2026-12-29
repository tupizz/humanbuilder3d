/** People made by the real workers, without a picture. */
import { expect, test, vi } from 'vitest'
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
