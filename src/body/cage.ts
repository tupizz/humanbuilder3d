/**
 * The body's quad cage, the same connectivity for everybody: a trunk of 36 columns, a pair-of-trousers strip
 * under the crotch whose edge is the groin line in front, legs of 24, arms of 16 and a neck of 24. Its only
 * irregular points on the trunk sit on bony landmarks: two per hip and four per shoulder, with five neighbours.
 * Positions here are the drawn sections; form.ts then pulls the named curves into place.
 */
import type { Measures } from '../person/measure.ts'
import { NECK_RING, neckRing } from '../person/neck.ts'
import { mix, type Person } from '../person/person.ts'
import { regionId, type Region } from '../person/part.ts'
import { distance, dot, lerp, normalize, sub, type Vec3 } from '../person/vec.ts'
import { bone, BONES } from './skeleton.ts'
import { handAndFoot } from './extremities.ts'
import { armFrame, legFrame, limbFrame, mirrorX, SIDES, type LimbFrame, type Side } from './frames.ts'
import { drawHip } from './hip.ts'
import { armOf, armpitHeight, legOf, neutralFit, thighTop, Trunk, trunkProfile, type Fit, type Limb } from './surface.ts'

export { armFrame, legFrame, limbFrame, mirrorX, SIDES, type LimbFrame, type Side }

export type Weights = [string, number][]

export interface Vertex {
  p: Vec3
  weights: Weights
  /** shorts and top */
  garment?: boolean
  /** how readily fat thickens here, which is how the volume is closed */
  soft?: number
}

export class Cage {
  vertices: Vertex[] = []
  faces: number[][] = []
  faceRegion: number[] = []
  /** cage vertices of the open neck ring, front first, towards the person's left */
  neck: number[] = []

  add(v: Vertex): number {
    return this.vertices.push(v) - 1
  }
  face(ids: number[], region: Region = 'skin') {
    this.faces.push(ids)
    this.faceRegion.push(regionId(region))
  }
  /** quads between two rings of equal length */
  bridge(a: number[], b: number[], region: (i: number) => Region = () => 'skin') {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      this.face([a[i], a[j], b[j], b[i]], region(i))
    }
  }
  /** joins two rings of different length, each given with the angle of every vertex in degrees, ascending */
  zip(a: number[], angleA: number[], b: number[], angleB: number[]) {
    const turn = (x: number) => ((x % 360) + 360) % 360
    const apart = (x: number) => Math.abs(turn(x - angleA[0] + 180) - 180)
    const first = angleB.reduce((best, v, i) => (apart(v) < apart(angleB[best]) ? i : best), 0)
    const unroll = (list: number[], from: number) => {
      const out: number[] = []
      for (let i = 0; i <= list.length; i++) {
        let v = turn(list[(from + i) % list.length] - angleA[0])
        if (i === 0 && v > 180) v -= 360
        while (i && v <= out[i - 1]) v += 360
        out.push(v)
      }
      return out
    }
    const ua = unroll(angleA, 0), ub = unroll(angleB, first)
    const A = (i: number) => a[i % a.length], B = (j: number) => b[(first + j) % b.length]
    const tolerance = 180 / Math.max(a.length, b.length)
    let i = 0, j = 0
    while (i < a.length || j < b.length) {
      const na = i < a.length ? ua[i + 1] : Infinity, nb = j < b.length ? ub[j + 1] : Infinity
      if (Math.abs(na - nb) < tolerance) this.face([A(i), A(i + 1), B(j + 1), B(j)]), i++, j++
      else if (na < nb) this.face([A(i), A(i + 1), B(j)]), i++
      else this.face([A(i), B(j + 1), B(j)]), j++
    }
  }
}

