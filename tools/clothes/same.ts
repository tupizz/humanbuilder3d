/**
 * Holds the clothes against those of another checkout, byte by byte, and times both: `node --expose-gc tools/clothes/same.ts <folder of the other checkout> [rounds] [people]`.
 *   git archive <commit> src tools package.json | tar -x -C out/older && ln -s "$PWD/node_modules" out/older/node_modules
 * Five bodies in shirt and trousers and two of them in sports clothes: at rest, in every pose of src/body/poses.ts, at moments of a walk, a run and a crouch, as they learn to move, over a bent thigh,
 * and carried along to another weight. The other checkout has to be from 2026-12-30 or later, when the second worker began to guess between two weights. With 0 rounds nothing is timed, with others nothing is compared. `lean,heavywoman-sport` are two of the people. Ends with 1 when a byte differs. Writes out/clothes-same.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MessageChannel, receiveMessageOnPort } from 'node:worker_threads'
import { PEOPLE } from './clay.ts'

const [older, asked = '0', wanted] = process.argv.slice(2), here = join(import.meta.dirname, '../..')
if (!older) throw new Error('name the folder of another checkout')

/** The clothes as one checkout makes them. */
async function shop(root: string) {
  const from = <T>(path: string): Promise<T> => import(pathToFileURL(join(resolve(root), path)).href)
  const [{ base, cut, data, folds, plan }, { cutOut, MIDDLE, outfit, wearing }, { learning, lying }, { usual }, { lap }, { endsOf, fitted, hold, nearby }] = await Promise.all([
    from<typeof import('../levels/people.ts')>('tools/levels/people.ts'), from<typeof import('../../src/clothes/outfit.ts')>('src/clothes/outfit.ts'), from<typeof import('../../src/clothes/moves.ts')>('src/clothes/moves.ts'),
    from<typeof import('../../src/clothes/usual.ts')>('src/clothes/usual.ts'), from<typeof import('../../src/clothes/lap.ts')>('src/clothes/lap.ts'), from<typeof import('../../src/worker/near.ts')>('src/worker/near.ts'),
  ])
  const [{ buildWhole, shapeWhole }, { fromQuery }, { grounded, POSES }, { here: movement, record }, { createRig }, { breaths }, { restJoints }, { createPerson, weightOf }, { withWeight }] = await Promise.all([
    from<typeof import('../../src/person/whole.ts')>('src/person/whole.ts'), from<typeof import('../../src/person/url.ts')>('src/person/url.ts'), from<typeof import('../../src/body/poses.ts')>('src/body/poses.ts'), from<typeof import('../../src/motion/analyse.ts')>('src/motion/analyse.ts'),
    from<typeof import('../../src/motion/solver.ts')>('src/motion/solver.ts'), from<typeof import('../../src/body/breath.ts')>('src/body/breath.ts'), from<typeof import('../../src/body/rig.ts')>('src/body/rig.ts'), from<typeof import('../../src/person/person.ts')>('src/person/person.ts'), from<typeof import('../../src/person/range.ts')>('src/person/range.ts'),
  ])
  const middle = shapeWhole(data, base, plan, createPerson(1, MIDDLE)), sport = cutOut(middle.body, middle.measures, true)
  return {
    /** Somebody without clothes, and all that is done for theirs. */
    person(query: string, sports: boolean) {
      const person = fromQuery(query), whole = buildWhole(data, base, plan, person), air = breaths(whole.body, restJoints(whole.measures), person), day = usual(whole.measures, person, movement)
      const poses = { ...Object.fromEntries(Object.entries(POSES).map(([name, angles]) => [name, grounded(whole.measures, angles)])) } as Record<string, (typeof day)[number]>
      for (const action of ['walk', 'run', 'crouch'] as const) record(createRig(whole.measures), person, [{ at: 0, command: { action } }], 3, 4).forEach(({ frame }, i) => (poses[`${action} ${i}`] = frame.pose))
      const make = () => outfit(sports ? sport : cut, whole.body, whole.measures)
      return {
        poses, day, make,
        /** what goes over to the page as a copy, with the hair given away */
        message: (worn: ReturnType<typeof make>) => ({ id: 1, made: { id: 1, person, whole, breaths: air, outfit: worn, buildMs: 0, hairMs: 0, clothesMs: 0 } }),
        ready: (worn: ReturnType<typeof make>) => wearing(worn, whole.body),
        lying: (worn: ReturnType<typeof make>) => lying(worn, whole.body, whole.measures, folds, whole.scale),
        learnt(worn: ReturnType<typeof make>, lay: ReturnType<typeof lying>) { for (const steps = learning(worn, whole.body, whole.measures, folds, whole.scale, day, lay); ;) { const { done, value } = steps.next(); if (done) return value } },
        lap: (worn: ReturnType<typeof make>) => lap(worn, whole.body, whole.measures, folds, whole.scale),
        hold: (worn: ReturnType<typeof make>) => hold(person, whole, {} as Parameters<typeof hold>[2], worn),
        /** the same person at four weights, as the second worker guesses their clothes */
        carried(worn: ReturnType<typeof make>) {
          const held = hold(person, whole, {} as Parameters<typeof hold>[2], worn), people = endsOf(person), [low, high] = people.map(weightOf)
          const ends = people.map((one) => { const shape = shapeWhole(data, base, plan, one); return fitted(one, shape, outfit(sports ? sport : cut, shape.body, shape.measures)) }) as import('../../src/worker/near.ts').Ends
          return [0, 1 / 3, 2 / 3, 1].map((t) => nearby(data, base, plan, held, withWeight(person, low + t * (high - low)), ends).clothes)
        },
      }
    },
  }
}
type Someone = ReturnType<Awaited<ReturnType<typeof shop>>['person']>

