/** Dressed people in Node, on the body and the neck the page uses. */
import { readFileSync } from 'node:fs'
import { learnedSkin, readSkin } from '../src/body/skin.ts'
import { cutOut, MIDDLE, outfit } from '../src/clothes/outfit.ts'
import { prepareBase } from '../src/head/base/face.ts'
import { unpack } from '../src/head/base/file.ts'
import { refineNeck } from '../src/person/band.ts'
import { planNeck } from '../src/person/join.ts'
import { learnedMeasures } from '../src/person/learned.ts'
import { vertexNormals } from '../src/person/part.ts'
import { createPerson, type Person } from '../src/person/person.ts'
import { solve } from '../src/person/solve.ts'
import { targets } from '../src/person/targets.ts'
import { buildHair } from '../src/hair/build.ts'
import { painted, shapeWhole, underHair } from '../src/person/whole.ts'
import type { Solid } from './hair-render.ts'

const file = (path: string) => new Uint8Array(readFileSync(path))
const body = await readSkin(file('src/body/data/person-2.bin'))
const base = prepareBase(await unpack(file('src/head/data/head-2.bin')))
const plan = refineNeck(planNeck(await unpack(file('src/person/data/neck-1.bin')), base.surfaces.skin, body), body)
const middle = createPerson(1, MIDDLE), asked = targets(middle), solved = solve(middle, asked)
const cut = cutOut(learnedSkin(body, solved), learnedMeasures(middle, asked, solved))

const plain = (positions: Float32Array, indices: Uint32Array, color: number[]): Solid => ({
  positions, indices, normals: vertexNormals(positions, indices), colors: new Float32Array(positions.length).map((_, i) => color[i % 3]),
})

/** One person without paint, and the clothes. */
export function shaped(person: Person) {
  const shape = shapeWhole(body, base, plan, person)
  return { ...shape, outfit: outfit(cut, shape.body, shape.measures) }
}

/** One person: the head and what lies under the hair, and everything but the hair as solids to draw. */
export function dressed(person: Person) {
  const shape = shapeWhole(body, base, plan, person), worn = outfit(cut, shape.body, shape.measures), under = underHair(plan, shape, worn), hair = buildHair(person, shape.head, under), whole = painted(body, plan, person, shape, hair.strands.head)
  const { shirt, trousers } = worn, { head } = whole, { cornea } = whole.parts, paint = whole.paint.head
  // The iris is drawn by a shader on the page; here a dark disc stands for it.
  const eye = plain(cornea.positions, cornea.indices, [0.6, 0.57, 0.53])
  for (let i = 0; i < eye.positions.length; i += 3) {
    const c = head.eyes[eye.positions[i] > 0 ? 0 : 1]
    if (Math.hypot(eye.positions[i] - c[0], eye.positions[i + 1] - c[1]) < 0.0058 && eye.positions[i + 2] > c[2]) eye.colors.set([0.03, 0.016, 0.009], i)
  }
  const solids: Solid[] = [
    { positions: whole.worn.positions, normals: whole.worn.normals, indices: plan.indices, colors: paint.color, stubble: paint.stubble, cavity: paint.cavity },
    { positions: whole.body.positions, normals: whole.body.normals, indices: whole.body.indices.filter((_, i) => !plan.hidden[(i / 3) | 0] && !shirt.hidden[(i / 3) | 0]), colors: whole.paint.body.color },
    plain(shirt.positions, shirt.indices, [0.3, 0.2, 0.26]),
    plain(trousers.positions, trousers.indices, [0.13, 0.1, 0.07]),
    eye,
  ]
  return { head, under, hair, solids }
}
