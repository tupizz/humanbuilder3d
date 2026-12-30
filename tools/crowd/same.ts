/**
 * Holds `Player` against an older one, number by number, and times both: `node --expose-gc tools/crowd/same.ts <folder> <older play.ts> [people]`.
 *   git show e6da96a:src/crowd/play.ts | sed "s#'./format.ts'#'../../src/crowd/format.ts'#" > out/old/play.ts
 * Every clip of everybody in a folder of build.ts, alone and one after the other, at the frames, between them and around the moment where a loop begins again, turned eight ways.
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readPerson, type CrowdFile } from '../../src/crowd/format.ts'
import { Player as Now, type Part, type Spot } from '../../src/crowd/play.ts'

const [folder, older, count = '1000'] = process.argv.slice(2), { Player: Was } = (await import(pathToFileURL(resolve(older)).href)) as { Player: typeof Now }
const bytes = (name: string) => { const b = readFileSync(join(folder, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }
const file: CrowdFile = JSON.parse(readFileSync(join(folder, 'crowd.json'), 'utf8')), people = bytes('people.bin'), moves = new Int16Array(bytes('moves.bin')), joints = file.people.map((_, i) => readPerson(file, people, i).joints), BONES = file.bones.length, SIZE = BONES * 12
const YAWS = [0, 0.37, Math.PI / 2, 2.2, Math.PI, -0.9, -Math.PI / 2, 11.3]

const one = new Float32Array(SIZE + 5), two = new Float32Array(SIZE + 5), seen = { frames: 0, numbers: 0, worst: 0, other: 0, wraps: 0, gone: 0 }, names = new Set<string>()
function hold(i: number, parts: Part[], spot: Spot, times: number[]) {
  const [was, now] = [Was, Now].map((P) => new P(moves, joints[i], parts, spot))
  if (was.seconds !== now.seconds) throw new Error('the two are not as long')
  for (const t of times) {
    const a = was.write(t, one, 5), b = now.write(t, two, 5)
    seen.frames++; seen.numbers += SIZE
    // the bytes, so that -0 and NaN count too
    if (Buffer.compare(new Uint8Array(one.buffer), new Uint8Array(two.buffer))) seen.other++
    for (let k = 0; k < one.length; k++) seen.worst = Math.max(seen.worst, Math.abs(one[k] - two[k]))
    if (a.clip !== b.clip || a.way !== b.way || a.share !== b.share) throw new Error(`${a.clip.name} at ${t}: another clip, way or share`)
    names.add(a.clip.name)
    if (a.clip.gone) seen.gone++
    if (a.clip.loops && (t < 0.02 || Math.abs(t / a.clip.seconds - Math.round(t / a.clip.seconds)) < 0.02)) seen.wraps++
  }
}
file.people.forEach(({ moves: clips }, i) => {
  const spot = (k: number): Spot => ({ x: k * 1.37 - 4, z: 3 - k * 0.71, yaw: YAWS[k] })
  clips.forEach((clip, c) => {
    const turns = clip.loops ? 3 : 1, step = clip.seconds / (clip.loops ? clip.frames : Math.max(1, clip.frames - 1)), times = [-1, clip.seconds * turns, clip.seconds * turns + 5]
    for (let k = 0; k <= clip.frames; k++) times.push(k * step, (k + 0.31) * step)
    for (let turn = 1; turn <= turns; turn++) for (const by of [-1e-3, -1e-6, -1e-9, 0, 1e-9, 1e-6, 1e-3]) times.push(turn * clip.seconds + by)
    for (const k of [c % 8, (c + 3) % 8]) hold(i, [{ clip, turns }], spot(k), times)
  })
  // and all of them in one row, across every place where one goes over into the next
  const parts = clips.map((clip): Part => ({ clip, turns: clip.loops ? 2 : 1 })), all: number[] = []
  let end = 0
  for (const { clip, turns } of parts) { end += clip.seconds * turns; all.push(end - 0.011, end - 1e-7, end, end + 1e-7, end + 0.013) }
  YAWS.forEach((_, k) => hold(i, parts, spot(k), all))
})
console.log(`${file.people.length} people, clips: ${[...names].join(' ')}`)
console.log(`${seen.frames} poses, ${seen.numbers} numbers, ${seen.wraps} poses where a loop begins again, ${seen.gone} with \`gone\`, ${YAWS.length} ways to face`)
console.log(`poses that are not the same bytes: ${seen.other}; largest difference: ${seen.worst}`)

// the time of the processor and what is left for the collector, older and new by turns so that both meet the same machine
const out = new Float32Array(+count * SIZE), crowd = [Was, Now].map((P) => Array.from({ length: +count }, (_, n) => { const i = n % file.people.length, by = new Map(file.people[i].moves.map((m) => [m.name, m])), of = (name: string, turns = 1): Part => ({ clip: by.get(name)!, turns }); return new P(moves, joints[i], [of('stand'), of('start-left'), of('walk', 6), of('stop'), of('stand', 4)], { x: 0, z: 0, yaw: n }) }))
const all = (who: number, t: number) => { for (let n = 0; n < +count; n++) crowd[who][n].write(t + n * 0.013, out, n * SIZE) }, took: number[][] = [[], []]
for (let k = 0; k < 40; k++) for (const who of [0, 1]) all(who, k / 60)
for (let k = 0; k < 200; k++) for (const who of k % 2 ? [0, 1] : [1, 0]) { const from = process.cpuUsage(); for (let r = 0; r < 4; r++) all(who, (k * 4 + r) / 60); const { user, system } = process.cpuUsage(from); took[who].push((user + system) / 4000) }
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]
const left = [0, 1].map((who) => { globalThis.gc?.(); const from = process.memoryUsage().heapUsed; all(who, 1); return (process.memoryUsage().heapUsed - from) / +count })
for (const [who, name] of ['older', 'now'].entries()) console.log(`${name.padEnd(6)} ${middle(took[who]).toFixed(3)} ms of processor for ${count} people${globalThis.gc ? `, ${left[who].toFixed(0)} bytes a person and frame left for the collector` : ''}`)
if (seen.other || seen.worst) process.exitCode = 1