const seen = { arrays: 0, bytes: 0, poses: 0 }, differ: string[] = [], otherwise = new Set<string>()
/** Every array and number of two answers by its place; what one of them lays out in another way is named, and shows in all that comes of it. */
function hold(name: string, a: unknown, b: unknown): void {
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    seen.arrays++
    seen.bytes += a.byteLength
    const [x, y] = [a, b].map((v) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
    if (a.constructor.name !== b.constructor.name || Buffer.compare(x, y)) differ.push(name)
  } else if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = Object.keys(a)
    if (Array.isArray(a) !== Array.isArray(b) || keys.join() !== Object.keys(b).join()) return void otherwise.add(name.replace(/^.*?: /, ''))
    for (const key of keys) hold(`${name}.${key}`, a[key as keyof typeof a], b[key as keyof typeof b])
  } else if (!Object.is(a, b)) differ.push(name)
}

const shops = [await shop(older), await shop(here)] as const, EVERYBODY = ['lean', 'average', 'heavy', 'heavywoman', 'muscular', ...(+asked ? [] : ['lean-sport', 'heavywoman-sport'])]
const people = (wanted?.split(',') ?? EVERYBODY).map((name) => ({ name, both: shops.map((one) => one.person(PEOPLE[name.replace('-sport', '')], name.endsWith('-sport'))) as [Someone, Someone] }))
if (!+asked) for (const { name, both } of people) {
  const worn = both.map((one) => one.make()), lays = both.map((one, i) => one.lying(worn[i]))
  hold(`${name}: at rest`, ...(worn as [unknown, unknown]))
  for (const pose of Object.keys(both[0].poses)) {
    seen.poses++
    hold(`${name}: ${pose}`, ...(both.map((one, i) => lays[i](one.poses[pose])) as [unknown, unknown]))
  }
  hold(`${name}: learnt`, ...(both.map((one, i) => one.learnt(worn[i], lays[i])) as [unknown, unknown]))
  hold(`${name}: lap`, ...(both.map((one, i) => one.lap(worn[i])) as [unknown, unknown]))
  hold(`${name}: at another weight`, ...(both.map((one, i) => one.carried(worn[i])) as [unknown, unknown]))
  // what the page does with its copy is the same as well
  const { port1, port2 } = new MessageChannel(), copies = both.map((one, i) => { port1.postMessage(one.message(worn[i])); return (receiveMessageOnPort(port2)!.message as ReturnType<Someone['message']>).made.outfit })
  port1.close()
  hold(`${name}: the copy in a squat`, ...(both.map((one, i) => one.lying(copies[i])(one.poses.squat)) as [unknown, unknown]))
}
if (!+asked) console.log(`${people.map(({ name }) => name).join(', ')}: ${seen.poses} poses, ${seen.arrays} arrays, ${(seen.bytes / 1e6).toFixed(0)} MB: ${differ.length} differ${differ.length ? `: ${differ.slice(0, 12).join('; ')}` : ''}`)
if (otherwise.size) console.log(`laid out in another way, and compared by what comes of them: ${[...otherwise].join(', ')}`)

