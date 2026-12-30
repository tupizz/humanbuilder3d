/**
 * node tools/folds-cost.ts <before> <after> : what the folds of the skin cost in two commits, and whether they are the same to the last bit.
 * No browser: a graphics card has no part in this. `.` stands for the files as they lie here.
 * ONLY='same' | 'time' | 'waste' | 'first' does one of the four; ROUNDS=6 of every film for the times, which are those close by or of VERSION=1 or 2; PEOPLE='heavy' and MOVES='walk' take those whose name fits.
 *
 * same   every number of the live offset and of `whole()`, close by, reduced and far, and of the clothes that lie on it; ends with 1 when one differs
 * time   one picture of the one commit, then the same picture of the other, turn about; of each picture the quickest round counts, what is told is the middle one
 * waste  what one picture leaves to the garbage collector
 * first  the first picture of the first person of a page, when nothing was ever run and the shapes are sorted for these clothes, and that of the next one, each time in a process of its own
 *
 * Each of them may run in a process of its own; `same` and `waste` also person by person, all at once. `time` wants the computer to itself.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Session } from 'node:inspector/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { getHeapStatistics } from 'node:v8'
import type { Pose } from '../src/body/pose.ts'
import { BONES } from '../src/body/skeleton.ts'
import { createPerson } from '../src/human/fields.ts'
import { moves } from '../src/motion/analyse.ts'
import type { Thing } from '../src/motion/real/acting.ts'
import { createRig } from '../src/motion/solver.ts'
import { measure } from '../src/person/measure.ts'
import type { Person } from '../src/person/person.ts'
import type { Level } from '../src/render/levels.ts'
import type { Mixer } from '../src/three/mixer.ts'
import { turnHead } from '../src/viewer/person/presence.ts'

if (process.env.FIRST) {
  await opening(process.env.FIRST)
  process.exit()
}
const commits = process.argv.slice(2), rounds = Number(process.env.ROUNDS ?? 6), version = Number(process.env.VERSION ?? 0) as Level, FPS = 60
if (commits.length !== 2) throw new Error('node tools/folds-cost.ts <before> <after>')
const does = (what: string) => new RegExp(process.env.ONLY ?? '').test(what), fits = (names: string | undefined) => ([name]: [string, ...unknown[]]) => new RegExp(names ?? '').test(name)

/** What is timed one by one, by the names of the functions, and which of them runs inside which. */
const PARTS: Record<string, string[]> = {
  'src/three/mixer.ts': ['turned', 'facing'], 'src/body/folds.ts': ['refold', 'shares', 'hear'], 'src/body/relax.ts': ['relax', 'even', 'kneel', 'blend'],
  'src/body/pose.ts': ['forward', 'skinMatrices', 'blend'], 'src/body/live.ts': ['addShapes'],
}
const copies = resolve('out', `folds-cost-${process.pid}`)
type Marks = Record<string, number>
const clock: { now(): number; spent: Marks } = { now: () => performance.now(), spent: {} }
Object.assign(globalThis, { MARKS: clock })

/** The sources of a commit in a folder of their own; with `marked` each of PARTS adds up how long it takes. */
function copy(commit: string, name: string, marked = false): string {
  const root = resolve(copies, name)
  mkdirSync(root, { recursive: true })
  if (commit === '.') for (const what of ['src', 'tools/levels']) cpSync(what, resolve(root, what), { recursive: true })
  else execFileSync('tar', ['-x', '-C', root], { input: execFileSync('git', ['archive', commit, 'src', 'tools/levels'], { maxBuffer: 2 ** 31 - 1 }) })
  if (marked) for (const [file, names] of Object.entries(PARTS)) {
    let text = readFileSync(resolve(root, file), 'utf8')
    for (const part of names) {
      const head = new RegExp(`^(export )?function ${part}\\(`, 'm')
      if (!head.test(text)) continue
      text = text.replace(head, (_, exported = '') => `${exported}function ${part}(...all: any[]): any { const from = MARKS.now(); try { return (${part}$ as any)(...all) } finally { MARKS.spent.${part} = (MARKS.spent.${part} ?? 0) + MARKS.now() - from } }\nfunction ${part}$(`)
    }
    writeFileSync(resolve(root, file), text)
  }
  return root
}

