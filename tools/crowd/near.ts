/** The person seen from close by, at rest and dressed, as one net whose points mean the same on everybody. The far person is laid on this. */
import { readFileSync } from 'node:fs'
import { localRotations } from '../../src/body/joints.ts'
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { restJoints } from '../../src/body/rig.ts'
import { BONES, bone } from '../../src/body/skeleton.ts'
import { MARK, readSkin } from '../../src/body/skin.ts'
import type { Pattern } from '../../src/clothes/cut.ts'
import { cutOut, MIDDLE, outfit, type Outfit } from '../../src/clothes/outfit.ts'
import { buildHair, type HairData } from '../../src/hair/build.ts'
import { prepareBase } from '../../src/head/base/face.ts'
import { unpack } from '../../src/head/base/file.ts'
import { planNeck } from '../../src/person/join.ts'
import { createPerson, type Person } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { buildWhole, painted, shapeWhole, underHair, type Whole } from '../../src/person/whole.ts'
import { zoneOf } from '../../src/crowd/zones.ts'

const file = (path: string) => readFileSync(new URL(`../../src/${path}`, import.meta.url))
export const data = await readSkin(file('body/data/person-2.bin')), base = prepareBase(await unpack(file('head/data/head-1.bin')))
export const plan = planNeck(await unpack(file('person/data/neck-1.bin')), base.surfaces.skin, data)
const middle = createPerson(1, MIDDLE), middleWhole = buildWhole(data, base, plan, middle)
export const cut = cutOut(middleWhole.body, middleWhole.measures)

/** The points of the body come first, then those of the head as it is worn. */
export const BODY = data.worn.skinIndex.length / 4, COUNT = BODY + plan.skinIndex.length / 4
/** the ring where the neck was cut is there twice; the head uses the body's */
export const onNet = (v: number) => (v < plan.cut.length ? plan.cut[v] : BODY + v)
export const headTriangles = Array.from({ length: plan.indices.length / 3 }, (_, t) => [0, 1, 2].map((k) => onNet(plan.indices[t * 3 + k])))
/** the point of the net for each vertex of the head's own skin, where it is worn */
export const ofHead = new Map(plan.own.map((own, i) => [own, BODY + plan.cut.length + i]))

export const skinIndex = new Uint16Array(COUNT * 4), skinWeight = new Float32Array(COUNT * 4)
skinIndex.set(data.worn.skinIndex)
skinWeight.set(middleWhole.body.skinWeight)
skinIndex.set(plan.skinIndex, BODY * 4)
skinWeight.set(plan.skinWeight, BODY * 4)

/** Which garment covers each point of the body: none, shirt or trousers. */
export const covers = new Uint8Array(BODY)
const alone = (pattern: Pattern) => pattern.anchors.map((a) => (a.length === 1 ? a[0][0] : -1))
const ofShirt = alone(cut.shirt.pattern), ofTrousers = alone(cut.trousers.pattern)
for (const v of ofTrousers) if (v >= 0) covers[v] = zoneOf('trousers')
for (const v of ofShirt) if (v >= 0) covers[v] = zoneOf('shirt')

export interface Near {
  person: Person
  whole: Whole
  outfit: Outfit
  hair: HairData
  /** resting place of every bone */
  rest: Vec3[]
  /** where the skin lies, and where what is seen of the person lies: cloth over it */
  bare: Float32Array
  worn: Float32Array
}

const FINGER = BONES.map((name) => /^(thumb|index|middle|ring|pinky)/.test(name))

/** From afar a hand hangs half closed; its fingers never move again. */
function curled(positions: Float32Array, whole: Whole, rest: Vec3[]): Float32Array {
  const arm = { fist: 0.3 }, turns = localRotations(whole.measures, { l: { arm }, r: { arm } })
  const pose = forward(rest, { rotations: turns.map((q, i) => (FINGER[i] ? q : [0, 0, 0, 1])), translation: [0, 0, 0] })
  return skin(positions, skinIndex, skinWeight, skinMatrices(rest, pose))
}

export function near(person: Person): Near {
  const shape = shapeWhole(data, base, plan, person), clothes = outfit(cut, shape.body, shape.measures), hair = buildHair(person, shape.head, underHair(plan, shape, clothes)), whole = painted(data, plan, person, shape, hair.strands.head), rest = restJoints(whole.measures)
  const flat = new Float32Array(COUNT * 3)
  flat.set(whole.body.positions)
  flat.set(whole.worn.positions, BODY * 3)
  const bare = curled(flat, whole, rest), worn = bare.slice()
  const put = (own: number[], from: Float32Array, zone: number) => own.forEach((v, i) => v >= 0 && covers[v] === zone && worn.set(from.subarray(i * 3, i * 3 + 3), v * 3))
  put(ofTrousers, clothes.trousers.positions, zoneOf('trousers'))
  put(ofShirt, clothes.shirt.positions, zoneOf('shirt'))
  return { person, whole, outfit: clothes, hair, rest, bare, worn }
}

export const middleNear = near(middle)
export { bone, MARK, middle }