// the time of the processor, collector included, older and now by turns so that both meet the same machine
const STEPS = ['make', 'post', 'take', 'get ready', 'fit', 'post to the second worker', 'take there', 'hold there'] as const, took = shops.map(() => Object.fromEntries(STEPS.map((step) => [step, [] as number[]])) as Record<(typeof STEPS)[number], number[]>)
const used = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000 }, { port1, port2 } = new MessageChannel(), TIMES = 10
/** what `does` costs once, after `TIMES` of them */
const cost = (times: number, does: () => void) => { globalThis.gc?.(); const from = used(); for (let i = 0; i < times; i++) does(); return (used() - from) / times }
const set = +asked ? people.map(({ both }) => both.map((one) => { const worn = one.make(), message = one.message(worn); return { one, worn, message, lay: one.lying(worn), held: { hold: { whole: message.made.whole, outfit: worn } } } })) : []
for (let round = -1; round < +asked; round++) for (const both of set) for (const who of round % 2 ? [1, 0] : [0, 1]) {
  const { one, worn, message, lay, held } = both[who], note = (step: (typeof STEPS)[number], ms: number) => { if (round >= 0) took[who][step].push(ms) }
  const send = (what: unknown): [number, number] => {
    // so many wait in the line at once, as if so many people were made; they are unpacked one by one
    const post = cost(TIMES, () => port1.postMessage(what)), take = cost(TIMES, () => void receiveMessageOnPort(port2)!.message)
    return [post, take]
  }
  note('make', cost(1, () => void one.make()))
  const [post, take] = send(message)
  note('post', post); note('take', take)
  note('get ready', cost(2, () => void one.ready(worn)))
  note('fit', cost(TIMES, () => void lay(one.poses.squat)))
  const [again, there] = send(held)
  note('post to the second worker', again); note('take there', there)
  note('hold there', cost(4, () => void one.hold(worn)))
}
port1.close()
const middle = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }
const table = +asked ? Object.fromEntries(STEPS.map((step) => { const [a, b] = took.map((all) => middle(all[step])), less = middle(took[0][step].map((ms, i) => ms - took[1][step][i])); return [step, { 'older, ms': +a.toFixed(2), 'now, ms': +b.toFixed(2), 'less, ms': +less.toFixed(2) }] })) : {}
if (+asked) {
  console.log(`\nms of processor a person, middle of ${asked} rounds with ${people.length} people; "less" is the middle of the pairs`)
  console.table(table)
}
mkdirSync('out/clothes-same', { recursive: true })
writeFileSync(`out/clothes-same/${+asked ? 'times' : people.map(({ name }) => name).join('+')}.json`, JSON.stringify({ node: process.version, older: resolve(older), people: people.map(({ name }) => name), seen, differ, otherwise: [...otherwise], rounds: +asked, table, took }, null, 1))
if (differ.length) process.exitCode = 1