/** Everything of one commit that the page puts a body together with. */
async function open(root: string) {
  const load = <T>(path: string): Promise<T> => import(pathToFileURL(resolve(root, path)).href)
  const [people, { skinMesh }, { clothe }, { mixer }, { breaths }, { outfit }, { shapeWhole }, { restJoints }, { readLevels }, { GRAIN }, { usual }, { learning }, { here }] = await Promise.all([
    load<typeof import('./levels/people.ts')>('tools/levels/people.ts'), load<typeof import('../src/render/bodyMesh.ts')>('src/render/bodyMesh.ts'), load<typeof import('../src/render/cloth.ts')>('src/render/cloth.ts'),
    load<typeof import('../src/three/mixer.ts')>('src/three/mixer.ts'), load<typeof import('../src/body/breath.ts')>('src/body/breath.ts'), load<typeof import('../src/clothes/outfit.ts')>('src/clothes/outfit.ts'),
    load<typeof import('../src/person/whole.ts')>('src/person/whole.ts'), load<typeof import('../src/body/rig.ts')>('src/body/rig.ts'), load<typeof import('../src/levels/file.ts')>('src/levels/file.ts'),
    load<typeof import('../src/render/levels.ts')>('src/render/levels.ts'), load<typeof import('../src/clothes/usual.ts')>('src/clothes/usual.ts'), load<typeof import('../src/clothes/moves.ts')>('src/clothes/moves.ts'), load<typeof import('../src/motion/analyse.ts')>('src/motion/analyse.ts'),
  ])
  const { data, base, plan, cut, mark, folds } = people, { levels } = await readLevels(readFileSync(resolve(root, 'src/levels/data/levels-1.bin')))
  const read = [...plan.cut, ...plan.neck.flatMap((n) => Array.from(n.ids))]
  /** as `src/viewer/person/figure.ts` has them */
  const made = (person: Person) => {
    const shape = shapeWhole(data, base, plan, person), worn = outfit(cut, shape.body, shape.measures), shapes = { ...breaths(shape.body, restJoints(shape.measures), person) }, hidden = worn.hidden.map((h, t) => h | plan.hidden[t])
    return { shape, worn, shapes, hidden, skin: skinMesh(shape.body, mark, shape.measures, folds, shape.scale, shapes, levels.map((l) => l.body), read, hidden) }
  }
  return {
    root, GRAIN,
    /** the mixer alone, told what the page would draw and read */
    bare(person: Person): Mixer & { dress(): void; undress(): void; grow(by: number): void } {
      const { shape, shapes, skin } = made(person), one = mixer(shape.body, restJoints(shape.measures), folds, shape.scale, shapes), dress = () => one.only(skin.mesh.geometry.getIndex()!.array, read)
      dress()
      return { ...one, dress, undress: () => one.only(shape.body.indices), grow: (by) => one.reshape(shape.scale * by) }
    },
    dressed(person: Person) {
      const { shape, worn, hidden, skin } = made(person), one = clothe(skin, { ...worn, hidden }, shape.body, shape.measures, undefined, undefined, levels)
      return { one, moves: () => [...learning(worn, shape.body, shape.measures, folds, shape.scale, usual(shape.measures, person, here, [[0.5, { action: 'stop' }], [1, { action: 'walk' }]]))].length }
    },
  }
}
type Side = Awaited<ReturnType<typeof open>>

const WHO = Object.entries({
  'lean man': { seed: 1, age: 28, height: 1.78, weight: 70, sex: 'male' }, 'heavy man': { seed: 2, age: 45, height: 1.72, weight: 104, sex: 'male' }, 'small woman': { seed: 4, age: 25, height: 1.5, weight: 44, sex: 'female' },
  'heavy woman': { seed: 16, age: 50, height: 1.62, weight: 92, sex: 'female' }, 'old man': { seed: 7, age: 78, height: 1.7, weight: 72, sex: 'male' },
} as const).filter(fits(process.env.PEOPLE)).map(([name, who]) => ({ name, person: createPerson(who) }))

