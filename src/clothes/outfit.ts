/** A T-shirt and trousers for one person: cut from the net of the body, hung on the person once, then fitted frame by frame. */
import { skin, type World } from '../body/pose.ts'
import { BONES } from '../body/skeleton.ts'
import type { JoinedPerson } from '../person/join.ts'
import { regionId } from '../person/part.ts'
import type { Measures } from '../person/targets.ts'
import type { Vec3 } from '../person/vec.ts'
import { ARM, at, everyShare, smooth, type Body, type Garment } from './drape.ts'
import type { Layer } from './footwear.ts'
import { lapFit, lapSupport, restOnLap, shortsFall, sliding } from './bend.ts'
import { dressLayers, layerMask, type Layers } from './layers.ts'
import { unroll, type Live, type Relief } from './relief.ts'
import { balls, bent, clear, flexed, gathered, hung, lifted, onLap, raised, resting, rider, taut, tucked, yielding, atOnce, type Ball } from './ride.ts'
import { drapeShirt, shirtPattern, type Shirt, type Tee } from './shirt.ts'
import { drapeTrousers, tied, trouserPattern, type Legs, type Trousers } from './trousers.ts'

export interface Outfit {
  layers: Layer[]
  long: boolean
  shirt: Tee
  trousers: Legs
  /** the triangles of the trousers that the shirt does not hide */
  worn: Uint32Array
  /** the triangles of the body that the clothes hide */
  hidden: Uint8Array
  /** the folds of the shirt */
  relief: Relief
  /** where the trousers break: height of the hem, far below the floor for shorts, depth of the ankle and how far out it is */
  ankle: [hem: number, z: number, x: number]
  /** vertices of the neckline and height of the hips, which say where each garment gives way */
  neck: number[]
  hips: number
  /** the joints of the wearer at rest */
  rest: Vec3[]
}

const bodyOf = (joined: JoinedPerson, measures: Measures): Body => ({ joined, rest: measures.rest as Vec3[], notch: measures.heights.suprasternale })

export interface Cut { shirt: Shirt; trousers: Trousers; snug: boolean; short?: boolean; layers?: Layers }
/**
 * Where the scissors go over the net that everybody shares; done once, on a body of middle size between woman and man.
 * How the cloth lies comes from each person alone. Trousers and an easy shirt, or for `sport` shorts that end above the knee and a snug one.
 */
export const cutOut = (joined: JoinedPerson, measures: Measures, sport = false): Cut => ({ shirt: shirtPattern(bodyOf(joined, measures)), trousers: trouserPattern(bodyOf(joined, measures), sport ? 0 : 1), snug: sport })
export const MIDDLE = { sex: 0.5, age: 30, height: 1.7, fat: 0.25, proportions: { legs: 0, arms: 0, shoulders: 0, hips: 0, neck: 0, hands: 0, feet: 0, head: 0 } }

export function outfit(cut: Cut, joined: JoinedPerson, measures: Measures): Outfit {
  const body = bodyOf(joined, measures), shirt = drapeShirt(cut.shirt, body, cut.snug), trousers = drapeTrousers(cut.trousers, body, cut.snug)
  let hem = Infinity
  for (let i = 1; i < shirt.outer * 3; i += 3) hem = Math.min(hem, shirt.positions[i])
  // Either top can lift clear of the thighs. Keep the same 12 cm of
  // front waistband in the draw list for both lengths of trouser.
  const short = cut.short ?? cut.snug
  const under = tucked(trousers, hem), foot = body.rest[at('foot_l')]
  let top = 0, low = Infinity
  for (let i = 1; i < shirt.outer * 3; i += 3) top = Math.max(top, shirt.positions[i])
  for (let i = 1; i < trousers.outer * 3; i += 3) low = Math.min(low, trousers.positions[i])
  const layers = cut.layers ? dressLayers(cut.layers, body) : []
  const covered = cut.layers && layerMask(cut.layers, body)
  // Each piece keeps skin within 30 mm of its own edge. A long
  // triangle across the waistband can span both margins. Leave it
  // out only when both patterns cover all three corners.
  const overlap = (v: number) => shirt.under[v] && trousers.under[v]
  const hidden = shirt.hidden.map((h, t) => {
    const i = t * 3
    return h || trousers.hidden[t] || covered?.[t] ||
      (overlap(joined.indices[i]) && overlap(joined.indices[i + 1]) && overlap(joined.indices[i + 2]))
  })
  return { layers, long: cut.shirt.long, shirt, trousers, relief: unroll(shirt.folds, hem, top), ankle: [short ? -9 : low, foot[2], foot[0]], worn: trousers.indices.filter((_, i) => !under[(i / 3) | 0]), hidden, neck: cut.shirt.edge.neck, hips: body.rest[at('thigh_l')][1], rest: body.rest }
}

