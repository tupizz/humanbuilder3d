/** The dressed model in our rest pose: an average body and what each number of a person adds, metres. */
import { aged } from './age.ts'
import { skin, type M3, type V3 } from './algebra.ts'
import { MARK } from '../../src/body/skin.ts'
import { bones } from './bones.ts'
import { dress } from './dress.ts'
import { FORMS, forms, iron, line } from './forms.ts'
import { hand } from './hand.ts'
import { hanging } from './hang.ts'
import { legs } from './legs.ts'
import { muscles } from './muscle.ts'
import { mhrMatrices, type Mhr } from './mhr.ts'
import { localTurns, restPose, SIZES, type Rest } from './rest.ts'
import { settle } from './settle.ts'

/** the vertex of the model in the notch over the breastbone */
export const NOTCH = 1295
/** The makers' five numbers that change the head most, as an average woman and an average man have them (our own choice, by eye). */
export const FACE = { female: [-1.2, -0.5, 0, 0.6, 0.9], male: [0.3, 0.4, 0, 0, -0.7] }
export const BODY_NUMBERS = 20
/** where the makers' numbers of the hand begin; the first says how broad and thick it is */
const HAND_NUMBERS = 40

/** The band of the shorts lies this much higher than the model wears it, as the middle one of our people asks, so few have to move it far. */
const HEM = 0.012

export function features(turns: M3[]): Float32Array {
  const out = new Float32Array(750)
  for (let j = 2; j < turns.length; j++) {
    const r = turns[j]
    out.set([r[0] - 1, r[3], r[6], r[1], r[4] - 1, r[7]], (j - 2) * 6)
  }
  return out
}

export function acts(m: Mhr, heard: Float32Array): Float32Array {
  const out = new Float32Array(3000)
  for (let i = 0; i < m.mlpWeight.length; i++) out[m.mlpOut[i]] += m.mlpWeight[i] * heard[m.mlpIn[i]]
  return out
}

const matrices = (m: Mhr, rest: Rest) => mhrMatrices(m, { rotation: rest.rotation, position: rest.position, scale: m.joints.map(() => 1), joint: new Float64Array() })