interface Picture { pose: Pose; weights: Record<string, number> }
/** Five seconds of somebody at sixty pictures a second, who breathes and looks around: from when to when, and what is asked of them. */
const FILMS = (Object.entries({
  stand: [1, (m) => void m.command({ action: 'stop' })],
  walk: [2, (m) => void m.command({ action: 'walk' })],
  crouch: [0.2, (m) => void m.command({ action: 'crouch', depth: 1 })],
  lift: [0.5, (m, box) => void m.asks('lift', box)],
  carry: [9, (m, box) => void m.asks('lift', box), (m) => void m.command({ action: 'walk' })],
}) as [string, [from: number, begins: (m: ReturnType<typeof moves>, box: Thing) => void, goes?: (m: ReturnType<typeof moves>) => void]][]).filter(fits(process.env.MOVES))
function film(person: Person, [from, begins, goes]: (typeof FILMS)[number][1]): Picture[] {
  const m = moves(createRig(measure(person)), person), out: Picture[] = [], box: Thing = { size: [0.32, 0.24, 0.24], mass: 2, at: [0, 0, 0], yaw: 0, roll: 0 }
  begins(m, box)
  for (let i = 0; i < (from + 5) * FPS; i++) {
    if (goes && i === Math.round((from - 1.5) * FPS)) goes(m)
    const { pose } = m.advance(1 / FPS), t = i / FPS, breath = Math.sin((t * 2 * Math.PI) / 4) / 2
    if (i < from * FPS) continue
    // as `src/three/people.ts` hands them over
    out.push({ pose: { translation: [...pose.translation], rotations: turnHead(pose.rotations.map((q) => [...q] as Pose['rotations'][number]), { yaw: 25 * Math.sin(t * 0.9), pitch: 8 * Math.sin(t * 0.7), roll: 0 }) }, weights: { belly: breath, ribs: breath } })
  }
  return out
}

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? NaN
const us = (v: number) => v.toFixed(1).padStart(8), share = (a: number, b: number) => `${(100 * (b / a - 1)).toFixed(1)} %`.padStart(8)
/** how many lists differ */
let off = 0
type All = { name: string; person: Person; films: { move: string; pictures: Picture[] }[] }[]
const bytes = (list: ArrayLike<number>) => { const l = list as Float32Array; return Buffer.from(l.buffer, l.byteOffset, l.byteLength) }

