/** Hands with five fingers and feet with heel, arch and toes, shaped directly by the cage. */
import type { Measures } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import type { Region } from '../person/part.ts'
import { add, cross, dot, lerp, normalize, scale, sub, type Vec3 } from '../person/vec.ts'
import { armFrame, chain, mirrorX, type Cage, type Side, type Weights } from './cage.ts'

const sum = (...v: Vec3[]) => v.reduce(add)

export interface Digit {
  name: string
  /** joint centres: metacarpal base, knuckle, middle joint, last joint, tip */
  joints: Vec3[]
}

export interface HandLayout {
  wrist: Vec3
  /** along the hand, back of the hand, thumb side */
  d: Vec3
  u: Vec3
  w: Vec3
  palm: number
  breadth: number
  digits: Digit[]
}

const FINGER_LENGTH = [0.93, 1, 0.955, 0.77]
const FINGER_NAMES = ['index', 'middle', 'ring', 'pinky']

export function handLayout(m: Measures, side: Side): HandLayout {
  const frame = armFrame(m, 'l')
  const elbow = m.joints.elbow, wrist = m.joints.wrist
  const d = normalize(sub(wrist, elbow))
  const u = frame.u(2), w = frame.w(2)
  const L = m.length.hand, palm = m.length.palm, breadth = m.breadth.hand
  const at = (along: number, across: number, up: number) => sum(wrist, scale(d, along), scale(w, across), scale(u, up))
  const digits: Digit[] = []
  const curl = (base: Vec3, dir: Vec3, lengths: number[], bend: number) => {
    const points = [base]
    let angle = 0, p = base
    for (const length of lengths) {
      angle += bend
      p = add(p, scale(normalize(sub(scale(dir, Math.cos(angle)), scale(u, Math.sin(angle)))), length))
      points.push(p)
    }
    return points
  }

  const thumbBase = at(0.13 * palm, 0.19 * breadth, -0.05 * breadth)
  const thumbDir = normalize(sum(scale(d, 0.72), scale(w, 0.62), scale(u, -0.26)))
  const thumbMcp = add(thumbBase, scale(thumbDir, 0.235 * L))
  const thumbDir2 = normalize(sum(scale(d, 0.9), scale(w, 0.36), scale(u, -0.24)))
  const thumbIp = add(thumbMcp, scale(thumbDir2, 0.165 * L))
  const thumbTip = add(thumbIp, scale(normalize(sum(thumbDir2, scale(d, 0.1))), 0.135 * L))
  digits.push({ name: 'thumb', joints: [thumbBase, thumbMcp, thumbIp, thumbTip] })

  FINGER_NAMES.forEach((name, f) => {
    const across = (1.5 - f) * 0.245 * breadth
    const meta = at(0.14 * palm, across * 0.55, 0)
    const knuckle = at((f === 3 ? 0.86 : f === 0 ? 0.93 : 0.95) * palm, across, 0)
    const total = (L - palm) * FINGER_LENGTH[f] + (palm - dot(sub(knuckle, wrist), d))
    const dir = normalize(add(d, scale(w, (1.5 - f) * 0.022)))
    const joints = curl(knuckle, dir, [total * 0.49, total * 0.28, total * 0.23], 0.075 + f * 0.012)
    digits.push({ name, joints: [meta, ...joints] })
  })
  if (side === 'l') return { wrist, d, u, w, palm, breadth, digits }
  return { wrist: mirrorX(wrist), d: mirrorX(d), u: mirrorX(u), w: mirrorX(w), palm, breadth, digits: digits.map((g) => ({ name: g.name, joints: g.joints.map(mirrorX) })) }
}

/**
 * Grows a tube out of a loop of existing vertices. Ring angles are fitted to the loop so it does not twist.
 * Returns the last ring.
 */