export function bake(m: Mhr) {
  const zero = new Float64Array(SIZES.length), rest = restPose(m, zero), still = acts(m, features(localTurns(m, rest.rotation)))
  const draw = (at: Rest) => {
    const shape = m.base.slice(), n = shape.length
    for (let c = 0; c < 5; c++) for (let i = 0, o = (BODY_NUMBERS + c) * n; i < n; i++) shape[i] += FACE.female[c] * m.identity[o + i]
    for (let c = 0; c < 3000; c++) if (still[c] > 0) for (let i = m.start[c]; i < m.start[c + 1]; i++) for (let k = 0; k < 3; k++) shape[m.vertex[i] * 3 + k] += still[c] * m.delta[i * 3 + k]
    return skin(shape, matrices(m, at), m.skinIndex, m.skinWeight, 4)
  }
  let floor = Infinity
  for (let first = draw(rest), i = 1; i < first.length; i += 3) floor = Math.min(floor, first[i])
  const place = (r: Rest) => r.position.map((p): V3 => [p[0] / 100, p[1] / 100 - floor, p[2] / 100])
  const joints = place(rest), at = (name: string) => joints[m.joints.indexOf(name)]
  const onFloor = (p: Float32Array) => p.map((v, i) => (i % 3 === 1 ? v - floor : v))
  const mark = dress(m, () => onFloor(draw(rest)), at, NOTCH)

  const learned = onFloor(draw(rest)), n = learned.length, count = n / 3, mats = matrices(m, rest)
  // how the bones turn each vertex at rest, to carry shapes over
  const turn = new Float32Array(count * 9)
  for (let v = 0; v < count; v++) for (let k = v * 4; k < v * 4 + 4; k++) for (let i = 0; i < 9; i++) turn[v * 9 + i] += m.skinWeight[k] * mats[m.skinIndex[k] * 12 + ((i / 3) | 0) * 4 + (i % 3)]
  const carry = (d: ArrayLike<number>) => {
    const out = new Float32Array(n)
    for (let v = 0; v < count; v++) for (let r = 0; r < 3; r++) out[v * 3 + r] = turn[v * 9 + r * 3] * d[v * 3] + turn[v * 9 + r * 3 + 1] * d[v * 3 + 1] + turn[v * 9 + r * 3 + 2] * d[v * 3 + 2]
    return out
  }
  const shapes = Array.from({ length: BODY_NUMBERS }, (_, c) => carry(m.identity.subarray(c * n, (c + 1) * n)))
  const face = new Float32Array(n)
  for (let c = 0; c < 5; c++) for (let i = 0, o = (BODY_NUMBERS + c) * n; i < n; i++) face[i] += (FACE.male[c] - FACE.female[c]) * m.identity[o + i]

  const STEP = 0.05, sizes: Float32Array[] = [], jointSizes: V3[][] = []
  for (let c = 0; c < SIZES.length; c++) {
    const one = zero.slice()
    one[c] = STEP
    const r = restPose(m, one), p = onFloor(draw(r))
    sizes.push(p.map((v, i) => (v - learned[i]) / STEP))
    jointSizes.push(place(r).map((q, j) => q.map((v, k) => (v - joints[j][k]) / STEP) as V3))
  }
  // the model cannot reach real lengths of foot, so this column stretches it ahead of the ankle
  const foot = new Float32Array(n), ankle = at('l_foot')
  for (let v = 0; v < count; v++) for (let k = v * 4; k < v * 4 + 4; k++) if (/foot|talocrural|subtalar|transversetarsal|ball/.test(m.joints[m.skinIndex[k]])) foot[v * 3 + 2] += m.skinWeight[k] * Math.max(0, learned[v * 3 + 2] - ankle[2])
  sizes.push(foot)
  jointSizes.push(joints.map((p, j): V3 => (/_ball$/.test(m.joints[j]) ? [0, 0, p[2] - ankle[2]] : [0, 0, 0])))

  const share = (names: RegExp) => Float32Array.from({ length: count }, (_, v) => [0, 1, 2, 3].reduce((sum, k) => sum + (names.test(m.joints[m.skinIndex[v * 4 + k]]) ? m.skinWeight[v * 4 + k] : 0), 0))
  const hands = hand(learned, m.triangles, at, (name) => rest.rotation[m.joints.indexOf(name)], share)
  hands.sizes.forEach((size, i) => (sizes.push(size), jointSizes.push(m.joints.map((name): V3 => hands.joints[i].get(name) ?? [0, 0, 0]))))
  mark.forEach((k, t) => m.triangles.subarray(t * 3, t * 3 + 3).every((v) => hands.nail[v]) && (k === MARK.body || k === MARK.palm) && (mark[t] = MARK.nail))

  const hip = at('l_upleg')[1], arm = share(/uparm|lowarm|wrist|thumb|index|middle|ring|pinky/)
  const ours = iron([learned, ...shapes], learned.slice(), hip, arm, m.triangles), own = forms(learned, at, share), column = (name: (typeof FORMS)[number]) => own.columns[FORMS.indexOf(name)]
  ;(['hand', 'handTaper', 'handHeel'] as const).forEach((name, c) => column(name).set(carry(m.identity.subarray((HAND_NUMBERS + c) * n, (HAND_NUMBERS + c + 1) * n))))
  column('knuckles').set(hands.knuckles)
  column('flesh').set(hands.flesh)
  const thin = bones(learned, m.triangles, at, share, NOTCH), drawn = Float32Array.from(hands.plate, (d, i) => d + hands.even[i] + hands.knuckles[i] + thin.relief[i] + thin.throat[i] + thin.forearm[i])
  column('relief').set(thin.relief)
  column('throat').set(thin.throat)
  const strong = muscles(own.average, m.triangles, at, share), sag = hanging(own.average, at, share), trained = Float32Array.from(sag, (d, i) => Math.abs(d) + Math.abs(strong.bulk[i]) + Math.abs(strong.chest[i]) + Math.abs(strong.cut[i]) + Math.abs(strong.soft[i]))
  column('muscle').set(strong.bulk)
  column('chest').set(strong.chest)
  column('cut').set(strong.cut)
  column('hang').set(sag)
  column('soft').set(strong.soft)
  const old = aged(own.average, m.triangles, at, share)
  column('years').set(old.years)
  column('fall').set(old.fall)
  const leg = legs(own.average, at, arm)
  ;(['bow', 'calfUp', 'calfBack', 'thighFront', 'kneeFore'] as const).forEach((name) => column(name).set(leg[name]))
  for (let i = 0; i < n; i++) own.average[i] += drawn[i]

  // the forms slid the skin and the hems with it: the hems go back to where they were cut, on the new shape
  const band = line([-0.3, 0], [-0.24, 1], [-0.18, 1], [-0.13, 0]), belt = line([0, 0], [0.06, 1], [0.12, 1], [0.24, 0]), trunk = (t: number) => [0, 1, 2].every((k) => arm[m.triangles[t * 3 + k]] < 0.3)
  const lift = Float32Array.from({ length: count }, (_, v) => {
    const y = own.average[v * 3 + 1] - hip, held = arm[v] < 0.3 ? 1 : 0
    return held * ((band(y) + belt(y)) * (learned[v * 3 + 1] - own.average[v * 3 + 1]) + belt(y) * HEM)
  })
  const rows = [own.average, ...own.columns, ...shapes, carry(face), ...sizes], settled = settle(rows, own.average, m.triangles, lift, hip - 0.02, at('l_upleg')[0], trunk), columns = settled.slice(1, 1 + FORMS.length)

  return { rest, still, mark, learned, ours: ours.map((v, i) => +(!!v || !!lift[i] || [0, 1, 2].some((k) => drawn[i * 3 + k] || trained[i * 3 + k] || old.years[i * 3 + k] || old.fall[i * 3 + k] || leg.bow[i * 3 + k] || leg.kneeFore[i * 3 + k]))), average: settled[0], forms: columns, shapes: settled.slice(1 + FORMS.length, 2 + FORMS.length + BODY_NUMBERS), sizes: settled.slice(2 + FORMS.length + BODY_NUMBERS), joints, jointSizes, carry, turn }
}
export type Baked = ReturnType<typeof bake>