/** How far the shin leans over the foot, about 0.16 for one who stands. */
function closed(J: Vec3[], side: string): number {
  const [knee, ankle, ball] = ['calf', 'foot', 'ball'].map((b) => J[at(`${b}_${side}`)]), a = [0, 1, 2].map((k) => knee[k] - ankle[k]), b = [0, 1, 2].map((k) => ball[k] - ankle[k])
  return (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)) + 0.5
}

/** What a pose does to the folds: a hanging arm presses them into the armpit, a raised one pulls them flat, and the waist creases where the trunk leans, bends or turns. */
export function creased(J: Vec3[]): Live {
  const down = [0, 1, 2].map((k) => J[at('pelvis')][k] - J[at('spine_03')][k])
  const way = (a: string, b: string): Vec3 => { const d = [0, 1, 2].map((k) => J[at(b)][k] - J[at(a)][k]), l = Math.hypot(...d); return [d[0] / l, d[1] / l, d[2] / l] }
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const l = Math.hypot(...down), up: Vec3 = [-down[0] / l, -down[1] / l, -down[2] / l], aside = way('thigh_r', 'thigh_l'), ahead = cross(aside, up), clip = (v: number, most = 2) => Math.min(most, Math.max(0, v))
  const arms = ['l', 'r'].flatMap((s) => { const arm = way(`upperarm_${s}`, `lowerarm_${s}`), hang = 0.2 + 0.8 * smooth(0.25, 0.9, -dot(arm, up)), swing = 1.3 * dot(arm, ahead); return [clip(hang + swing), clip(hang - swing)] })
  const lean = 5 * dot(up, aside), turn = 2 * dot(way('upperarm_r', 'upperarm_l'), ahead), bend = 1.5 * Math.acos(Math.min(1, dot(way('pelvis', 'spine_01'), way('spine_02', 'spine_03'))))
  const shoes = ['l', 'r'].map((s) => clip(1 + 2.5 * (closed(J, s) - 0.16), 1.7))
  return [arms[0], arms[1], arms[2], arms[3], clip(0.8 + bend + lean + turn), clip(0.8 + bend - lean - turn), shoes[0], shoes[1]]
}

/** The mean depth of some vertices. */
function middleOf(p: Float32Array, n: number, who: (v: number) => boolean): number {
  let sum = 0, many = 0
  for (let v = 0; v < n; v++) if (who(v)) (sum += p[v * 3 + 2]), many++
  return sum / many
}

/** The vertices of the uppers of both shoes. */
function shoes({ positions: p, normals, skinIndex, skinWeight, region }: JoinedPerson): number[] {
  const foot = new Set(['foot_l', 'ball_l', 'foot_r', 'ball_r'].map(at)), all = [...region.keys()].filter((v) => region[v] === regionId('garment') && [0, 1, 2, 3].every((k) => !skinWeight[v * 4 + k] || foot.has(skinIndex[v * 4 + k])))
  // the lining faces the ankle
  const middle = [1, -1].map((s) => { const own = all.filter((v) => p[v * 3] * s > 0); return [0, 2].map((k) => own.reduce((sum, v) => sum + p[v * 3 + k], 0) / own.length) })
  return all.filter((v) => { const [x, z] = middle[p[v * 3] > 0 ? 0 : 1]; return p[v * 3 + 1] > 0.026 && (normals[v * 3 + 1] > 0.3 || (p[v * 3] - x) * normals[v * 3] + (p[v * 3 + 2] - z) * normals[v * 3 + 2] > 0) })
}

