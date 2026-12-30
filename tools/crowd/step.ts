/**
 * What a picture of a street takes of the processor, with an older demo and with `CrowdLists`: `node tools/crowd/step.ts <folder> <older checkout> [people ...]`.
 * An older checkout is what tools/crowd/drawn.ts takes. Both write the bones of the same people at the same moments and say which net draws each, and the bytes have to be the same.
 * Time is that of the processor, by turns so that both meet the same machine. What is left for the collector is sampled, with what it took away already.
 */
import { readFileSync } from 'node:fs'
import { Session } from 'node:inspector/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CrowdFile } from '../../src/crowd/format.ts'
import { CrowdLists, openCrowd, type Eye } from '../../src/crowd/lists.ts'
import { played, street } from './stage/plan.ts'

const [folder, older, ...asked] = process.argv.slice(2), HEIGHT = 1688, ASPECT = 780 / HEIGHT, SWAP = 54
if (!older) throw new Error('usage: node tools/crowd/step.ts <folder> <older checkout> [people ...]')
/** As the demo had it before there was a `Crowd`. */
interface Was {
  plan: { cast(file: CrowdFile, moves: Int16Array, joints: Float32Array[]): unknown; street(cast: unknown, count: number, aspect: number): { actors: object[]; eye: object } }
  set: { directed(actors: object[], eye: object, height: number, swap: number, bones: Float32Array, size: number): (seconds: number) => number[][] }
  format: { readPerson(file: CrowdFile, people: ArrayBuffer, i: number): { joints: Float32Array } }
}
const from = async <K extends keyof Was>(path: string) => (await import(pathToFileURL(resolve(older, path)).href)) as Was[K]
const plan = await from<'plan'>('tools/crowd/stage/plan.ts'), set = await from<'set'>('tools/crowd/stage/set.ts'), format = await from<'format'>('src/crowd/format.ts')
const bytes = (name: string) => { const b = readFileSync(join(folder, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
const file: CrowdFile = JSON.parse(readFileSync(join(folder, 'crowd.json'), 'utf8')), people = bytes('people.bin'), moves = bytes('moves.bin'), data = openCrowd(file, bytes('net.bin'), people, moves), SIZE = file.bones.length * 12

function before(count: number) {
  const { actors, eye } = plan.street(plan.cast(file, new Int16Array(moves), file.people.map((_, i) => format.readPerson(file, people, i).joints)), count, ASPECT), bones = new Float32Array(count * SIZE), who = [0, 1].map(() => new Uint32Array(count * 2)), counts = [0, 0], direct = set.directed(actors, eye, HEIGHT, SWAP, bones, SIZE)
  return { bones, who, counts, to(seconds: number) { direct(seconds).forEach((list, k) => { who[k].set(list); counts[k] = list.length / 2 }) } }
}
function after(count: number) {
  const { actors, view } = street(data, count, ASPECT), lists = new CrowdLists(data, { most: count, swap: SWAP }), eye: Eye = { x: view.at[0], y: view.at[1], z: view.at[2], pixels: HEIGHT / (2 * Math.tan((view.fov * Math.PI) / 360)) }
  const { to } = played(lists, actors, (seconds) => lists.step(seconds, eye))
  return { bones: lists.bones.data, who: [0, 1].map((k) => lists.who.data.subarray(k * count * 2, (k + 1) * count * 2)), counts: lists.counts, to }
}
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]
/** Bytes a picture, all that was made, also what is gone by the end. */
async function garbage(run: (picture: number) => void): Promise<number> {
  const s = new Session()
  s.connect()
  await s.post('HeapProfiler.startSampling', { samplingInterval: 1024, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true } as never)
  for (let i = 0; i < 120; i++) run(i)
  const { profile: { head } } = await s.post('HeapProfiler.stopSampling')
  s.disconnect()
  // only what is under this function, not what the inspector itself makes
  const sum = (n: typeof head): number => n.selfSize + n.children.reduce((a, c) => a + sum(c), 0), under = (n: typeof head): number => (n.callFrame.functionName === 'garbage' ? sum(n) : n.children.reduce((a, c) => a + under(c), 0))
  return under(head) / 120
}
for (const count of asked.length ? asked.map(Number) : [200, 1000]) {
  const two = [before(count), after(count)], [was, now] = two, took: number[][] = [[], []]
  let other = 0
  for (let i = 0; i < 1000; i++) {
    const t = i / 60
    for (const one of two) one.to(t)
    const same = (a: Uint32Array | Float32Array, b: Uint32Array | Float32Array) => !Buffer.compare(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), new Uint8Array(b.buffer, b.byteOffset, b.byteLength))
    if (!same(was.bones, now.bones) || [0, 1].some((k) => was.counts[k] !== now.counts[k] || !same(was.who[k].subarray(0, was.counts[k] * 2), now.who[k].subarray(0, was.counts[k] * 2)))) other++
  }
  const each = Math.ceil(4000 / count)
  for (let round = 0; round < 200; round++) for (const k of round % 2 ? [0, 1] : [1, 0]) {
    const begun = process.cpuUsage()
    for (let i = 0; i < each; i++) two[k].to((round * each + i) / 240)
    const { user, system } = process.cpuUsage(begun)
    took[k].push((user + system) / 1000 / each)
  }
  // later than all before it: for an earlier second everybody would begin again
  const left = [await garbage((i) => was.to(20 + i / 60)), await garbage((i) => now.to(20 + i / 60))]
  console.log(`${count} people: ${other} of 1000 pictures with other bytes in the bones or in who is drawn with which net`)
  for (const [k, name] of ['before', 'after'].entries()) console.log(`  ${name.padEnd(6)} ${middle(took[k]).toFixed(3)} ms of processor a picture, ${(left[k] / 1000).toFixed(1)} KB left for the collector`)
  if (other) process.exitCode = 1
}
