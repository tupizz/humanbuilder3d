// node tools/neck/check.ts [people] [first seed] : is body and head one skin, at rest and with the head turned? Millimetres and degrees.
import { readFileSync } from 'node:fs'
import { fold, readFolds } from '../../src/body/folds.ts'
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { axisAngle, type Quat } from '../../src/body/quat.ts'
import { relax, relaxed } from '../../src/body/relax.ts'
import { restJoints } from '../../src/body/rig.ts'
import { BONES, bone } from '../../src/body/skeleton.ts'
import { readSkin } from '../../src/body/skin.ts'
import { prepareBase } from '../../src/head/base/face.ts'
import { unpack } from '../../src/head/base/file.ts'
import { refineNeck } from '../../src/person/band.ts'
import { neckMoves, planNeck } from '../../src/person/join.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { createPerson } from '../../src/person/person.ts'
import { buildWhole } from '../../src/person/whole.ts'

const file = (name: string) => readFileSync(new URL(`../../src/${name}`, import.meta.url))
const data = await readSkin(file('body/data/person-2.bin')), folds = await readFolds(file('body/data/folds-2.bin')), base = prepareBase(await unpack(file('head/data/head-1.bin')))
const plan = refineNeck(planNeck(await unpack(file('person/data/neck-1.bin')), base.surfaces.skin, data), data), count = data.count, first = plan.cut.length
// a point that head and body share has one name on both sides
const same = new Map([...plan.cut.map((v, i) => [i, v] as const), ...plan.neck.filter((n) => n.vertex >= first + plan.own.length && n.ids.length === 1).map((n) => [n.vertex, n.ids[0]] as const)])
const name = (v: number) => same.get(v) ?? count + v, faces: number[] = []
data.mark.forEach((_, t) => { if (!plan.hidden[t]) faces.push(...data.indices.subarray(t * 3, t * 3 + 3)) })
for (const v of plan.indices) faces.push(name(v))
const indices = Uint32Array.from(faces), sides = new Map<number, number[]>()
for (let i = 0; i < indices.length; i++) {
  const a = indices[i], b = indices[i % 3 === 2 ? i - 2 : i + 1], key = Math.min(a, b) * 1e5 + Math.max(a, b)
  ;(sides.get(key) ?? sides.set(key, []).get(key)!).push((i / 3) | 0)
}
const neck = new Set([...plan.cut, ...plan.neck.map((n) => name(n.vertex))]), atNeck = [...sides].filter(([key]) => neck.has(Math.floor(key / 1e5)) && neck.has(key % 1e5))
console.log('edges at the neck', atNeck.length, 'open', atNeck.filter(([, f]) => f.length === 1).length, 'with more than two faces', atNeck.filter(([, f]) => f.length > 2).length)

const people = Number(process.argv[2] ?? 40), from = Number(process.argv[3] ?? 1), worst: Record<string, [number, number]> = {}
const note = (what: string, value: number, seed: number) => { if (!worst[what] || value > worst[what][0]) worst[what] = [value, seed] }
for (let seed = from; seed < from + people; seed++) {
  const person = createPerson(seed), w = buildWhole(data, base, plan, person), rest = restJoints(w.measures), { positions, skinIndex, skinWeight } = w.body, area = relaxed(positions, w.body.indices, rest, w.scale)
  let crown = 0
  for (let i = 1; i < w.worn.positions.length; i += 3) crown = Math.max(crown, w.worn.positions[i])
  note('crown off the stature, mm', Math.abs(crown - person.height) * 1000, seed)
  note('head larger than the model, %', Math.abs(w.size - 1) * 100, seed)
  plan.cut.forEach((v, i) => { for (let k = 0; k < 3; k++) note('colour step at the cut', Math.abs(w.paint.body.color[v * 3 + k] - w.paint.head.color[i * 3 + k]), seed); note('step of the bend at the cut, 1/m', Math.abs(w.paint.body.bend[v] - w.paint.head.bend[i]), seed) })
  const lengths = (p: Float32Array) => atNeck.map(([key]) => { const a = Math.floor(key / 1e5) * 3, b = (key % 1e5) * 3; return Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) })
  let still: number[] = []
  for (const turn of [0, 60, -60]) {
    const rotations = BONES.map((): Quat => [0, 0, 0, 1])
    for (const [b, share] of [['neck_01', 0.25], ['neck_02', 0.3], ['head', 0.45]] as const) rotations[bone(b)] = axisAngle([0, 1, 0], (turn * share * Math.PI) / 180)
    const world = forward(rest, { rotations, translation: [0, 0, 0] }), matrices = skinMatrices(rest, world), live = fold(folds, world, w.scale, new Float32Array(positions.length)), moved = new Float32Array(w.worn.positions.length)
    relax(area, positions, skinIndex, skinWeight, matrices, live)
    neckMoves(plan, live, 3, moved)
    const below = skin(positions.subarray(0, count * 3).map((v, i) => v + live[i]), skinIndex, skinWeight, matrices), above = skin(w.worn.positions.map((v, i) => v + moved[i]), plan.skinIndex, plan.skinWeight, matrices)
    plan.cut.forEach((v, i) => note('gap at the cut, mm', Math.hypot(...[0, 1, 2].map((k) => below[v * 3 + k] - above[i * 3 + k])) * 1000, seed))
    const all = new Float32Array(below.length + above.length)
    all.set(below), all.set(above, below.length)
    const long = lengths(all)
    if (!turn) still = long
    else long.forEach((l, i) => { if (still[i] > 0.0015) note('an edge drawn out, times', l / still[i], seed) })
    // folds of the surface: neighbours that face away from each other
    const facing = (t: number) => vertexNormals(Float32Array.from([0, 1, 2].flatMap((c) => [0, 1, 2].map((k) => all[indices[t * 3 + c] * 3 + k]))), Uint32Array.of(0, 1, 2)).subarray(0, 3)
    let folded = 0
    for (const [, [a, b]] of atNeck) if (b !== undefined) { const p = facing(a), q = facing(b); if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < 0) folded++ }
    note(turn ? 'edges folded back, head turned' : 'edges folded back, at rest', folded, seed)
  }
}
for (const [what, [value, seed]] of Object.entries(worst)) console.log(what.padEnd(34), value.toFixed(3), 'seed', seed)