/** How far a raised arm moves the neckline on its side, metres. */
const SHOVE = { out: 0.014, up: 0.018 }
/** How far it then stands off the throat and the nape, metres. */
const LOOSE = 0.01

/** How far a shirt stands at most off the skin that it lies down on in a deep bend, metres: further out the two sides of the seat would push it into each other. */
const SEATED = 0.03

/** A number for each of so many vertices, some at a time. */
function* each(count: number, of: (v: number) => number): Generator<void, Float32Array<ArrayBuffer>> {
  const out: Float32Array<ArrayBuffer> = new Float32Array(count)
  for (let v = 0; v < count; v++) {
    if (v % 128 === 0) yield
    out[v] = of(v)
  }
  return out
}

/** Where shirt and trousers are, given the bent and skinned body: `offset` is what its folds added to each vertex at rest. */
export function* tailoring({ long, shirt, trousers, worn, relief, neck, hips, ankle, rest }: Outfit, joined: JoinedPerson, sequence = true) {
  const P = shirt.positions, top = hips + 0.1
  yield
  const collar = neck.map((v) => P.subarray(v * 3, v * 3 + 3)), firm = yield* each(shirt.outer, (v) => {
    const [x, y, z] = P.subarray(v * 3, v * 3 + 3), round = smooth(0.09, 0.03, Math.min(...collar.map((c) => Math.hypot(c[0] - x, c[1] - y, c[2] - z))))
    // skin pressed together under a raised arm does not crumple the cloth over it; over the seat the cloth bridges the cleft
    return Math.max(round, shirt.cap[v], smooth(0.09, 0.05, Math.abs(x)) * smooth(top + 0.07, top - 0.07, y) * smooth(0, -0.04, z))
  })
  // under the hem the trousers hold the shirt, not the creases of the groin, until the hip bends deep
  // The wrist can be as low as the waist. The lap must never pull a sleeve.
  const trunk = (v: number) => long ? smooth(0.45, 0.1, shirt.arm[v]) : 1
  const free = Uint8Array.from({ length: shirt.outer }, (_, v) => +(trunk(v) && P[v * 3 + 1] < hips + 0.03)), grip = new Float32Array(shirt.outer)
  const Q = trousers.positions, sole = shoes(joined), short = ankle[0] < 0
  let bottom = Infinity
  for (let v = 0; v < trousers.outer; v++) bottom = Math.min(bottom, Q[v * 3 + 1])
  // the skin has no say where the legs meet, and above the fork the cloth there moves as one piece
  const whole = trousers.fly.map((f, v) => f * smooth(trousers.fork - 0.02, trousers.fork + 0.015, trousers.positions[v * 3 + 1]))
  // nor, in a crouch, along the seam itself, which hangs clear of the thighs that fold round it
  const say = trousers.fly.map((f) => 1 - f), loose = trousers.fly.map((f, v) => Math.max(f, smooth(0.04, 0.012, Math.abs(trousers.positions[v * 3])) * smooth(trousers.fork - 0.08, trousers.fork - 0.04, trousers.positions[v * 3 + 1])))
  // thighs that touched part from the hem of shorts up; further up their skin is not drawn, and the cloth may hang through it
  const keep = trousers.fly.map((f, v) => (short ? 0.011 : 0.005) - 0.2 * f - (short ? 0.035 * smooth(0.06, 0.03, Math.abs(Q[v * 3])) * smooth(bottom + 0.05, bottom + 0.13, Q[v * 3 + 1]) : 0))
  yield
  // over the seat it stands off as the trousers do, and comes back to the skin along an uneven line
  const near = Float32Array.from({ length: shirt.outer }, (_, v) => { const a = Math.atan2(P[v * 3], -P[v * 3 + 2]), high = 0.14 + 0.03 * Math.sin(3 * a + 0.7) + 0.02 * Math.sin(7 * a); return free[v] ? 1 : trunk(v) * smooth(hips + 0.03 + high, hips + 0.01, P[v * 3 + 1]) }), stand = Float32Array.from(free, (f) => (f ? 0.03 : 0.005))
  const collarRoom = Float32Array.from({ length: shirt.outer }, (_, v) => long ? (shirt.band[v] ? 0.008 : 0) : 0.011 * firm[v])
  const overSkin = yield* rider(shirt, joined.positions, joined.normals, stand, firm, SEATED, grip), beneath = yield* rider(trousers, joined.positions, joined.normals, keep, whole, 0.01, say, tied(trousers))
  // in a crouch the front of the shirt draws up out of the crease between belly and thigh
  const lap = yield* gathered(shirt, Float32Array.from({ length: shirt.outer }, (_, v) => trunk(v) * 0.13 * onLap(P[v * 3 + 2]) * Math.max(0, 1 - (P[v * 3 + 1] - relief.low) / 0.28)))
  // and its back comes up with the back that bends
  const seat = yield* gathered(shirt, Float32Array.from({ length: shirt.outer }, (_, v) => trunk(v) * 0.04 * smooth(0.02, -0.15, P[v * 3 + 2]) * Math.max(0, 1 - (P[v * 3 + 1] - relief.low) / 0.25)))
  yield
  const level = hung(shirt, Float32Array.from({ length: shirt.outer }, (_, v) => trunk(v) * smooth(hips + 0.1, hips + 0.02, P[v * 3 + 1])), 12)
  yield
  const cuff = [1, -1].map((s) => hung(shirt, Float32Array.from({ length: shirt.outer }, (_, v) => P[v * 3] * s > 0 ? smooth(0.02, 0.3, shirt.mouth[v]) * smooth(0.3, 0.7, shirt.arm[v]) : 0), 8))
  // and the whole sleeve of a raised one, whose skin twists beneath it
  yield
  const drop = [1, -1].map((s) => hung(shirt, shirt.falls.map((f, v) => (P[v * 3] * s > 0 ? f : 0)), 14))
  // a raised arm pulls the cloth of the armpit flat, which skin alone would press into a dent
  yield
  const pit = [1, -1].map((s) => taut(shirt, shirt.hollow.map((h, v) => (P[v * 3] * s > 0 ? h : 0)), 12))
  const tuck = yield* gathered(trousers, Float32Array.from({ length: trousers.outer }, (_, v) => (short ? 0.06 * smooth(0, -0.06, Q[v * 3 + 2]) * Math.max(0, 1 - (Q[v * 3 + 1] - bottom) / 0.15) : 0)))
  yield
  const cuffs = short ? [] : [1, -1].map((s) => resting(trousers, [...Array(trousers.outer).keys()].filter((v) => Q[v * 3] * s > 0 && Q[v * 3 + 1] < bottom + 0.2), sole.filter((v) => joined.positions[v * 3] * s > 0)))
  // where the shin leans over the foot the front of a long leg slides up it
  yield
  const shin = [1, -1].map((s) => middleOf(Q, trousers.outer, (v) => Q[v * 3] * s > 0 && Q[v * 3 + 1] < bottom + 0.1))
  const ride = yield* gathered(trousers, Float32Array.from({ length: trousers.outer }, (_, v) => (short ? 0 : 0.08 * Math.min(1, Math.max(0, 0.5 + (Q[v * 3 + 2] - shin[Q[v * 3] > 0 ? 0 : 1]) / 0.16)) * Math.max(0, 1 - (Q[v * 3 + 1] - bottom) / 0.24))))
  // knees that touch are bare below short legs: at the hem the cloth goes round each of them
  const knee = Float32Array.from({ length: trousers.outer }, (_, v) => (short ? smooth(bottom + 0.1, bottom + 0.05, Q[v * 3 + 1]) : 0))
  const across = lapFit(shirt, trousers, relief.low, rest, short)
  const restFront = restOnLap(shirt, trousers, relief.low, short, sequence)
  const follow = sequence ? sliding(shirt, relief.low, !short && !long, hips) : undefined
  const freeFront = sequence && !short && !long ? new Float32Array(shirt.positions.length) : undefined
  const fall = short ? shortsFall(trousers) : undefined
  const makeRoom = yield* clear(shirt, trousers, worn, (v) => !!trunk(v) && P[v * 3 + 1] < hips + 0.22)
  yield
  const folded = [shirt, trousers].map((g) => new Float32Array(g.positions.length)), posed = folded.map((f) => new Float32Array(f.length))
  const put = (g: Garment, k: number, offset: Float32Array, matrices: Float64Array, free?: Float32Array) => {
    const q = folded[k]
    q.set(g.positions)
    everyShare(g.from, (i, v, w) => { const own = 1 - (free?.[i] ?? 0); for (let c = 0; c < 3; c++) q[i * 3 + c] += own * w * offset[v * 3 + c] })
    return skin(q, g.skinIndex, g.skinWeight, matrices, posed[k])
  }
  const [pelvis, chest] = [at('pelvis'), at('spine_03')], legs = ['l', 'r'].map((s) => [at(`thigh_${s}`), at(`calf_${s}`), at(`foot_${s}`)]), arms = ['l', 'r'].map((s) => [at(`upperarm_${s}`), at(`lowerarm_${s}`)])
  // an arm that hangs presses the loose side of the shirt in, down to the trousers and the skin
  const bare: Ball[][] = []
  for (const s of ['l', 'r']) bare.push(yield* balls(joined, rest, [`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`, `middle_01_${s}`].map(at), (b) => ARM.has(b) && BONES[b].endsWith(`_${s}`), 0.42))
  yield
  const yields = yielding(shirt, bare, yield* each(shirt.outer, (v) => smooth(0.3, 0.05, shirt.arm[v])), yield* each(shirt.outer, (v) => 0.006 + 0.014 * smooth(hips + 0.15, hips + 0.09, P[v * 3 + 1])), yield* each(shirt.outer, (v) => 0.02 + 0.015 * smooth(hips + 0.08, hips + 0.3, P[v * 3 + 1])))
  // raised arms draw the hem up, most at the sides, and let the sleeves slide towards the shoulders
  const hem = relief.low, half = relief.high - hem
  const rise = Float32Array.from({ length: shirt.outer }, (_, v) => (1 - shirt.arm[v]) * (0.045 + 0.02 * smooth(0.05, 0.14, Math.abs(P[v * 3]))) * Math.max(0, 1 - (P[v * 3 + 1] - hem) / (0.65 * half)))
  const slide = Float32Array.from({ length: shirt.outer }, (_, v) => (long ? 0 : 0.025) * smooth(0.6, 1, shirt.arm[v]) + 0.02 * shirt.falls[v])
  // and the shoulder that comes up pushes the neckline off the neck
  const shove = yield* each(shirt.outer, (v) => smooth(0.02, 0.06, Math.abs(P[v * 3])) * smooth(0.08, 0.01, Math.min(...collar.map((c) => Math.hypot(c[0] - P[v * 3], c[1] - P[v * 3 + 1], c[2] - P[v * 3 + 2])))))
  // the neckline is one ring of cloth: where its sides go up with the shoulders, front and back come along
  const wing = Math.max(...collar.map((c) => Math.abs(c[0]))), sides = [1, -1].map((s) => neck.filter((v) => P[v * 3] * s > 0.8 * wing))
  const deep = collar.map((c) => c[2]), nape = Math.min(...deep), throat = Math.max(...deep)
  const ring = yield* each(shirt.outer, (v) => {
    const [x, y, z] = P.subarray(v * 3, v * 3 + 3), far = Math.min(...collar.map((c) => Math.hypot(c[0] - x, c[1] - y, c[2] - z)))
    return smooth(0.085 + 0.155 * smooth(1.5 * wing, 0.2 * wing, Math.abs(x)), 0, far)
  })
  const carry = (posed: Float32Array, m: Float64Array, much: number) => {
    if (!much) return
    const off = (v: number, k: number) => posed[v * 3 + k] - (m[k * 4] * P[v * 3] + m[k * 4 + 1] * P[v * 3 + 1] + m[k * 4 + 2] * P[v * 3 + 2] + m[k * 4 + 3])
    const [left, right] = sides.map((own) => [0, 1, 2].map((k) => own.reduce((sum, v) => sum + off(v, k), 0) / own.length))
    ring.forEach((w, v) => { if (w) { const t = Math.min(1, Math.max(0, 0.5 + P[v * 3] / (2 * wing))), loose = LOOSE * Math.max(-1, Math.min(1, (2 * P[v * 3 + 2] - nape - throat) / (throat - nape))); for (let k = 0; k < 3; k++) posed[v * 3 + k] += much * w * (t * left[k] + (1 - t) * right[k] + loose * m[k * 4 + 2] - off(v, k)) } })
  }
  const draw = (posed: Float32Array, J: Vec3[], down: Vec3) => {
    const up = arms.map(([a, b]) => lifted(J[a], J[b], down)), l = Math.hypot(...down), wide = Math.hypot(...[0, 1, 2].map((k) => J[arms[0][0]][k] - J[arms[1][0]][k]))
    if (up[0] + up[1] > 0) for (let v = 0; v < shirt.outer; v++) {
      const left = smooth(-0.12, 0.12, P[v * 3]), much = left * up[0] + (1 - left) * up[1], [a, b] = arms[left > 0.5 ? 0 : 1], along = Math.hypot(J[b][0] - J[a][0], J[b][1] - J[a][1], J[b][2] - J[a][2])
      const out = (long ? 0 : shove[v]) * (left > 0.5 ? up[0] : up[1]), aside = Math.sign(P[v * 3]) / wide
      for (let k = 0; k < 3; k++) posed[v * 3 + k] += out * (SHOVE.out * aside * (J[arms[0][0]][k] - J[arms[1][0]][k]) - (SHOVE.up * down[k]) / l)
      for (let k = 0; k < 3; k++) posed[v * 3 + k] -= much * ((rise[v] * down[k]) / l + (slide[v] * (J[b][k] - J[a][k])) / along)
    }
    return posed
  }
  return (skinned: Float32Array, normals: Float32Array, offset: Float32Array, matrices: Float64Array, { position: J }: World, previous?: Float32Array, reset = false) => {
    const down: [number, number, number] = [J[pelvis][0] - J[chest][0], J[pelvis][1] - J[chest][1], J[pelvis][2] - J[chest][2]], [l, r] = legs.map(([hip, knee]) => bent(J[hip], J[knee], down)), knees = legs.map(([hip, knee, ankle]) => flexed(J[hip] as Vec3, J[knee] as Vec3, J[ankle] as Vec3))
    const ankles = ['l', 'r'].map((s) => smooth(0.17, 0.72, closed(J as Vec3[], s)))
    const thighs = legs.map(([hip, knee]) => [0, 1, 2].map((k) => J[knee][k] - J[hip][k])), apart = smooth(short ? 0.02 : 0.1, short ? 0.09 : 0.4, Math.hypot(...thighs[0].map((c, k) => c - thighs[1][k])) / Math.hypot(...thighs[0]))
    const both = Math.min(l, r)
    say.forEach((_, v) => (say[v] = 1 - trousers.fly[v] - both * (loose[v] - trousers.fly[v])))
    const low = beneath.fit(put(trousers, 1, offset, matrices), skinned, normals, (v) => {
      const [x, y, z] = trousers.positions.subarray(v * 3), left = smooth(-0.06, 0.06, x)
      // between the legs, and where the shirt has to pass over: of long legs only in front, where belly and thigh meet; over the seat it would be a dent along the hem
      return (1 - loose[v]) * Math.max(both * smooth(0.12, 0.05, Math.abs(x)) * smooth(top - 0.5, top - 0.4, y), (left * l + (1 - left) * r) * Math.max((short ? 1 : smooth(0, 0.08, z)) * smooth(hem - 0.16, hem - 0.03, y), short ? 0.9 * smooth(hem - 0.08, hem - 0.2, y) : 0))
    }, (v) => Math.max(apart, knee[v]))
    if (!short) ride(low, (v) => ankles[trousers.positions[v * 3] > 0 ? 0 : 1])
    cuffs.forEach((rest) => rest(low, skinned, normals))
    if (short) tuck(low, (v) => knees[trousers.positions[v * 3] > 0 ? 0 : 1])
    const side = (v: number) => { const left = smooth(-0.06, 0.06, P[v * 3]); return left * l + (1 - left) * r }
    free.forEach((f, v) => ((grip[v] = f ? Math.max(l, r) : 1), (stand[v] = f ? 0.03 : 0.005 + 0.025 * Math.max(l, r) * near[v])))
    const high = overSkin.fit(draw(put(shirt, 0, offset, matrices, shirt.mouth), J as Vec3[], down), skinned, normals, (v) => trunk(v) * smooth(top + 0.16, top - 0.1, P[v * 3 + 1]) * side(v), undefined, Math.max(...arms.map(([a, b]) => lifted(J[a] as Vec3, J[b] as Vec3, down))))
    if (!long) carry(high, matrices.subarray(chest * 12), Math.max(...arms.map(([a, b]) => lifted(J[a] as Vec3, J[b] as Vec3, down))))
    arms.forEach(([a, b], i) => pit[i](high, lifted(J[a] as Vec3, J[b] as Vec3, down)))
    const lifts = arms.map(([a, b]) => lifted(J[a] as Vec3, J[b] as Vec3, down))
    if (lifts[0] + lifts[1]) overSkin.lay(high, (v) => shirt.falls[v] * lifts[P[v * 3] > 0 ? 0 : 1], shirt.aloft)
    // measured against its own turn: against the bone of the shoulder a twisted sleeve would fray at the edge
    shirt.turns.forEach((bones, i) => {
      const own = new Float64Array(12)
      for (const [b, w] of bones) for (let k = 0; k < 12; k++) own[k] += w * matrices[b * 12 + k]
      drop[i](high, own, lifts[i])
      cuff[i](high, own, lifts[i])
    })
    const [up, other] = legs.map(([hip, knee]) => raised(J[hip] as Vec3, J[knee] as Vec3, down))
    lap(high, (v) => { const left = smooth(-0.06, 0.06, P[v * 3]); return left * up + (1 - left) * other })
    seat(high, () => both)
    level(high, matrices.subarray(pelvis * 12), 1 - both)
    const support = lapSupport(J as Vec3[]), { weight } = support
    // above the waistband the shirt finds its way back to the body, and a lap lifts it off only in front
    const settle = (high: Float32Array, weight: number) => {
      const clears = (v: number) => 1 - (1 - 0.15 * weight) * side(v) * smooth(-0.02, 0.05, P[v * 3 + 2])
      makeRoom(high, low, down, (v) => clears(v) * smooth(hips + 0.22, hips + 0.07, P[v * 3 + 1]), (v) => both * smooth(-0.07, -0.13, P[v * 3 + 2]) * smooth(hem + 0.12, hem + 0.02, P[v * 3 + 1]), (v) => Math.max(smooth(0, 0.6, clears(v)), smooth(hem + 0.03, hem + 0.08, P[v * 3 + 1])))
      yields(high, J as Vec3[], J[pelvis], J[chest], (v) => overSkin.room(high, v), overSkin.out)
    }
    if (weight && freeFront) {
      freeFront.set(high)
      settle(freeFront, 0)
    }
    // The two inseams still have to part on every stride, even when
    // neither thigh supports the front of the shirt.
    if (short || weight) across(high, low, J as Vec3[], down, thighs, both * weight, both)
    fall?.(low, J as Vec3[])
    settle(high, weight)
    // Lifting both shoulders squeezes the skin beneath the folded collar.
    const lift = Math.max(...lifts)
    if (lift) overSkin.lay(high, (v) => collarRoom[v] && overSkin.room(high, v) < collarRoom[v] ? (long ? lift : smooth(0, 0.45, lift)) : 0, collarRoom)
    const clearSlide = restFront(high, low, J as Vec3[], support)
    // Near a held pose, several frames can pass on the bones alone.
    // Carry the previous fit to this pose before sliding the panel.
    const carried = previous && freeFront && weight
      ? skin(previous, shirt.skinIndex, shirt.skinWeight, matrices, folded[0]) : undefined
    follow?.(high, weight && freeFront ? freeFront : high, J as Vec3[], weight, carried, reset, clearSlide)
    return { trousers: beneath.finish(low), shirt: overSkin.finish(high) }
  }
}

/** All of it at once. */
export const wearing = (worn: Outfit, joined: JoinedPerson) => atOnce(tailoring(worn, joined, false))