const LEAPS = 80
/** Every joint turned about an axis of its own, by up to 2.4 radians. */
const leap = (i: number): Pose => ({ translation: [0, 0, 0], rotations: BONES.map((_, b) => {
  const [x, y, z, much] = [1, 2, 3, 4].map((k) => (((Math.sin(i * 12.9898 + b * 78.233 + k * 37.719) * 43758.5453) % 1) + 1) % 1), n = [x - 0.5, y - 0.5, z - 0.5], long = Math.hypot(...n), half = 1.2 * much ** 2
  return [...n.map((v) => (v / long) * Math.sin(half)), Math.cos(half)] as Pose['rotations'][number]
}) })
async function same(a: Side, b: Side, all: All) {
  let compared = 0, pictures = 0
  const check = (what: string, x: ArrayLike<number>, y: ArrayLike<number>) => {
    compared += (x as Float32Array).byteLength
    if (x.length && !Buffer.compare(bytes(x), bytes(y))) return
    if (off++ < 5) console.log(`NOT the same: ${what}`)
  }
  for (const { name, person, films } of all) {
    // one mixer for each version, and one that goes from version to version as somebody who comes and goes
    const pairs = [0, 1, 2, 3].map(() => [a.bare(person), b.bare(person)] as const), moved = [0, 0, 0]
    for (const { move, pictures: list } of films) for (const [i, { pose, weights }] of list.entries()) {
      pictures++
      for (const [k, [x, y]] of pairs.entries()) {
        const level = (k < 3 ? k : [0, 1, 2, 1][(i >> 3) % 4]) as Level, at = `${name}, ${move}, picture ${i}, ${k < 3 ? `version ${k}` : `now version ${level}`}`
        x.mix(pose, weights, a.GRAIN[level])
        y.mix(pose, weights, b.GRAIN[level])
        check(at, x.live.array, y.live.array)
        if (i % 7 === 0) check(`${at}, all of the skin`, x.whole(), y.whole())
        if (i % 5 === 0) {
          // a breath without a move
          const deeper = { belly: weights.belly + 0.1, ribs: weights.ribs - 0.1 }
          x.mix(pose, deeper, a.GRAIN[level])
          y.mix(pose, deeper, b.GRAIN[level])
          check(`${at}, breath alone`, x.live.array, y.live.array)
        }
        if (k < 3) for (let v = 0; v < x.live.array.length; v += 6) moved[k] = Math.max(moved[k], Math.abs(x.live.array[v]))
      }
    }
    // Nothing is like the picture before: every joint anywhere, so that far more steps change at once than fit into a word; clothes that come off and on again, and another size.
    for (let i = 0; i < LEAPS; i++) for (const [k, [x, y]] of pairs.entries()) {
      for (const one of [x, y]) if (i === LEAPS / 4) one.undress(); else if (i === LEAPS / 2) one.dress(); else if (i === (3 * LEAPS) / 4) one.grow(1.07)
      const level = (k < 3 ? k : i % 3) as Level, weights = { belly: Math.sin(i), ribs: Math.cos(i) }
      x.mix(leap(i), weights, a.GRAIN[level])
      y.mix(leap(i), weights, b.GRAIN[level])
      check(`${name}, leap ${i}, version ${level}`, x.live.array, y.live.array)
      check(`${name}, leap ${i}, version ${level}, all of the skin`, x.whole(), y.whole())
    }
    console.log(`same   ${name}: skin at ${pictures} pictures so far in three versions, folds up to ${moved.map((m) => `${(m * 1000).toFixed(1)} mm`).join(', ')} sideways, ${off} differ`)
    // the page as a whole: bones, skin, slack and clothes that lie on it
    const [x, y] = [a.dressed(person), b.dressed(person)], parts = (one: typeof x.one) => [one.live.array, one.moved, one.whole(), ...one.object.children.flatMap((c) => { const g = (c as unknown as { geometry?: typeof one.mesh.geometry }).geometry; return g && c !== one.mesh ? [g.getAttribute('position').array, g.getAttribute('normal').array] : [] })]
    for (const { move, pictures: list } of films) for (let i = 0; i < list.length; i += 25) {
      const { pose, weights } = list[i], level = ((i / 25) % 3) as Level, slack = level && 1e-4 * 5 ** level
      for (const { one } of [x, y]) one.show(level), one.pose(pose, 0, weights, slack)
      const [p, q] = [parts(x.one), parts(y.one)]
      p.forEach((list, k) => check(`${name}, ${move}, picture ${i}, dressed, list ${k}`, list, q[k]))
    }
    if (x.moves() !== y.moves()) off++
  }
  console.log(`same   ${pictures} pictures and ${all.length * LEAPS} leaps, ${(compared / 2 ** 30).toFixed(1)} GB compared: ${off ? `${off} lists DIFFER` : 'no byte differs'}`)
}