/** Blends linearly between bones along a coordinate: each entry is [coordinate, bone]. */
export function chain(x: number, knots: [number, string][]): Weights {
  if (x <= knots[0][0]) return [[knots[0][1], 1]]
  for (let i = 1; i < knots.length; i++) {
    if (x <= knots[i][0]) {
      const t = (x - knots[i - 1][0]) / (knots[i][0] - knots[i - 1][0])
      const s = t * t * (3 - 2 * t)
      return [[knots[i - 1][1], 1 - s], [knots[i][1], s]]
    }
  }
  return [[knots[knots.length - 1][1], 1]]
}

const blend = (x: Weights, y: Weights, t: number): Weights => [...x.map(([name, w]): [string, number] => [name, w * (1 - t)]), ...y.map(([name, w]): [string, number] => [name, w * t])]

export function denseWeights(cage: Cage): Float32Array {
  const out = new Float32Array(cage.vertices.length * BONES.length)
  cage.vertices.forEach((v, i) => {
    let total = 0
    for (const [, w] of v.weights) total += w
    for (const [name, w] of v.weights) out[i * BONES.length + bone(name)] += w / total
  })
  return out
}

export const TRUNK = 36
const RING = 24
/** trunk rows above the groin line, rows the arm opening spans, rows of the neck */
export const RISE = 14, HOLE = 4, NECK = 5
/** columns that bound the arm opening on the left */
export const ARM_FIRST = 5, ARM_LAST = 12
/** leg loops from the groin line down to the first level ring */
export const LOOPS = 9
/** strip rows from the front, under the crotch, to the back */
export const STRIP = 14
const LEG_ROWS = [0.42, 0.46, 0.5, 0.58, 0.66, 0.73, 0.76, 0.8, 0.86, 0.9, 0.95, 0.99, 1.03, 1.07, 1.11, 1.14, 1.19, 1.25, 1.31, 1.36, 1.43, 1.5, 1.57, 1.65, 1.72, 1.79, 1.85]
/** from here down the arm its rows are square to the bone */
const HAND_ON = 0.52
export const ARM_ROWS = [0.04, 0.09, 0.14, 0.2, 0.27, 0.34, 0.4, 0.46, 0.52, 0.6, 0.68, 0.75, 0.82, 0.88, 0.94, 0.97, 1.01, 1.06, 1.1, 1.21, 1.3, 1.38, 1.47, 1.56, 1.65, 1.74, 1.9]
const DEG = Math.PI / 180

/** angle of a leg column: zero in front, ninety outwards */
export const legAngle = (k: number) => 15 * (k + 1)
/** angle of an arm column: zero outwards, ninety in front */
export const armAngle = (k: number) => 101.25 + 22.5 * k

const step = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Vertex numbers by their place in the topology. Rows run upwards on the trunk and downwards on limbs. */
export interface Layout {
  /** [row 0..RISE][column 0..35] */
  trunk: number[][]
  /** [row 0..HOLE][column], -1 where the arm is */
  girdle: number[][]
  /** [row 0..NECK][0..23]; row 0 is the top of the girdle, the last one the seam */
  neck: number[][]
  /** [row 0..STRIP][0..8], from the right side to the left */
  strip: number[][]
  /** [left, right][loop or row][0..23]; row 0 is the groin line */
  leg: number[][][]
  /** [left, right][0 the opening, then down the arm][0..15] */
  arm: number[][][]
}

export interface Drawn {
  cage: Cage
  layout: Layout
  trunk: Trunk
  leg: Limb
  arm: Limb
}

