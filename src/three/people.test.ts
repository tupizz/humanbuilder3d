/** People made by the real workers, without a picture. */
import { BufferGeometry, type Mesh, type MeshPhysicalNodeMaterial } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import type { Anchors, Garment } from '../clothes/drape.ts'
import { createPerson, weigh } from '../index.ts'
import type { Human } from './people.ts'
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

test('a worker.js that lays the clothes out as before, kept by a browser, is refused at once, with what to do about it', { timeout: 240_000 }, async () => {
  const lists = ({ start, vertex, share }: Anchors) => Array.from({ length: start.length - 1 }, (_, i) => Array.from(vertex.subarray(start[i], start[i + 1]), (v, k) => [v, share[start[i] + k]]))
  const before = <G extends Garment>({ from, turnedIn: { on, inward }, ...rest }: G) => ({ ...rest, from: lists(from), turnedIn: lists(on).map((on, i) => ({ on, inward: inward[i] })) })
  const people = await unseen({ worker: () => {
    const real = threaded()(), old = { onmessage: null, onerror: null, postMessage: real.postMessage, terminate: real.terminate } as unknown as Worker
    real.onmessage = ({ data }) => {
      const worn = data.made?.outfit
      if (worn) data.made.outfit = { ...worn, shirt: before(worn.shirt), trousers: before(worn.trousers) }
      old.onmessage?.({ data } as MessageEvent)
    }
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
/** of how many people the workers have said how their clothes hang */
const hung = ({ made }: Somebody) => made.reduce((n, { said }) => n + said.filter(({ what }) => what === 'hung').length, 0)
/** Asks for another weight; `ready` waits until the workers have made that body and its clothes. */
const changed = (some: Somebody, weight: number) => {
  const { all, ana } = some, is = { over: false }, count = () => hung(some), before = count(), end = all.change(ana, { weight }).then(() => void (is.over = true))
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

/** where the clothes lie on somebody, metres, as the page draws them before the bones bend them */
const clothes = ({ object }: Human) => {
  const out: Float32Array[] = []
  object.traverse((o) => { const g = (o as Mesh).geometry; if (g?.hasAttribute('rest') && g.hasAttribute('cut')) out.push(g.getAttribute('position').array as Float32Array) })
  return out
}
const apart = (a: Float32Array, b: Float32Array) => { let sum = 0; for (let i = 0; i < a.length; i += 3) sum += Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]); return (3000 * sum) / a.length }

test('whoever waits for the box has the clothes of the new body as they learnt to move, like somebody whose hands were empty', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana, made } = some, leo = await all.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }, { at: [4, 0, 1], facing: 1 })
  await Promise.all([ana.ready, leo.ready])
  takes(some)
  const learnt = () => made.reduce((n, { said }) => n + said.filter(({ what }) => what === 'lap').length, 0)
  /** goes on until the workers have said all there is to say about so many people */
  const told = async (people: number) => { while (learnt() < people) { all.step(1 / 60); await new Promise((next) => setTimeout(next, 10)) } await settled() }
  await told(2)
  const end = Promise.all([all.change(ana, { weight: 95 }), all.change(leo, { weight: 95 })])
  await told(4)
  expect(weigh(leo.person)).toBeCloseTo(95, 0)
  expect(weigh(ana.person)).toBeCloseTo(64, 0)
  ana.do('put')
  steps(all, 8)
  await end
  await Promise.all([ana.ready, leo.ready])
  for (let i = 0; i < 40; i++) { all.step(1 / 20); await new Promise((next) => setTimeout(next, 5)) }
  const [a, b] = [clothes(ana), clothes(leo)]
  expect(a).toHaveLength(2)
  for (const i of [0, 1]) expect(apart(a[i], b[i]), 'mm').toBeLessThan(3)
  all.dispose()
})