const SAMPLED = 20
async function waste(sides: Side[], all: All) {
  const session = new Session(), rows: Record<string, number[]> = {}, sum = { heap: [0, 0], outside: [0, 0], objects: [0, 0] }
  session.connect()
  for (const [s, side] of sides.entries()) {
    const people = all.map(({ person, films }) => ({ one: side.bare(person), pictures: films.flatMap(({ pictures }) => pictures) })), count = people.reduce((n, { pictures }) => n + pictures.length, 0)
    const run = (each: (work: () => void) => void) => { for (const { one, pictures } of people) for (const { pose, weights } of pictures) each(() => one.mix(pose, weights, 1)) }
    // twice over, so that the machine has made of it what it makes in the long run
    for (let i = 0; i < 2; i++) run((work) => work())
    // what is made on the heap is told in pages, so all pictures are taken together; lists beside it go with every collection, so each picture alone
    const outside: number[] = [], from = getHeapStatistics().total_allocated_bytes
    run((work) => work())
    sum.heap[s] = (getHeapStatistics().total_allocated_bytes - from) / count
    run((work) => {
      const lists = process.memoryUsage().arrayBuffers
      work()
      outside.push(process.memoryUsage().arrayBuffers - lists)
    })
    sum.outside[s] = middle(outside)
    await session.post('HeapProfiler.startSampling', { samplingInterval: 1, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true } as never)
    // the list of every single object is long: one picture in twenty of everybody and every movement
    let picture = 0
    run((work) => void (picture++ % SAMPLED || work()))
    const { profile } = await session.post('HeapProfiler.stopSampling') as unknown as { profile: { head: Node; samples: { nodeId: number }[] } }
    interface Node { id: number; callFrame: { functionName: string; url: string }; children: Node[] }
    const names = new Map<number, string>(), walk = (node: Node, inside: boolean) => {
      const { functionName: name, url } = node.callFrame, own = inside || (name === 'mix' && url.includes('mixer.ts'))
      if (own) names.set(node.id, `${name || '(no name)'} of ${url ? url.slice(url.lastIndexOf('/') + 1) : 'the machine'}`)
      for (const child of node.children) walk(child, own)
    }
    walk(profile.head, false)
    for (const { nodeId } of profile.samples) if (names.has(nodeId)) { (rows[names.get(nodeId)!] ??= [0, 0])[s] += SAMPLED / count; sum.objects[s] += SAMPLED / count }
  }
  session.disconnect()
  console.log('waste  for each picture close by      before    after')
  console.log(`       bytes on the heap            ${us(sum.heap[0])} ${us(sum.heap[1])} ${share(...sum.heap as [number, number])}`)
  console.log(`       bytes of lists beside it     ${us(sum.outside[0])} ${us(sum.outside[1])} ${share(...sum.outside as [number, number])}`)
  console.log(`       objects                      ${us(sum.objects[0])} ${us(sum.objects[1])} ${share(...sum.objects as [number, number])}`)
  for (const [name, [x, y]] of Object.entries(rows).sort((p, q) => q[1][0] - p[1][0])) if (x > 0.05 || y > 0.05) console.log(`         ${name.padEnd(27)}${us(x)} ${us(y)}`)
}