export function buildCage(person: Person, m: Measures, fit: Fit = neutralFit()): Drawn {
  const cage = new Cage()
  const s = m.stature / 1.7
  const h = m.heights
  const j = m.joints
  const trunk = new Trunk(trunkProfile(person, m), fit, m, person)
  const thigh = thighTop(person, m, trunk, fit)
  const leg = legOf(person, m, fit, thigh)
  const arm = armOf(person, m, fit)
  const holeY = armpitHeight(m)
  const topY = j.shoulder[1] + 0.022 * s
  const mirrorColumn = (c: number) => (TRUNK - c) % TRUNK
  const half = (c: number) => Math.min(c, TRUNK - c)
  const at = (y: number, c: number) => {
    const p = trunk.at(y, c * 10 * DEG)
    if (c === 0 || c === TRUNK / 2) p[0] = 0
    return p
  }
  const low = mix(h.waist, h.iliocristale, 0.4)
  const hip = drawHip(person, m, trunk, thigh, low)
  const side = (p: Vec3, c: number): Vec3 => (c > TRUNK / 2 ? mirrorX(p) : p)
  const place = (k: number, c: number) => (k <= 4 ? side(hip.trunk(k, half(c)), c) : at(low + ((holeY - low) * (k - 4)) / (RISE - 4), c))

  const spine = (k: number): Weights => chain(k, [[1, 'pelvis'], [4, 'spine_01'], [7, 'spine_02'], [11, 'spine_03']])
  /** the shoulder girdle takes the skin near the arm: clavicle in front, scapula behind */
  const girdle = (base: Weights, c: number, amount: number): Weights => {
    const col = half(c), side: Side = c <= TRUNK / 2 ? 'l' : 'r'
    const front = col <= 9
    const reach = front ? step(0.5, ARM_FIRST, col) : step(18, ARM_LAST + 0.5, col)
    return blend(base, [[`${front ? 'clavicle' : 'scapula'}_${side}`, 1]], amount * reach)
  }

  // the trunk, from the ring of the groin's upper end to the armpit
  const trunkIds: number[][] = []
  for (let k = 0; k <= RISE; k++) {
    trunkIds.push(Array.from({ length: TRUNK }, (_, c) => {
      const col = half(c)
      const lift = step(RISE - 5, RISE + HOLE, k)
      const soft = (col < 14 ? 1 : 0.75) * mix(0.7, 1, step(11, 6, k))
      return cage.add({ p: place(k, c), weights: girdle(spine(k), c, 0.55 * lift), garment: k <= 2 || k >= 10, soft })
    }))
  }

  // over the shoulder the two columns beside the arm come together
  const girdleIds: number[][] = [trunkIds[RISE]]
  for (let row = 1; row <= HOLE; row++) {
    girdleIds.push(Array.from({ length: TRUNK }, (_, c) => {
      const col = half(c)
      if (col > ARM_FIRST && col < ARM_LAST) return -1
      const p = at(holeY + ((topY - holeY) * row) / HOLE, c)
      return cage.add({ p, weights: girdle(spine(RISE), c, 0.55 + 0.35 * (row / HOLE)), garment: true, soft: 0.6 })
    }))
  }

  // the neck: the slope of the shoulder runs in before it runs up
  const top = girdleIds[HOLE].filter((v) => v >= 0)
  const ringPos = neckRing(m)
  const seam: Vec3[] = Array.from({ length: RING }, (_, i) => {
    const k = i * (NECK_RING / RING) * 3
    return [ringPos.positions[k], ringPos.positions[k + 1], ringPos.positions[k + 2]]
  })
  const muscle = (person.muscle - (16 + 4 * person.sex)) / 4
  const trapezius = 0.018 * s * (1 + 0.7 * muscle)
  const neckIds: number[][] = [top]
  for (let row = 1; row < NECK; row++) {
    const inward = [0, 0.3, 0.55, 0.76, 0.93][row], rise = [0, 0.14, 0.29, 0.45, 0.65][row]
    neckIds.push(seam.map((end, i) => {
      const from = cage.vertices[top[i]].p
      const t = (2 * Math.PI * i) / RING
      const p: Vec3 = [from[0] + (end[0] - from[0]) * inward, from[1] + (end[1] - from[1]) * rise + trapezius * Math.abs(Math.sin(t)) * Math.sin(Math.PI * inward), from[2] + (end[2] - from[2]) * inward]
      if (i === 0 || i === RING / 2) p[0] = 0
      const hold = [0, 0.7, 0.45, 0.2, 0.05][row]
      return cage.add({ p, weights: blend([['neck_01', 1]], cage.vertices[top[i]].weights, hold), garment: row === 1 })
    }))
  }
  cage.neck = seam.map((p, i) => cage.add({ p, weights: [['neck_01', ringPos.weights[i * 4]], ['neck_02', ringPos.weights[i * 4 + 1]]] }))
  neckIds.push(cage.neck)

  for (let k = 0; k < RISE; k++) cage.bridge(trunkIds[k], trunkIds[k + 1])
  for (let row = 0; row < HOLE; row++) {
    for (let c = 0; c < TRUNK; c++) {
      const d = (c + 1) % TRUNK
      const open = (c >= ARM_FIRST && c < ARM_LAST) || (c >= TRUNK - ARM_LAST && c < TRUNK - ARM_FIRST)
      if (!open) cage.face([girdleIds[row][c], girdleIds[row][d], girdleIds[row + 1][d], girdleIds[row + 1][c]])
    }
  }
  for (let row = 0; row < NECK; row++) cage.bridge(neckIds[row], neckIds[row + 1])

  // the strip: its edges are the groin line in front and run up over the buttocks behind
  const stripIds: number[][] = [Array.from({ length: 9 }, (_, i) => trunkIds[0][(i - 4 + TRUNK) % TRUNK])]
  for (let r = 1; r < STRIP; r++) {
    stripIds.push(Array.from({ length: 9 }, (_, i) => {
      const u = (i - 4) / 4, a = Math.abs(u)
      const p = u < 0 ? mirrorX(hip.strip(r, 4 * a)) : hip.strip(r, 4 * a)
      if (i === 4) p[0] = 0
      const share = r >= 9 ? [0.3, 0.3, 0.2, 0.08, 0][r - 9] * a * a : r >= 6 ? 0.3 * a : 0
      const side: Side = u >= 0 ? 'l' : 'r'
      const soft = r >= 9 ? [0.3, 0.5, 0.7, 0.75, 0.75][r - 9] * step(-0.25, 0.6, a) : [0.9, 0.9, 0.9, 0.9, 0.65, 0.4, 0.1, 0.1, 0.1][r]
      return cage.add({ p, weights: blend([['pelvis', 1]], [[`hip_half_${side}`, 1]], share), garment: true, soft })
    }))
  }
  stripIds.push(Array.from({ length: 9 }, (_, i) => trunkIds[0][18 + 4 - i]))
  for (let r = 0; r < STRIP; r++) for (let i = 0; i < 8; i++) cage.face([stripIds[r][i], stripIds[r][i + 1], stripIds[r + 1][i + 1], stripIds[r + 1][i]])

  // the legs
  const legIds: number[][][] = [[], []]
  const groin = SIDES.map((side) => {
    const column = side === 'l' ? (c: number) => c : mirrorColumn
    const strip = side === 'l' ? 8 : 0
    return [...Array.from({ length: 11 }, (_, i) => trunkIds[0][column(4 + i)]), ...Array.from({ length: 13 }, (_, i) => stripIds[13 - i][strip])]
  })
  /** share of the thigh by loop: in front of the groin line, behind the fold, and at the outer side */
  const ahead = [0.06, 0.4, 0.72, 0.9, 0.98, 1, 1, 1, 1, 1]
  const behind = [0.02, 0.1, 0.2, 0.36, 0.54, 0.72, 0.86, 0.95, 1, 1]
  const beside = [0.12, 0.3, 0.5, 0.68, 0.82, 0.92, 0.98, 1, 1, 1]
  const hipShare = (loop: number, k: number): number => {
    const angle = legAngle(k) * DEG
    const b = Math.max(0, -Math.cos(angle)) ** 1.4
    const f = Math.max(0, Math.cos(angle)) ** 1.4
    return b * behind[loop] + f * ahead[loop] + Math.max(0, 1 - b - f) * beside[loop]
  }
  /** pelvis, half bone and thigh in turn, so a deep bend keeps its thickness */
  const hipWeights = (share: number, side: Side): Weights =>
    share < 0.5 ? [['pelvis', 1 - 2 * share], [`hip_half_${side}`, 2 * share]] : [[`hip_half_${side}`, 2 - 2 * share], [`thigh_${side}`, 2 * share - 1]]
  const legChain = (row: number, side: Side): Weights =>
    chain(row, [[0.86, 'thigh'], [1.13, 'calf'], [1.4, 'calf'], [1.8, 'calf_twist_01']]).map(([name, w]) => [`${name}_${side}`, w])
  const clear = (p: Vec3): Vec3 => (p[0] < 0.004 ? [0.004 + Math.max(0, p[0] + 0.02) * 0.1, p[1], p[2]] : p)
  SIDES.forEach((side, n) => {
    const put = (p: Vec3, weights: Weights, garment: boolean, soft: number) => cage.add({ p: side === 'l' ? p : mirrorX(p), weights, garment, soft })
    let previous = groin[n]
    legIds[n].push(previous)
    previous.forEach((v, k) => (cage.vertices[v].weights = hipWeights(hipShare(0, k), side)))
    for (let loop = 1; loop <= LOOPS; loop++) {
      const t = loop / LOOPS
      const ids = Array.from({ length: RING }, (_, k) => put(hip.leg(loop, k, cage.vertices[groin[0][k]].p), hipWeights(hipShare(loop, k), side), true, mix(cage.vertices[groin[n][k]].soft ?? 0, [15, 16, 17, 18].includes(k) ? 0.3 : 0.6, step(0, 0.6, t))))
      cage.bridge(previous, ids)
      legIds[n].push((previous = ids))
    }
    for (const row of LEG_ROWS) {
      const ids = Array.from({ length: RING }, (_, k) => put(clear(leg.at(row, legAngle(k))), legChain(row, side), row < 0.45, row < 1.75 ? 0.2 + 0.4 * step(0.95, 0.4, row) : 0))
      cage.bridge(previous, ids)
      legIds[n].push((previous = ids))
    }
    // the ankle the foot grows from has sixteen columns
    const ankleAngle = Array.from({ length: 16 }, (_, i) => -45 + 22.5 * i)
    const ankle = ankleAngle.map((phi) => put(leg.at(1.91, phi), legChain(1.91, side), false, 0))
    cage.zip(previous, Array.from({ length: RING }, (_, k) => legAngle(k)), ankle, ankleAngle)
    handAndFoot.foot(cage, person, m, side, ankle)
  })

  // the arms, from the opening between trunk, girdle and shoulder
  const armIds: number[][][] = [[], []]
  const openingColumns: [number, number][] = [
    ...Array.from({ length: 8 }, (_, i): [number, number] => [0, ARM_FIRST + i]),
    ...[1, 2, 3, 4].map((row): [number, number] => [row, ARM_LAST]),
    ...[4, 3, 2, 1].map((row): [number, number] => [row, ARM_FIRST]),
  ]
  const shoulder = j.shoulder
  // front wall, back wall and floor of the armpit below; the tip of the shoulder on top
  const tip = m.heights.acromion - 0.009 * s
  const cy = mix(holeY, tip, 0.52)
  const opening = openingColumns.map((_, k): Vec3 => {
    const a = armAngle(k) * DEG
    const cos = Math.cos(a), sin = Math.sin(a)
    const wall = Math.abs(sin) ** 0.8 * Math.sign(sin)
    const x = shoulder[0] + (cos > 0 ? mix(-0.012, 0.012, cos) : mix(-0.012, -0.02, -cos)) * s
    return [x, cos > 0 ? cy + (tip - cy) * cos ** 0.9 : cy + (cy - holeY) * -((-cos) ** 0.8), shoulder[2] + (sin > 0 ? 0.062 : 0.076) * s * wall]
  })
  const upperAxis = normalize(sub(j.elbow, shoulder)), upperLength = distance(j.elbow, shoulder)
  const from = opening.map((p) => dot(sub(p, shoulder), upperAxis) / upperLength)
  SIDES.forEach((side, n) => {
    const rim = openingColumns.map(([row, c], k) => {
      const id = girdleIds[row][side === 'l' ? c : mirrorColumn(c)]
      const a = armAngle(k) * DEG
      const v = cage.vertices[id]
      v.p = side === 'l' ? opening[k] : mirrorX(opening[k])
      const up = Math.max(0, Math.cos(a)), under = Math.max(0, -Math.cos(a))
      const ahead = Math.max(0, Math.sin(a)), aft = Math.max(0, -Math.sin(a))
      // the skin over the tip of the shoulder belongs to clavicle and scapula, not to the arm
      v.weights = [
        [`clavicle_${side}`, ahead + 0.5 * up],
        [`scapula_${side}`, aft + 0.5 * up],
        ['spine_03', 0.6 * under],
        [`shoulder_half_${side}`, 0.4 * under + 0.2 * (ahead + aft)],
      ]
      v.garment = true
      return id
    })
    armIds[n].push(rim)
    let previous = rim
    ARM_ROWS.forEach((row, index) => {
      const ids = Array.from({ length: 16 }, (_, k) => {
        const a = armAngle(k) * DEG
        // rows start from the opening, which lies further down the arm on its inner side
        const along = from[k] + (HAND_ON - from[k]) * (row / HAND_ON)
        const near = Math.max(0, 1 - (index + 1) / 4)
        const p = lerp(arm.at(row < HAND_ON ? along : row, armAngle(k)), opening[k], near * near)
        // the outer top stays with the girdle longest, the armpit lets go first
        const u = Math.max(0, Math.min(1, (index + 1) / 6 - 0.2 * Math.cos(a)))
        const base: Weights = Math.cos(a) < -0.3 ? [['spine_03', 1]] : [[`clavicle_${side}`, 0.5 + 0.4 * Math.sin(a)], [`scapula_${side}`, 0.5 - 0.4 * Math.sin(a)]]
        const bones = chain(row, [[0.3, 'upperarm_twist_01'], [0.6, 'upperarm'], [0.86, 'upperarm'], [1.14, 'lowerarm'], [1.38, 'lowerarm_twist_01'], [1.72, 'lowerarm_twist_02'], [1.95, 'lowerarm_twist_02'], [2.08, 'hand']]).map(([name, w]): [string, number] => [`${name}_${side}`, w])
        const middle: Weights = [[`shoulder_half_${side}`, 1]]
        const weights = u < 0.5 ? blend(base, middle, 2 * u) : blend(middle, bones, 2 * u - 1)
        return cage.add({ p: side === 'l' ? p : mirrorX(p), weights, soft: (0.12 + 0.3 * step(1, 0.4, row)) * step(1.85, 1.5, row) })
      })
      cage.bridge(previous, ids)
      armIds[n].push((previous = ids))
    })
    const wristAngle = Array.from({ length: 12 }, (_, i) => 30 * i)
    const wrist = wristAngle.map((phi) => {
      const p = arm.at(2, phi)
      return cage.add({ p: side === 'l' ? p : mirrorX(p), weights: [[`lowerarm_twist_02_${side}`, 0.4], [`hand_${side}`, 0.6]] })
    })
    cage.zip(previous, Array.from({ length: 16 }, (_, k) => armAngle(k)), wrist, wristAngle)
    handAndFoot.hand(cage, person, m, side, wrist)
  })

  const layout: Layout = { trunk: trunkIds, girdle: girdleIds, neck: neckIds, strip: stripIds, leg: legIds, arm: armIds }
  return { cage, layout, trunk, leg, arm }
}