function tube(
  cage: Cage,
  rim: number[],
  path: { c: Vec3; t: Vec3; a: number; b: number }[],
  up: Vec3,
  vertex: (p: Vec3, o: Vec3, ring: number) => Weights,
  region: (ring: number, direction: Vec3) => Region = () => 'skin',
): number[] {
  const n = rim.length
  const basis = (t: Vec3) => {
    const e1 = normalize(sub(up, scale(t, dot(up, t))))
    return [e1, cross(t, e1)]
  }
  const [e1, e2] = basis(path[0].t)
  const centre = rim.reduce<Vec3>((c, id) => add(c, scale(cage.vertices[id].p, 1 / n)), [0, 0, 0])
  const angles = rim.map((id) => {
    const r = sub(cage.vertices[id].p, centre)
    return Math.atan2(dot(r, e2), dot(r, e1))
  })
  let winding = 0
  for (let i = 0; i < n; i++) winding += Math.atan2(Math.sin(angles[(i + 1) % n] - angles[i]), Math.cos(angles[(i + 1) % n] - angles[i]))
  const step = (Math.sign(winding) * 2 * Math.PI) / n
  let sin = 0, cos = 0
  angles.forEach((angle, k) => {
    sin += Math.sin(angle - step * k)
    cos += Math.cos(angle - step * k)
  })
  const base = Math.atan2(sin, cos)

  let previous = rim
  path.forEach((ring, r) => {
    const [f1, f2] = basis(ring.t)
    const directions: Vec3[] = []
    const ids = rim.map((_, k) => {
      const phi = base + step * k
      const direction = add(scale(f1, Math.cos(phi)), scale(f2, Math.sin(phi)))
      directions.push(direction)
      const p = sum(ring.c, scale(f1, ring.a * Math.cos(phi)), scale(f2, ring.b * Math.sin(phi)))
      return cage.add({ p, o: ring.c, groups: [], weights: vertex(p, ring.c, r) })
    })
    cage.bridge(previous, ids, (i) => region(r, normalize(add(directions[i], directions[(i + 1) % n]))))
    previous = ids
  })
  return previous
}

const along = (points: Vec3[], x: number): Vec3 => {
  const i = Math.max(0, Math.min(points.length - 2, Math.floor(x)))
  return lerp(points[i], points[i + 1], x - i)
}

