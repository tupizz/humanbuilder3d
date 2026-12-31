/** node tools/faces/moods-cost.ts : what a face that moves costs, in Node: the table that everybody shares, the mouth that is fitted for one person, and the sum of each picture; and how far that sum is from the exact face. */
import { readFileSync } from 'node:fs'
import { readSkin } from '../../src/body/skin.ts'
import { poser, prepareBase } from '../../src/head/base/face.ts'
import { unpack } from '../../src/head/base/file.ts'
import { muscles } from '../../src/head/base/muscles.ts'
import type { V3 } from '../../src/head/math.ts'
import { expressionOf, MOODS, type MoodName } from '../../src/head/moods.ts'
import { refineNeck } from '../../src/person/band.ts'
import { planNeck } from '../../src/person/join.ts'
import { createPerson } from '../../src/person/person.ts'
import { mouthOf, shapeWhole } from '../../src/person/whole.ts'
import { faced } from '../../src/render/faced.ts'

const read = async (path: string) => unpack(new Uint8Array(readFileSync(path))), base = prepareBase(await read('src/head/data/head-1.bin')), body = await readSkin(new Uint8Array(readFileSync('src/body/data/person-2.bin')))
const plan = refineNeck(planNeck(await read('src/person/data/neck-1.bin'), base.surfaces.skin, body), body)
const timed = <T>(does: () => T): [T, number] => { const start = performance.now(), got = does(); return [got, performance.now() - start] }, bytes = (...all: ArrayBufferView[]) => `${(all.reduce((sum, { byteLength }) => sum + byteLength, 0) / 1024).toFixed(0)} KB`
const middle = (all: number[]) => all.sort((a, b) => a - b)[all.length >> 1]

const [table, once] = timed(() => muscles(base, plan))
console.log(`shared by everybody: ${bytes(table.at, table.by, ...Object.values(table.jaw))}, made in ${once.toFixed(0)} ms`)
const fits: number[] = [], sums: number[] = []
let far = 0, held = ''
for (const [seed, sex, age] of [[412976, 0, 25], [892134, 1, 45], [933054, 0, 80], [37, 1, 22], [74, 0, 48], [111, 1, 66], [148, 0, 33]] as const) {
  const person = createPerson(seed, { sex, age }), shape = shapeWhole(body, base, plan, person), before = process.cpuUsage(), mouth = mouthOf(base, plan, person, { origin: shape.head.origin as V3, size: shape.size }), { user, system } = process.cpuUsage(before), fit = (user + system) / 1000, face = faced(table, mouth, plan.indices, shape.worn.positions, shape.size)
  fits.push(fit)
  held = bytes(mouth.lining.at, mouth.lining.by, face.points, face.mix(table.names.map(() => 0)), ...Object.values(mouth.parts).flatMap(({ positions, indices, along }) => [positions, indices, ...(along ? [along] : [])]))
  const make = poser(base, person), rest = make().head.positions, own = new Map(plan.own.map((v, i) => [plan.cut.length + i, v])), left = new Set([...mouth.lining.at, ...plan.neck.map(({ vertex }) => vertex)])
  for (const name of Object.keys(MOODS) as MoodName[]) {
    // the exact face has its brows only as far down as the page takes them
    const moves = expressionOf(name), weights = table.names.map((move) => moves[move] ?? 0), exact = make({ ...moves, brow_lowerer_l: (moves.brow_lowerer_l ?? 0) * mouth.brows[0], brow_lowerer_r: (moves.brow_lowerer_r ?? 0) * mouth.brows[1] }).head.positions
    let by!: Float32Array
    for (let i = 0; i < 20; i++) { const [got, took] = timed(() => face.mix(weights)); (by = got), sums.push(took) }
    face.points.forEach((p, i) => { const v = own.get(p); if (v !== undefined && !left.has(p)) far = Math.max(far, Math.hypot(...[0, 1, 2].map((k) => by[i * 6 + k] - (exact[v * 3 + k] - rest[v * 3 + k]) * shape.size))) })
  }
}
console.log(`for each person: ${held} beside the skin, a mouth fitted in ${middle(fits.slice(1)).toFixed(0)} ms of the processor (the first in ${fits[0].toFixed(0)}, before the code is warm), ${middle(sums).toFixed(2)} ms in a picture in which the face changes`)
console.log(`farthest from the exact face: ${(far * 1000).toFixed(2)} mm`)