async function time(plain: Side[], all: All) {
  const marked = [await open(copy(commits[0], 'before-marked', true)), await open(copy(commits[1], 'after-marked', true))]
  /** of every picture the quickest round, for both commits: all of `mix`, then its parts */
  const grain = plain[0].GRAIN[version], total: Record<string, number[][]> = {}, parts: Record<string, Record<string, number[]>[]> = {}
  for (const { name, person, films } of all) {
    const [p, m] = [plain, marked].map((sides) => sides.map((side) => side.bare(person)))
    for (const { move, pictures } of films) {
      const least = [0, 1].map(() => pictures.map(() => Infinity)), of = [0, 1].map(() => pictures.map((): Marks => ({})))
      for (let round = 0; round < rounds; round++) for (const [i, { pose, weights }] of pictures.entries()) for (const s of (i + round) % 2 ? [1, 0] : [0, 1]) {
        const from = performance.now()
        p[s].mix(pose, weights, grain)
        least[s][i] = Math.min(least[s][i], performance.now() - from)
        clock.spent = {}
        m[s].mix(pose, weights, grain)
        for (const [part, ms] of Object.entries(clock.spent)) of[s][i][part] = Math.min(of[s][i][part] ?? Infinity, ms)
      }
      for (const key of [name, move, 'all']) {
        const t = (total[key] ??= [[], []]), q = (parts[key] ??= [{}, {}])
        // the first picture of a film comes from the end of the one before
        for (const s of [0, 1]) for (let i = 1; i < pictures.length; i++) {
          t[s].push(least[s][i])
          for (const [part, ms] of Object.entries(own(of[s][i], least[s][i]))) (q[s][part] ??= []).push(ms)
        }
      }
    }
  }
  console.log(`time   microseconds of one person in one picture ${['close by', 'reduced', 'far away'][version]}, the middle one of all; ${rounds} rounds`)
  for (const [key, [x, y]] of Object.entries(total)) {
    console.log(`       ${key.padEnd(29)}${us(1000 * middle(x))} ${us(1000 * middle(y))} ${share(middle(x), middle(y))}`)
    if (key === 'all' || process.env.PARTS) for (const part of Object.keys(parts[key][0])) { const [p, q] = parts[key].map((of) => middle(of[part] ?? [0])); console.log(`         ${part.padEnd(27)}${us(1000 * p)} ${us(1000 * q)} ${share(p, q)}`) }
  }
}
/** What each part takes without those inside it. */
function own(t: Marks, whole: number): Marks {
  const of = (name: string) => t[name] ?? 0
  return {
    'refold: angles': of('hear'), 'refold: net': of('shares') - of('hear'), 'refold: sums': of('refold') - of('shares'),
    'relax: evening out': of('even'), 'relax: knees': of('kneel'), 'relax: the rest': of('relax') - of('even') - of('kneel'),
    'normals: turned': of('turned'), 'normals: facing': of('facing'), blend: of('blend'), 'forward, skinMatrices': of('forward') + of('skinMatrices'), breath: of('addShapes'),
    'copies and the rest': whole - of('refold') - of('relax') - of('turned') - of('facing') - of('blend') - of('forward') - of('skinMatrices') - of('addShapes'),
  }
}

/** In a process of its own: how long the first pictures of two people take, milliseconds, and the clothes of the first one on them again. */
async function opening(root: string) {
  const side = await open(root), took = [[1, 1.78], [2, 1.7]].map(([seed, height]) => {
    const one = side.bare(createPerson({ seed, height, sex: 'male' })), from = performance.now()
    one.mix({ translation: [0, 0, 0], rotations: BONES.map((_, i) => [Math.sin(i) * 0.1, 0, 0, Math.cos(Math.asin(Math.sin(i) * 0.1))]) }, { belly: 0.1, ribs: 0.1 })
    return performance.now() - from
  })
  console.log(JSON.stringify(took))
}
function first(sides: Side[]) {
  const took: number[][][] = [[], []], me = fileURLToPath(import.meta.url)
  for (let i = 0; i < rounds; i++) for (const s of i % 2 ? [1, 0] : [0, 1]) took[s].push(JSON.parse(spawnSync(process.execPath, [me], { env: { ...process.env, FIRST: sides[s].root }, encoding: 'utf8' }).stdout))
  console.log(`first  milliseconds of a first picture, the quickest and the middle one of ${rounds}`)
  for (const [k, who] of ['the first person', 'the next one'].entries()) {
    const [x, y] = took.map((all) => all.map((one) => one[k]))
    console.log(`       ${`${who}, quickest`.padEnd(29)}${us(Math.min(...x))} ${us(Math.min(...y))} ${share(Math.min(...x), Math.min(...y))}`)
    console.log(`       ${`${who}, middle`.padEnd(29)}${us(middle(x))} ${us(middle(y))} ${share(middle(x), middle(y))}`)
  }
}

try {
  const [a, b] = [await open(copy(commits[0], 'before')), await open(copy(commits[1], 'after'))]
  const all = WHO.map(({ name, person }) => ({ name, person, films: FILMS.map(([move, how]) => ({ move, pictures: film(person, how) })) }))
  console.log(`before ${commits[0]}, after ${commits[1]}; ${all.length} people, ${FILMS.map(([n]) => n).join(', ')}, ${all[0].films[0].pictures.length} pictures each`)
  if (does('same')) await same(a, b, all)
  if (does('waste')) await waste([a, b], all)
  if (does('time')) await time([a, b], all)
  if (does('first')) first([a, b])
} finally {
  rmSync(copies, { recursive: true, force: true })
}
process.exitCode = off ? 1 : 0