function hand(cage: Cage, person: Person, m: Measures, side: Side, wrist: number[]) {
  const layout = handLayout(m, side)
  const { d, u, w, palm, breadth } = layout
  const origin = layout.wrist
  const plump = 1 + 0.5 * (person.fat - 0.24)
  const thick = (breadth / 0.084) * plump
  const at = (alongHand: number, across: number, up: number) => sum(origin, scale(d, alongHand), scale(w, across), scale(u, up))
  const handWeights: Weights = [[`hand_${side}`, 1]]
  // ring index: back of the hand thumb to little finger, little side, palm little to thumb, thumb side
  const fromArm = Array.from({ length: 12 }, (_, i) => wrist[(((2 - i) % 12) + 12) % 12])

  const columns = [1, 0.5, 0, -0.5, -1]
  const section = (s: number, half: number, top: number[], bottom: number[], weights: Weights) => {
    const ids: number[] = []
    const put = (p: Vec3) => ids.push(cage.add({ p, o: at(s * palm, 0, 0), groups: [], weights }))
    columns.forEach((c, i) => put(at(s * palm, c * half, top[i] * thick)))
    put(at(s * palm, -half * 1.1, -0.001))
    for (let i = 4; i >= 0; i--) put(at(s * palm, columns[i] * half, -bottom[i] * thick))
    put(at(s * palm, half * 1.08, -0.001))
    return ids
  }
  const p1 = section(0.36, breadth * 0.45, [0.013, 0.017, 0.0175, 0.0165, 0.012], [0.0215, 0.0175, 0.0135, 0.016, 0.018], handWeights)
  const p2 = section(0.68, breadth * 0.5, [0.012, 0.0145, 0.0148, 0.014, 0.0115], [0.0155, 0.0135, 0.0125, 0.0135, 0.014], [[`hand_${side}`, 0.6], [`middle_metacarpal_${side}`, 0.4]])
  const p3 = section(0.93, breadth * 0.515, [0.0135, 0.0168, 0.0165, 0.0155, 0.0122], [0.0108, 0.011, 0.011, 0.0108, 0.0102], handWeights)
  // the knuckle row follows each finger's metacarpal
  for (let k = 0; k < 12; k++) {
    const column = k <= 4 ? k : k === 5 ? 4 : k <= 10 ? 10 - k : 0
    const finger = FINGER_NAMES[Math.min(3, Math.max(0, column - (column > 1 ? 1 : 0)))]
    cage.vertices[p3[k]].weights = [[`${finger}_metacarpal_${side}`, 0.75], [`hand_${side}`, 0.25]]
  }

  // the thumb leaves a gap in the first strip of the thumb side
  for (let i = 0; i < 12; i++) {
    const j = (i + 1) % 12
    if (i !== 10 && i !== 11) cage.face([fromArm[i], fromArm[j], p1[j], p1[i]], i >= 5 && i < 10 ? 'palm' : 'skin')
  }
  cage.bridge(p1, p2, (i) => (i >= 5 && i < 10 ? 'palm' : 'skin'))
  cage.bridge(p2, p3, (i) => (i >= 5 && i < 10 ? 'palm' : 'skin'))

  const mid = [p3[11], ...[1, 2, 3].map((k) => cage.add({ p: at(0.985 * palm, columns[k] * breadth * 0.515, -0.0015), o: at(0.93 * palm, columns[k] * breadth * 0.515, 0), groups: [], weights: handWeights })), p3[5]]
  layout.digits.slice(1).forEach((digit, f) => {
    const rim = [p3[f], p3[f + 1], mid[f + 1], p3[10 - (f + 1)], p3[10 - f], mid[f]]
    const [, knuckle, pip, dip, tip] = digit.joints
    const line = [knuckle, pip, dip, tip]
    const r = (breadth / 0.084) * plump * [0.0108, 0.0108, 0.0102, 0.0093][f]
    const stations: [number, number, number][] = [[0.52, 1.04, 0.98], [0.8, 0.96, 0.9], [1.0, 1.04, 0.99], [1.25, 0.88, 0.85], [1.75, 0.89, 0.86], [2.0, 0.9, 0.86], [2.3, 0.8, 0.77], [2.72, 0.75, 0.7], [2.94, 0.52, 0.47]]
    const path = stations.map(([x, a, b]) => ({ c: along(line, x), t: normalize(sub(along(line, Math.min(3, x + 0.2)), along(line, Math.max(0, x - 0.2)))), a: r * b, b: r * a }))
    const last = tube(
      cage,
      rim,
      path,
      u,
      (_, c) => {
        const t = dot(sub(c, knuckle), sub(tip, knuckle)) / dot(sub(tip, knuckle), sub(tip, knuckle))
        const len = (k: number) => dot(sub(line[k], knuckle), sub(tip, knuckle)) / dot(sub(tip, knuckle), sub(tip, knuckle))
        return chain(t, [
          [-0.08, `${digit.name}_metacarpal_${side}`],
          [0.12, `${digit.name}_01_${side}`],
          [len(1) - 0.08, `${digit.name}_01_${side}`],
          [len(1) + 0.08, `${digit.name}_02_${side}`],
          [len(2) - 0.07, `${digit.name}_02_${side}`],
          [len(2) + 0.07, `${digit.name}_03_${side}`],
        ])
      },
      (ring, direction) => (ring >= 7 && dot(direction, u) > 0.6 ? 'nail' : dot(direction, u) < -0.5 ? 'palm' : 'skin'),
    )
    cage.face(last)
  })

  const [cmc, mcp, ip, tip] = layout.digits[0].joints
  const rim = [fromArm[0], fromArm[11], fromArm[10], p1[10], p1[11], p1[0]]
  const line = [cmc, mcp, ip, tip]
  const r = (breadth / 0.084) * plump
  const stations: [number, number, number][] = [[0.55, 0.0215, 0.0195], [1.0, 0.0156, 0.0158], [1.4, 0.0118, 0.012], [2.0, 0.0122, 0.0128], [2.35, 0.0105, 0.0112], [2.75, 0.0092, 0.01], [2.95, 0.0062, 0.007]]
  const up = normalize(add(scale(w, 0.55), scale(u, 0.83)))
  const path = stations.map(([x, a, b]) => ({ c: along(line, x), t: normalize(sub(along(line, Math.min(3, x + 0.2)), along(line, Math.max(0, x - 0.2)))), a: a * r, b: b * r }))
  const last = tube(
    cage,
    rim,
    path,
    up,
    (_, __, ring) => [[`thumb_0${ring < 2 ? 1 : ring < 4 ? 2 : 3}_${side}`, 1], ...(ring === 0 ? ([[`hand_${side}`, 0.6]] as Weights) : ring === 2 ? ([[`thumb_01_${side}`, 0.5]] as Weights) : [])],
    (ring, direction) => (ring >= 5 && dot(direction, up) > 0.6 ? 'nail' : 'skin'),
  )
  cage.face(last)
}