test('somebody else whose place another one took leaves nothing behind while the box is up', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some
  takes(some)
  const gone = vi.spyOn(BufferGeometry.prototype, 'dispose'), ends: Promise<string>[] = []
  try {
    for (let i = 0; i < 3; i++) {
      const before = hung(some)
      ends.push(soon(all.change(ana, createPerson({ seed: 20 + i })), 120_000))
      // each is made before the next is asked for
      while (hung(some) === before) await new Promise((next) => setTimeout(next, 5))
      await settled()
      all.step(1 / 60)
    }
    expect(await Promise.all(ends.slice(0, 2))).toEqual(['came', 'came'])
    // a figure is some fifteen meshes; whoever is not made yet when the next wish comes has none
    expect(gone.mock.calls.length).toBeGreaterThan(10)
    expect(ana.has?.thing).toBe(box)
    ana.do('put')
    steps(all, 8)
    expect(await ends[2]).toBe('came')
    expect(ana.object.children).toHaveLength(1)
  } finally { gone.mockRestore() }
  all.dispose()
})

/*
 * What could go wrong when only a color changes: the body is made again, which takes seconds and ends what they do; it waits for empty hands; the color that was asked for before is forgotten, or shows
 * when a change that was on the way arrives; what the seed drew does not come back; a new body in new colors is dressed as the old one was; somebody else of the same seed changes with them.
 */
/** the colors of shirt and trousers that the graphics card is told, as three.js writes them */
const worn = ({ object }: Human) => {
  const out: string[] = []
  object.traverse((o) => { const { geometry: g, material } = o as Mesh; if (g?.hasAttribute('rest') && g.hasAttribute('cut')) out.push(`#${(material as MeshPhysicalNodeMaterial).color.getHexString()}`) })
  return out
}

test('another color is on at once: the same body goes on with what it does, with a box in its hands too, and the workers hear nothing', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana, made } = some, twin = await all.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }, { at: [4, 0, 1] }), drawn = worn(ana)
  await Promise.all([ana.ready, twin.ready])
  await settled()
  takes(some)
  const said = () => made.reduce((n, one) => n + one.said.length, 0), before = said(), [body] = ana.object.children, { person } = ana, job = ana.do('walk', { to: [3, 0, 3] })
  steps(all, 0.5, follows(some))
  expect(await soon(all.change(ana, {}, { shirt: '#7a2e2e' }), 5_000)).toBe('came')
  expect(worn(ana)).toEqual(['#7a2e2e', drawn[1]])
  expect(await soon(all.change(ana, {}, { trousers: 'navy' }), 5_000)).toBe('came')
  expect(worn(ana)).toEqual(['#7a2e2e', '#000080'])
  expect(ana.clothes).toEqual({ shirt: '#7a2e2e', trousers: 'navy' })
  expect(await soon(all.change(ana, {}, { shirt: undefined }), 5_000)).toBe('came')
  expect(worn(ana)).toEqual([drawn[0], '#000080'])
  expect(worn(twin)).toEqual(drawn)
  expect(ana.object.children[0]).toBe(body)
  expect(ana.person).toBe(person)
  expect(job.status).toBe('running')
  expect(said()).toBe(before)
  all.dispose()
})

test('a new body in new colors wears them, and the color asked for last is on when one that was on the way arrives', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some, drawn = worn(ana)
  await all.change(ana, { weight: 80 }, { shirt: '#7a2e2e' })
  expect(weigh(ana.person)).toBeCloseTo(80, 0)
  expect(worn(ana)).toEqual(['#7a2e2e', drawn[1]])
  await Promise.all([all.change(ana, { weight: 70 }, { shirt: '#2e7a4a' }), all.change(ana, {}, { trousers: 'navy' })])
  expect(weigh(ana.person)).toBeCloseTo(70, 0)
  expect(worn(ana)).toEqual(['#2e7a4a', '#000080'])
  expect(ana.object.children).toHaveLength(1)
  await all.change(ana, createPerson({ seed: 8 }))
  expect(ana.clothes).toEqual({ shirt: '#2e7a4a', trousers: 'navy' })
  expect(worn(ana)).toEqual(['#2e7a4a', '#000080'])
  all.dispose()
})
