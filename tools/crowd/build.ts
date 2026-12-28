/**
 * Writes the far version of many people: `node tools/crowd/build.ts --seeds 0-199 --out <folder>`, or `--street` for the twenty-four of street.ts (`--only 0,3` for some of them).
 * `--keep <folder>` puts each person there as soon as they are made, and the same command goes on from there after it was stopped; empty it when the code changed.
 * crowd.json tells what is where, net.bin is shared by everybody, people.bin has a row for each person and moves.bin their movement.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deserialize, serialize } from 'node:v8'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { FAR_BONES, FAR_PARENTS } from '../../src/crowd/skeleton.ts'
import { PAINTS, ZONES } from '../../src/crowd/zones.ts'
import { rowBytes, writeFrames, writeNet, writePerson, type Clip, type CrowdFile, type PersonFile } from '../../src/crowd/format.ts'
import { createPerson, type Person } from '../../src/person/person.ts'
import { STREET } from './street.ts'

interface Made { index: number; file: PersonFile; row: Uint8Array; moves: Uint8Array; ms: number }
const CARRY = 2

if (!isMainThread) {
  const { near } = await import('./near.ts'), { makeFar } = await import('./far.ts'), { moves } = await import('./moves.ts')
  const { people, step, first, todo } = workerData as { people: Person[]; step: number; first: number; todo: number[] }
  for (let i = first; i < todo.length; i += step) {
    const index = todo[i]
    const start = performance.now(), { far, file, near: who } = makeFar(near(people[index])), made = moves(who), written = made.map((m) => writeFrames(m.list))
    let at = 0
    const clips = made.map(({ list, ...clip }, i): Clip => { const here = { ...clip, at }; at += written[i].length; return here })
    parentPort!.postMessage({ index, row: writePerson(far), moves: Buffer.concat(written), file: { ...file, moves: clips }, ms: performance.now() - start } satisfies Made)
  }
} else {
  const given = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1] ?? '' }
  const seeds = given('seeds'), out = given('out')
  if (!out || (seeds === undefined && given('street') === undefined)) throw new Error('usage: node tools/crowd/build.ts --seeds 0-199 --out <folder> [--workers 4], or --street instead of --seeds')
  const only = given('only')?.split(',').map(Number)
  const [from, to] = (seeds ?? '').split('-').map(Number), people = seeds === undefined ? (only ? only.map((i) => STREET[i]) : STREET) : Array.from({ length: (to ?? from) - from + 1 }, (_, i) => createPerson(from + i))
  const keep = given('keep'), kept = (name: string | number) => join(keep!, `${name}.v8`), save = (name: string | number, thing: unknown) => { writeFileSync(kept('half'), serialize(thing)); renameSync(kept('half'), kept(name)) }
  if (keep) mkdirSync(keep, { recursive: true })
  const made: Made[] = keep ? people.flatMap((_, i) => (existsSync(kept(i)) ? [deserialize(readFileSync(kept(i)))] : [])) : [], done = new Set(made.map((m) => m.index)), todo = people.flatMap((_, i) => (done.has(i) ? [] : [i]))
  const step = Math.min(todo.length, Number(given('workers') ?? 4)), started = performance.now()
  if (done.size) console.log(done.size, 'people were made before')
  const { levels, shared } = await import('./far.ts'), own = shared(CARRY), nets: CrowdFile['nets'] = own.map((n) => ({ points: n.zone.length, triangles: n.indices.length / 3 }))
  await Promise.all(Array.from({ length: step }, (_, first) => new Promise<void>((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { people, step, first, todo, levels } })
    worker.on('message', (m: Made) => { made.push(m); if (keep) save(m.index, m) }).on('error', fail).on('exit', (code) => (code ? fail(new Error(`a worker ended with ${code}`)) : done()))
  })))
  made.sort((a, b) => a.index - b.index)
  let at = 0
  for (const { file, moves } of made) { for (const c of file.moves) c.at += at; at += moves.length }
  const file: CrowdFile = {
    version: 1, nets, bones: [...FAR_BONES], parents: [...FAR_PARENTS], zones: [...ZONES], paints: [...PAINTS], carry: CARRY,
    row: rowBytes({ nets, bones: [...FAR_BONES], paints: [...PAINTS] }), people: made.map((m) => m.file),
  }
  mkdirSync(out, { recursive: true })
  const files = { 'crowd.json': Buffer.from(JSON.stringify(file)), 'net.bin': Buffer.concat(own.map(writeNet)), 'people.bin': Buffer.concat(made.map((m) => m.row)), 'moves.bin': Buffer.concat(made.map((m) => m.moves)) }
  for (const [name, bytes] of Object.entries(files)) {
    writeFileSync(join(out, name), bytes)
    console.log(name, bytes.length, 'bytes, gzip', gzipSync(bytes, { level: 9 }).length, 'brotli', brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }).length)
  }
  for (const name of ['mhr.txt', 'gnm-head.txt', 'data.txt']) copyFileSync(new URL(`../../docs/licences/${name}`, import.meta.url), join(out, name))
  // the run, the steps and what is done standing come from recordings that ask for their notice
  if (process.env.CROWD_ENGINE) copyFileSync(join(process.env.CROWD_ENGINE, 'src/motion/real/data/LICENSE-CMU.txt'), join(out, 'LICENSE-CMU.txt'))
  console.log(people.length, 'people', file.nets.map((n) => `${n.points} points and ${n.triangles} triangles`).join(', '), file.row, 'bytes a person', (made.reduce((s, m) => s + m.ms, 0) / made.length).toFixed(0), 'ms a person', ((performance.now() - started) / 1000).toFixed(1), 's in all')
}