export interface FootLayout {
  /** foot coordinates (outward, up, forward from the ankle) to the world */
  at(x: number, y: number, z: number): Vec3
  /** direction, not position */
  dir(x: number, y: number, z: number): Vec3
  /** foot length */
  length: number
}

export function footLayout(m: Measures, side: Side): FootLayout {
  const out = 0.1
  const sign = side === 'l' ? 1 : -1
  const ankle = m.joints.ankle
  const turn = (x: number, z: number) => [x * Math.cos(out) + z * Math.sin(out), -x * Math.sin(out) + z * Math.cos(out)]
  return {
    length: m.length.foot,
    at(x, y, z) {
      const [rx, rz] = turn(x, z)
      return [sign * (ankle[0] + rx), y, ankle[2] + rz]
    },
    dir(x, y, z) {
      const [rx, rz] = turn(x, z)
      return [sign * rx, y, rz]
    },
  }
}

function foot(cage: Cage, person: Person, m: Measures, side: Side, ankleRing: number[]) {
  const f = footLayout(m, side)
  const k = f.length / 0.265
  const wide = (m.breadth.foot / (0.11 * k)) * (1 + 0.25 * (person.fat - 0.24))
  const heel = (0.975 * m.breadth.heel) / (0.0605 * k) / wide
  // ring index 0..6 top from the big toe side, 7 outer side, 8..14 sole from the outer side, 15 inner side;
  // the leg's ankle ring is one step behind it
  const fromLeg = Array.from({ length: 16 }, (_, i) => ankleRing[(i + 15) % 16])
  const footBone = `foot_${side}`, ball = `ball_${side}`
  interface Section { y: number; z: number; tilt: number; a: number; top: number; bottom: number; arch: number; weights: Weights }
  const sections: Section[] = [
    { y: m.joints.ankle[1] / k - 0.002, z: -0.002, tilt: 14, a: 0.0335, top: 0.034, bottom: 0.045, arch: 0, weights: [[`calf_twist_01_${side}`, 0.4], [footBone, 0.6]] },
    { y: 0.051, z: -0.004, tilt: 46, a: 0.0335, top: 0.04, bottom: 0.064, arch: 0, weights: [[footBone, 1]] },
    { y: 0.043, z: 0.016, tilt: 74, a: 0.04, top: 0.036, bottom: 0.045, arch: 0.004, weights: [[footBone, 1]] },
    { y: 0.0345, z: 0.053, tilt: 90, a: 0.042, top: 0.033, bottom: 0.0335, arch: 0.014, weights: [[footBone, 1]] },
    { y: 0.028, z: 0.092, tilt: 90, a: 0.047, top: 0.027, bottom: 0.0275, arch: 0.012, weights: [[footBone, 1]] },
    { y: 0.0215, z: 0.129, tilt: 90, a: 0.052, top: 0.0205, bottom: 0.0215, arch: 0.002, weights: [[footBone, 0.5], [ball, 0.5]] },
    { y: 0.0165, z: 0.152, tilt: 90, a: 0.051, top: 0.0155, bottom: 0.0165, arch: 0, weights: [[ball, 0.85], [footBone, 0.15]] },
  ]
  // heel to toe along the foot, so the toes may sit at a slant
  const topColumns = [-1, -0.72, -0.22, 0.14, 0.46, 0.74, 0.98]
  const slant = [0, 0.004, 0.004, -0.002, -0.008, -0.014, -0.022]
  let previous = fromLeg
  sections.forEach((s, row) => {
    const tilt = (s.tilt * Math.PI) / 180
    const up: Vec3 = [0, Math.sin(tilt), Math.cos(tilt)]
    const last = row === sections.length - 1
    const ids = Array.from({ length: 16 }, (_, i) => {
      const phi = ((i - 3) * Math.PI) / 8
      const c = Math.cos(phi), sn = Math.sin(phi)
      // the heel is round, the forefoot flatter
      const square = row <= 2 ? 1 : 0.8
      let across = Math.sign(sn) * Math.abs(sn) ** square * s.a * wide * (row === 1 || row === 2 ? heel : 1)
      let lift = Math.sign(c) * Math.abs(c) ** square * (c > 0 ? s.top : s.bottom)
      let push = 0
      if (row >= 5 && i !== 7 && i !== 15) {
        const column = i <= 6 ? i : 14 - i
        if (last) across = topColumns[column] * s.a * wide
        push = slant[column] * (row - 4) * 0.5
        lift = (c > 0 ? s.top : -s.bottom) * (column === 0 || column === 6 ? 0.72 : 1) * (column > 3 ? 1 - (column - 3) * 0.1 : 1)
      }
      // the arch: the inner half of the sole leaves the floor
      if (c < -0.1 && sn < 0) lift += s.arch * Math.min(1, -sn * 1.3)
      let x = across, y = s.y + lift * up[1], z = s.z + lift * up[2] + push
      // ankle bones: the inner one sits higher and further forward than the outer one
      if (row === 0) {
        if (i === 15) (x -= 0.0065), (y += 0.008), (z += 0.006)
        if (i === 7) (x += 0.0065), (y -= 0.006), (z -= 0.008)
      }
      const p = f.at(x * k, Math.max(0.0005, y * k), z * k)
      return cage.add({ p, o: f.at(0, s.y * k, s.z * k), groups: [], weights: s.weights })
    })
    cage.bridge(previous, ids, (i) => (row >= 2 && i >= 8 && i < 14 ? 'sole' : 'skin'))
    if (row === 5) cage.stations.push({ name: `ballOfFoot_${side}`, ids })
    previous = ids
  })

  const ring = previous
  const T = (c: number) => ring[c]
  const B = (c: number) => ring[14 - c]
  const web = cage.add({ p: lerp(cage.vertices[T(2)].p, cage.vertices[B(2)].p, 0.5), o: f.at(0, 0.0165 * k, 0.14 * k), groups: [], weights: [[ball, 1]] })
  const toes = [
    { rim: [T(0), T(1), T(2), web, B(2), B(1), B(0), ring[15]], length: 0.06, r: 0.0148, splay: -0.04 },
    { rim: [T(2), T(3), B(3), B(2), web], length: 0.054, r: 0.0096, splay: 0.01 },
    { rim: [T(3), T(4), B(4), B(3)], length: 0.047, r: 0.0089, splay: 0.04 },
    { rim: [T(4), T(5), B(5), B(4)], length: 0.04, r: 0.0085, splay: 0.08 },
    { rim: [T(5), T(6), ring[7], B(6), B(5)], length: 0.033, r: 0.0086, splay: 0.13 },
  ]
  toes.forEach((toe, t) => {
    const base = toe.rim.reduce<Vec3>((c, id) => add(c, scale(cage.vertices[id].p, 1 / toe.rim.length)), [0, 0, 0])
    const forward = normalize(f.dir(toe.splay, 0, 1))
    const r = 1.14 * toe.r * k * Math.min(1.12, wide)
    const stations: [number, number, number][] = t === 0 ? [[0.3, 1.0, 0.92], [0.6, 1.04, 0.9], [0.84, 0.98, 0.8], [0.98, 0.66, 0.55]] : [[0.3, 0.98, 0.95], [0.58, 1.05, 1.0], [0.82, 0.98, 0.9], [0.97, 0.66, 0.6]]
    const path = stations.map(([x, a, b]) => {
      const c = add(base, scale(forward, x * toe.length * k))
      // toes rest on their pads
      c[1] = base[1] + (r * b - base[1]) * Math.min(1, x * 1.8) + (x > 0.4 && x < 0.7 && t > 0 ? r * 0.25 : 0)
      return { c, t: forward, a: r * b, b: r * a }
    })
    const end = tube(cage, toe.rim, path, [0, 1, 0], () => [[ball, 1]], (n, direction) => (n >= 2 && direction[1] > 0.6 ? 'nail' : direction[1] < -0.5 ? 'sole' : 'skin'))
    cage.face(end)
  })
}

export const handAndFoot = { hand, foot }
