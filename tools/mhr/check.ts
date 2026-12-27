/**
 * node tools/mhr/check.ts - our port against the makers' own code (run reference.py first), then our baked body on our
 * bones against the model itself, every joint of it moved by its own rules to the same pose.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fold } from '../../src/body/folds.ts'
import { localRotations, type Angles } from '../../src/body/joints.ts'
import { forward, skin as skinOurs, skinMatrices } from '../../src/body/pose.ts'
import { POSES } from '../../src/body/poses.ts'
import { bone, BONES } from '../../src/body/skeleton.ts'
import { bare, MARK } from '../../src/body/skin.ts'
import { learnedMeasures } from '../../src/person/learned.ts'
import { createPerson } from '../../src/person/person.ts'
import { bonePlace, solve } from '../../src/person/solve.ts'
import { DATA, FOLDS } from '../preview/subjects/learned.ts'
import { EYE, fromEuler, fromQuat, mulM, mulV, skin, transpose, type M3, type V3 } from './algebra.ts'
import { acts, bake, BODY_NUMBERS, FACE, features } from './bake.ts'
import { BASES } from './flat.ts'
import { FORMS } from './forms.ts'
import { loadMhr, mhrCorrect, mhrMatrices, mhrMesh, mhrShape } from './mhr.ts'
import { boneOf, restPose } from './rest.ts'

const read = (name: string) => {
  const b = readFileSync(join(BASES, 'flat', 'reference', `${name}.bin`))
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}
const small = loadMhr(3), theirs = read('mhr-vertices')
const ported = mhrMesh(small, mhrShape(small, read('mhr-identity')), read('mhr-parameters')).reduce((w, v, i) => Math.max(w, Math.abs(v - theirs[i])), 0) * 1000
console.log(`port against the makers' code: worst ${ported.toFixed(4)} mm`)

const m = loadMhr(2), zero = restPose(m, new Float64Array(9)), joint = (name: string) => m.joints.indexOf(name)
const twistOf = (r: M3) => Math.atan2(r[7], r[8])

/** The model posed by our bones: the joints that turn freely take our turn, its helpers follow its own rules. */
function exact(numbers: Float64Array, turns: M3[]): Float32Array {
  const rest = restPose(m, numbers.subarray(22, 31)), rotation: M3[] = [], position: V3[] = [], local: M3[] = [], twist = new Map<string, number>()
  m.joints.forEach((name, j) => {
    const p = m.parents[j], side = name[0], base = mulM(p < 0 ? EYE : rotation[p], m.pre[j]), wanted = (n: string) => mulM(turns[bone(boneOf(n))], zero.rotation[joint(n)])
    let turn = mulM(transpose(base), wanted(name))
    const helper = /_(uparm|upleg|lowarm)_twist(\d)_proc$/.exec(name)
    if (helper) turn = fromEuler((helper[1] === 'lowarm' ? 0.2 * Number(helper[2]) : -[1, 0.75, 0.5, 0.25, 0][Number(helper[2])]) * twist.get(side + helper[1])!, 0, 0)
    else if (/_wrist_twist$/.test(name)) {
      const all = mulM(transpose(base), mulM(wanted(`${side}_wrist`), transpose(m.pre[joint(`${side}_wrist`)])))
      twist.set(`${side}lowarm`, Math.atan2(all[7], all[4]))
      turn = fromEuler(twist.get(`${side}lowarm`)!, 0, 0)
    } else if (/_talocrural$/.test(name)) {
      const all = mulM(transpose(base), mulM(wanted(`${side}_subtalar`), transpose(m.pre[joint(`${side}_subtalar`)])))
      turn = fromEuler(0, 0, Math.atan2(all[3], all[0]))
    } else if (/neck_twist/.test(name)) turn = fromEuler(-(name.includes('0') ? 1 : 0.5) * twistOf(local[joint('c_neck')]), 0, 0)
    if (/_(uparm|upleg)$/.test(name)) twist.set(side + name.slice(2), twistOf(turn))
    local.push(turn)
    rotation.push(mulM(base, turn))
    const step = p < 0 ? rest.position[j] : mulV(rotation[p], mulV(transpose(rest.rotation[p]), [0, 1, 2].map((k) => rest.position[j][k] - rest.position[p][k])))
    position.push([0, 1, 2].map((k) => (p < 0 ? 0 : position[p][k]) + step[k]) as V3)
  })
  const identity = new Float64Array(45)
  identity.set(numbers.subarray(1, 1 + BODY_NUMBERS))
  FACE.female.forEach((v, c) => (identity[BODY_NUMBERS + c] = v + (FACE.male[c] - v) * numbers[21]))
  const shape = mhrShape(m, identity)
  mhrCorrect(m, acts(m, features(local)), shape)
  const root = position[joint('root')]
  return skin(shape, mhrMatrices(m, { rotation, position: position.map((q) => [q[0] - root[0], q[1] - root[1], q[2] - root[2]]), scale: m.joints.map(() => 1), joint: new Float64Array() }), m.skinIndex, m.skinWeight, 4)
}

const poses: Record<string, Angles> = { ...POSES, neck: { neck: { twist: 1.05, flex: 0.2 } }, out: { l: { arm: { abd: 1.2, rot: -1.2, elbow: 1.5 } }, r: { arm: { abd: Math.PI } } } }
const all: number[] = []
// shoes bend at the ball only and are not the foot of the model
const seen = new Uint8Array(DATA.count)
// our own shapes are not in the model either: they are taken off, and the places where the band was rubbed out are left out
const { learned, ironed } = bake(loadMhr(2)), makers = { ...DATA, columns: [learned, ...DATA.columns.slice(1, -FORMS.length)] }
DATA.mark.forEach((k, t) => k !== MARK.sole && k !== MARK.shoe && DATA.indices.subarray(t * 3, t * 3 + 3).forEach((v) => (seen[v] = 1)))
const compared = Array.from({ length: m.base.length / 3 }, (_, v) => v).filter((v) => seen[v] && !ironed[v])
for (const seed of [201, 202, 203, 204]) {
  const person = createPerson(seed), body = solve(person), measures = learnedMeasures(person)
  body.numbers[31] = 0 // our own stretch of the foot is not in the model
  const rest = BONES.map((_, i) => bonePlace(i, body.numbers)), still = bare(makers, body.numbers)
  for (const [name, angles] of Object.entries(poses)) {
    const world = forward(rest, { rotations: localRotations(measures, angles), translation: [0, 0, 0] }), live = fold(FOLDS, world, 1, new Float32Array(still.length))
    const ours = skinOurs(still.map((v, i) => v + live[i]), DATA.skinIndex, DATA.skinWeight, skinMatrices(rest, world)), model = exact(body.numbers, world.rotation.map((q) => fromQuat(q))), pelvis = world.position[bone('pelvis')]
    const off = compared.map((v) => Math.hypot(...[0, 1, 2].map((k) => ours[v * 3 + k] - pelvis[k] - model[v * 3 + k])) * 1000).sort((a, b) => a - b)
    all.push(...off)
    if (seed === 201) console.log(name.padEnd(16), `99 % under ${off[Math.floor(off.length * 0.99)].toFixed(1)}, worst ${off.at(-1)!.toFixed(1)} mm`)
  }
}
all.sort((a, b) => a - b)
const most = all[Math.floor(all.length * 0.99)], worst = all.at(-1)!
console.log(`four people, ${Object.keys(poses).length} poses: 99 % under ${most.toFixed(1)}, worst ${worst.toFixed(1)} mm`)
if (ported > 0.2 || most > 6 || worst > 10) process.exitCode = 1
