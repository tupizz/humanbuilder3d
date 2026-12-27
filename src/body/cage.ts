/**
 * The body's quad cage: rings around the trunk and along each limb, joined at the shoulders, the crotch,
 * the palm and the ball of the foot. The topology is the same for everybody; only positions follow the measures.
 */
import type { Measures } from '../person/measure.ts'
import { NECK_RING, neckRing } from '../person/neck.ts'
import type { Person } from '../person/person.ts'
import { regionId, type Region } from '../person/part.ts'
import { add, cross, lerp, normalize, scale, sub, type Vec3 } from '../person/vec.ts'
import { bone, BONES } from './skeleton.ts'
import { handAndFoot } from './extremities.ts'

/** Parts of the anatomy field a vertex is fitted to; none means the cage shape is kept. */
export const GROUPS = ['trunk', 'arm_l', 'arm_r', 'leg_l', 'leg_r'] as const
export type Group = (typeof GROUPS)[number]
export type Weights = [string, number][]

export interface Vertex {
  p: Vec3
  /** where the fitting ray starts */
  o: Vec3
  groups: Group[]
  weights: Weights
  /** 0 shorts and top, else bare */
  garment?: boolean
}

export interface Station { name: string; ids: number[] }

export class Cage {
  vertices: Vertex[] = []
  faces: number[][] = []
  faceRegion: number[] = []
  /** closed rings that a tape measure goes around */
  stations: Station[] = []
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

export const mirrorWeights = (w: Weights): Weights => w.map(([name, v]) => [name.replace(/_l$/, '_r'), v])

export function denseWeights(cage: Cage): Float32Array {
  const out = new Float32Array(cage.vertices.length * BONES.length)
  cage.vertices.forEach((v, i) => {
    let total = 0
    for (const [, w] of v.weights) total += w
    for (const [name, w] of v.weights) out[i * BONES.length + bone(name)] += w / total
  })
  return out
}

export const SIDES = ['l', 'r'] as const
export type Side = (typeof SIDES)[number]
export const mirrorX = (p: Vec3): Vec3 => [-p[0], p[1], p[2]]

const TRUNK = 24
/** columns of the trunk ring that the arm opens, left side */
const HOLE_FIRST = 4
const HOLE_LAST = 8

interface Level { name: string; y: number; a: number; front: number; back: number; e: number; garment?: boolean }

/** Cross-sections of the trunk from the top of the thighs to the base of the neck. */
export function trunkLevels(m: Measures): Level[] {
  const s = m.stature / 1.7
  const h = m.heights
  const hip = m.breadth.hip / 2, waist = m.breadth.waist / 2, chest = m.breadth.chest / 2
  const wd = m.depth.waist, cd = m.depth.chest, bd = m.depth.buttock
  const shoulder = m.breadth.biacromial / 2
  const topY = m.joints.shoulder[1] + 0.022 * s
  const holeY = Math.min(h.axilla - 0.004 * s, topY - 0.075 * s)
  return [
    { name: 'root', y: h.crotch + 0.028 * s, a: hip * 0.93, front: 0.077 * s, back: -bd * 0.56, e: 2.3, garment: true },
    { name: 'buttock', y: h.buttock + 0.012 * s, a: hip * 0.97, front: 0.087 * s, back: -bd * 0.63, e: 2.4, garment: true },
    { name: 'hip', y: h.trochanter + 0.047 * s, a: hip * 0.96, front: 0.092 * s, back: -bd * 0.54, e: 2.35, garment: true },
    { name: 'belly', y: h.iliocristale - 0.04 * s, a: (hip * 0.45 + waist * 0.55) * 0.97, front: wd * 0.46, back: -wd * 0.45, e: 2.3, garment: true },
    { name: 'waist', y: h.waist - 0.004 * s, a: waist * 0.96, front: wd * 0.51, back: -wd * 0.45, e: 2.3 },
    { name: 'rib', y: h.tenthRib + 0.012 * s, a: waist * 0.3 + chest * 0.67, front: cd * 0.18 + wd * 0.3, back: -cd * 0.14 - wd * 0.3, e: 2.35 },
    { name: 'underchest', y: h.chest - 0.062 * s, a: chest * 0.97, front: cd * 0.48, back: -cd * 0.48, e: 2.4, garment: true },
    { name: 'chest', y: h.chest, a: chest * 1.02, front: cd * 0.5, back: -cd * 0.5, e: 2.5, garment: true },
    { name: 'holeBottom', y: holeY, a: chest * 1.02, front: cd * 0.43, back: -cd * 0.49, e: 2.5, garment: true },
    { name: 'holeMiddle', y: (holeY + topY) / 2, a: shoulder * 0.76, front: cd * 0.34, back: -cd * 0.46, e: 2.5, garment: true },
    { name: 'holeTop', y: topY, a: shoulder * 0.8, front: 0.042 * s + cd * 0.04, back: -cd * 0.34, e: 2.4, garment: true },
  ]
}

function superellipse(t: number, a: number, front: number, back: number, e: number, zc: number): [number, number] {
  const sin = Math.sin(t), cos = Math.cos(t)
  const x = a * Math.sign(sin) * Math.abs(sin) ** (2 / e)
  const half = cos >= 0 ? front - zc : zc - back
  const z = zc + half * Math.sign(cos) * Math.abs(cos) ** (2 / e)
  return [x, z]
}

function trunkWeights(m: Measures, p: Vec3): Weights {
  const j = m.joints
  const w = chain(p[1], [
    [j.pelvis[1] + 0.02, 'pelvis'],
    [j.spine_01[1] + 0.03, 'spine_01'],
    [j.spine_02[1] + 0.02, 'spine_02'],
    [j.spine_03[1] + 0.03, 'spine_03'],
    [j.neck_01[1] + 0.02, 'neck_01'],
  ])
  const side: Side = p[0] >= 0 ? 'l' : 'r'
  const x = Math.abs(p[0])
  const step = (a: number, b: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const blend = (name: string, amount: number) => {
    for (const entry of w) entry[1] *= 1 - amount
    w.push([name, amount])
  }
  // shoulder girdle: clavicle in front and above, scapula behind, then the arm itself
  const high = step(j.spine_03[1] - 0.02, j.shoulder[1], p[1])
  const out = step(0.025, j.shoulder[0] * 0.85, x)
  if (p[2] < -0.02) blend(`scapula_${side}`, 0.75 * out * step(j.spine_03[1] - 0.06, j.spine_03[1] + 0.07, p[1]))
  else blend(`clavicle_${side}`, 0.8 * out * high)
  blend(`upperarm_twist_01_${side}`, 0.5 * step(j.shoulder[0] * 0.62, j.shoulder[0] * 1.05, x) * step(j.shoulder[1] - 0.17, j.shoulder[1] - 0.04, p[1]))
  // the buttocks, groin and hips follow the thigh
  const low = step(j.hip[1] + 0.085, j.hip[1] - 0.06, p[1])
  blend(`thigh_${side}`, low * (0.32 + 0.42 * step(0.01, 0.1, x)))
  return w
}

export function buildCage(person: Person, m: Measures): Cage {
  const cage = new Cage()
  const s = m.stature / 1.7
  const j = m.joints
  const levels = trunkLevels(m)
  const trunk: number[][] = []
  const zc = (l: Level) => (l.front + l.back) / 2

  levels.forEach((level, row) => {
    const ids: number[] = []
    const hole = level.name === 'holeMiddle'
    for (let i = 0; i < TRUNK; i++) {
      const t = (2 * Math.PI * i) / TRUNK
      const column = Math.min(i, TRUNK - i)
      if (hole && column > HOLE_FIRST && column < HOLE_LAST) {
        ids.push(-1)
        continue
      }
      const [x, z] = superellipse(t, level.a, level.front, level.back, level.e, zc(level))
      const p: Vec3 = [i === 0 || i === TRUNK / 2 ? 0 : x, level.y, z]
      const around = column >= HOLE_FIRST && column <= HOLE_LAST && row >= 8
      let o: Vec3 = [x * 0.45, level.y, zc(level)]
      let groups: Group[] = ['trunk']
      if (row === 0 && column > 0 && column < TRUNK / 2) groups = ['trunk', i < TRUNK / 2 ? 'leg_l' : 'leg_r']
      if (around) {
        const arm = i < TRUNK / 2 ? 'arm_l' : 'arm_r'
        const joint = i < TRUNK / 2 ? j.shoulder : mirrorX(j.shoulder)
        o = [joint[0] * 0.8, Math.min(level.y, joint[1]) - 0.012 * s, zc(level) * 0.5 + joint[2] * 0.5]
        groups = level.name === 'holeBottom' ? ['trunk'] : ['trunk', arm]
        if (level.name === 'holeBottom') o = [x * 0.45, level.y, zc(level)]
      }
      ids.push(cage.add({ p, o, groups, weights: trunkWeights(m, p), garment: level.garment }))
    }
    trunk.push(ids)
    if (row < 8) cage.stations.push({ name: level.name, ids })
  })

  // the base of the neck, halfway up to the seam, then the seam itself
  const ring = neckRing(m)
  const top = levels[levels.length - 1]
  const seam: Vec3[] = []
  for (let i = 0; i < TRUNK; i++) {
    const k = i * (NECK_RING / TRUNK) * 3
    seam.push([ring.positions[k], ring.positions[k + 1], ring.positions[k + 2]])
  }
  const trapezius = 0.006 * s * (1 + (person.muscle - (16 + 4 * person.sex)) / 4)
  for (const [name, share] of [['neckBase', 0.52], ['neckRoot', 0.83]] as const) {
    const ids = seam.map((end, i) => {
      const t = (2 * Math.PI * i) / TRUNK
      const [x, z] = superellipse(t, top.a, top.front, top.back, top.e, zc(top))
      // the shoulder slope runs in before it runs up
      const inward = share === 0.52 ? 0.62 : 0.9
      const rise = share === 0.52 ? 0.38 : 0.76
      const p: Vec3 = [x + (end[0] - x) * inward, top.y + (end[1] - top.y) * rise + trapezius * Math.abs(Math.sin(t)) * (share === 0.52 ? 1 : 0.3), z + (end[2] - z) * inward]
      if (i === 0 || i === TRUNK / 2) p[0] = 0
      // a wide round neckline in front, shoulder straps beside it
      return cage.add({ p, o: p, groups: [], weights: trunkWeights(m, p), garment: share === 0.52 && Math.min(i, TRUNK - i) >= 4 })
    })
    cage.stations.push({ name, ids })
    trunk.push(ids)
  }
  cage.neck = seam.map((p, i) => cage.add({ p, o: p, groups: [], weights: [['neck_01', ring.weights[i * 4]], ['neck_02', ring.weights[i * 4 + 1]]] }))
  trunk.push(cage.neck)

  for (let row = 0; row + 1 < trunk.length; row++) {
    const a = trunk[row], b = trunk[row + 1]
    for (let i = 0; i < TRUNK; i++) {
      const k = (i + 1) % TRUNK
      const column = Math.min(i, TRUNK - 1 - i)
      const inHole = (row === 8 || row === 9) && column >= HOLE_FIRST && column < HOLE_LAST
      if (!inHole) cage.face([a[i], a[k], b[k], b[i]])
    }
  }

  // perineum: a strip from the back to the front between the two thighs
  const root = levels[0]
  const perineum = [
    [-0.62, -0.02],
    [-0.02, -0.028],
    [0.58, -0.012],
  ].map(([along, drop]) => {
    const z = zc(root) + along * (along < 0 ? zc(root) - root.back : root.front - zc(root))
    const p: Vec3 = [0, root.y + drop * s, z]
    return cage.add({ p, o: p, groups: [], weights: [['pelvis', 1]], garment: true })
  })

  for (const side of SIDES) {
    const mirrored = side === 'r'
    const flip = (p: Vec3) => (mirrored ? mirrorX(p) : p)
    leg(cage, person, m, side, trunk[0], perineum)
    // the arm starts from the twelve vertices around the hole
    const column = (c: number) => (mirrored ? (TRUNK - c) % TRUNK : c)
    const lower = trunk[8], middle = trunk[9], upper = trunk[10]
    const rim = [
      upper[column(6)], upper[column(5)], upper[column(4)], middle[column(4)], lower[column(4)], lower[column(5)],
      lower[column(6)], lower[column(7)], lower[column(8)], middle[column(8)], upper[column(8)], upper[column(7)],
    ]
    const wrist = arm(cage, person, m, side, rim, flip)
    handAndFoot.hand(cage, person, m, side, wrist)
  }
  return cage
}

interface Ring { s: number; a: number; b: number }

/** A limb ring: `u` is the direction of angle zero, `w` of angle ninety. */
function limbRing(cage: Cage, centre: Vec3, u: Vec3, w: Vec3, a: number, b: number, angles: number[], vertex: (p: Vec3, o: Vec3) => Vertex): number[] {
  return angles.map((phi) => {
    const c = Math.cos(phi), s = Math.sin(phi)
    const p = add(add(centre, scale(u, a * c)), scale(w, b * s))
    return cage.add(vertex(p, centre))
  })
}

export interface LimbFrame { at(s: number): Vec3; u(s: number): Vec3; w(s: number): Vec3 }

/** Frame along a two-bone limb; `s` is 0 at the top joint, 1 at the middle one, 2 at the end. */
export function limbFrame(top: Vec3, middle: Vec3, end: Vec3, front: Vec3): LimbFrame {
  const d1 = normalize(sub(middle, top)), d2 = normalize(sub(end, middle))
  const dir = (s: number) => normalize(lerp(d1, d2, Math.max(0, Math.min(1, (s - 0.82) / 0.36))))
  const w = (s: number) => {
    const d = dir(s)
    const k = d[0] * front[0] + d[1] * front[1] + d[2] * front[2]
    return normalize(sub(front, scale(d, k)))
  }
  return {
    at: (s) => (s <= 1 ? lerp(top, middle, s) : lerp(middle, end, s - 1)),
    u: (s) => normalize(cross(w(s), dir(s))),
    w,
  }
}

export function armFrame(m: Measures, side: Side): LimbFrame {
  const flip = (p: Vec3) => (side === 'r' ? mirrorX(p) : p)
  const f = limbFrame(flip(m.joints.shoulder), flip(m.joints.elbow), flip(m.joints.wrist), [0, 0, 1])
  // angle zero points up and out (the back of the hand), ninety to the front (the thumb)
  // the mirrored frame turns the other way round, so the outer direction flips back
  return { at: f.at, u: (s) => (side === 'r' ? scale(f.u(s), -1) : f.u(s)), w: f.w }
}

/** Upper arm, elbow and forearm radii from the girths. */
export function armRings(person: Person, m: Measures): Ring[] {
  const upper = (m.girth.biceps * 0.915) / (2 * Math.PI)
  const fore = (m.girth.forearm * 0.93) / (2 * Math.PI)
  const wrist = m.girth.wrist / (2 * Math.PI)
  const elbow = wrist * 0.75 + upper * 0.42 + 0.004 * person.fat
  const delt = upper * 1.13
  return [
    { s: 0.16, a: delt * 1.04, b: delt * 1.06 },
    { s: 0.26, a: delt * 0.98, b: delt },
    { s: 0.38, a: upper, b: upper * 1.02 },
    { s: 0.5, a: upper * 0.99, b: upper * 1.03 },
    { s: 0.65, a: upper * 0.95, b: upper * 0.97 },
    { s: 0.8, a: upper * 0.86, b: upper * 0.87 },
    { s: 0.91, a: elbow * 1.0, b: elbow * 0.97 },
    { s: 1.0, a: elbow * 1.02, b: elbow * 0.96 },
    { s: 1.09, a: fore * 0.93, b: fore * 0.98 },
    { s: 1.2, a: fore * 0.95, b: fore * 1.07 },
    { s: 1.34, a: fore * 0.9, b: fore * 1.02 },
    { s: 1.52, a: fore * 0.73, b: fore * 0.86 },
    { s: 1.72, a: wrist * 0.86, b: wrist * 1.07 },
    { s: 1.88, a: wrist * 0.76, b: wrist * 1.13 },
    { s: 2.0, a: wrist * 0.78, b: wrist * 1.14 },
  ]
}

function armWeights(s: number, side: Side): Weights {
  const w = chain(s, [
    [0.05, 'upperarm_twist_01'],
    [0.6, 'upperarm'],
    [0.86, 'upperarm'],
    [1.14, 'lowerarm'],
    [1.38, 'lowerarm_twist_01'],
    [1.72, 'lowerarm_twist_02'],
    [1.95, 'lowerarm_twist_02'],
    [2.08, 'hand'],
  ])
  return w.map(([name, v]) => [`${name}_${side}`, v])
}

function arm(cage: Cage, person: Person, m: Measures, side: Side, rim: number[], flip: (p: Vec3) => Vec3): number[] {
  const frame = armFrame(m, side)
  const mirrored = side === 'r'
  const angles = Array.from({ length: 12 }, (_, k) => (2 * Math.PI * k) / 12)
  let previous = rim
  for (const ring of armRings(person, m)) {
    const centre = frame.at(ring.s)
    const u = mirrored ? mirrorX(armFrame(m, 'l').u(ring.s)) : frame.u(ring.s)
    const w = frame.w(ring.s)
    const ids = limbRing(cage, centre, u, w, ring.a, ring.b, angles, (p, o) => {
      const near = ring.s < 0.3
      return { p, o, groups: near ? (['trunk', `arm_${side}`] as Group[]) : [`arm_${side}` as Group], weights: near ? [[`upperarm_twist_01_${side}`, 0.8], [`scapula_${side}`, 0.2]] : armWeights(ring.s, side), garment: false }
    })
    cage.bridge(previous, ids)
    if (ring.s === 0.5 || ring.s === 1.2 || ring.s === 2) cage.stations.push({ name: `${ring.s === 0.5 ? 'biceps' : ring.s === 1.2 ? 'forearm' : 'wrist'}_${side}`, ids })
    previous = ids
  }
  void flip
  return previous
}

export function legRings(person: Person, m: Measures): Ring[] {
  const thigh = m.girth.thigh / (2 * Math.PI)
  const low = m.girth.lowerThigh / (2 * Math.PI)
  const calf = m.girth.calf / (2 * Math.PI)
  const ankle = m.girth.ankle / (2 * Math.PI)
  const knee = low * 0.93 + 0.012 * person.fat
  const j = m.joints
  const fold = (j.hip[1] - (m.heights.crotch - 0.028 * (m.stature / 1.7))) / (j.hip[1] - j.knee[1])
  return [
    { s: fold * 0.72, a: thigh * 1.05, b: thigh * 1.04 },
    { s: fold * 1.1, a: thigh, b: thigh * 1.01 },
    { s: 0.36, a: thigh * 0.93, b: thigh * 0.95 },
    { s: 0.5, a: thigh * 0.84, b: thigh * 0.87 },
    { s: 0.64, a: thigh * 0.73, b: thigh * 0.77 },
    { s: 0.78, a: low * 1.02, b: low * 1.02 },
    { s: 0.9, a: knee * 0.98, b: knee * 0.98 },
    { s: 1.0, a: knee, b: knee * 1.02 },
    { s: 1.09, a: knee * 0.92, b: knee * 0.9 },
    { s: 1.19, a: calf * 0.9, b: calf * 0.96 },
    { s: 1.3, a: calf * 0.95, b: calf * 1.05 },
    { s: 1.45, a: calf * 0.91, b: calf * 0.95 },
    { s: 1.62, a: calf * 0.72, b: calf * 0.74 },
    { s: 1.78, a: ankle * 1.03, b: ankle * 1.05 },
    { s: 1.9, a: ankle * 0.94, b: ankle * 1.02 },
  ]
}

export function legFrame(m: Measures, side: Side): LimbFrame {
  const flip = (p: Vec3) => (side === 'r' ? mirrorX(p) : p)
  return limbFrame(flip(m.joints.hip), flip(m.joints.knee), flip(m.joints.ankle), [0, 0, 1])
}

function legWeights(s: number, side: Side): Weights {
  const w = chain(s, [
    [0.05, 'thigh_twist_01'],
    [0.55, 'thigh'],
    [0.86, 'thigh'],
    [1.13, 'calf'],
    [1.4, 'calf'],
    [1.8, 'calf_twist_01'],
  ])
  return w.map(([name, v]) => [`${name}_${side}`, v])
}

function leg(cage: Cage, person: Person, m: Measures, side: Side, root: number[], perineum: number[]) {
  const mirrored = side === 'r'
  // front centre, round the outside to the back centre, then forward again between the legs
  const rim = [...Array.from({ length: 13 }, (_, i) => root[mirrored ? (TRUNK - i) % TRUNK : i]), ...perineum]
  const frame = legFrame(m, 'l')
  const angles = Array.from({ length: 16 }, (_, i) => -Math.PI / 4 + (2 * Math.PI * i) / 16)
  const flip = (p: Vec3) => (mirrored ? mirrorX(p) : p)
  let previous = rim
  let ankle: number[] = []
  legRings(person, m).forEach((ring, row) => {
    const centre = frame.at(ring.s)
    // the outer side of a left leg is +x
    const out = normalize(cross(sub(frame.at(Math.min(2, ring.s + 0.05)), frame.at(Math.max(0, ring.s - 0.05))), [0, 0, 1]))
    const u: Vec3 = [0, 0, 1]
    const w: Vec3 = out[0] >= 0 ? out : scale(out, -1)
    const ids = angles.map((phi) => {
      const c = Math.cos(phi), s = Math.sin(phi)
      const p = add(add(centre, scale(u, ring.b * c)), scale(w, ring.a * s))
      // high on the thigh the two legs must not cross the middle
      if (p[0] < 0.004) p[0] = 0.004 + Math.max(0, p[0] + 0.02) * 0.1
      const near = row < 2
      return cage.add({ p: flip(p), o: flip(centre), groups: near ? ['trunk', `leg_${side}`] : [`leg_${side}`], weights: near ? [[`thigh_${side}`, 0.72], ['pelvis', 0.28]] : legWeights(ring.s, side), garment: ring.s < 0.45 })
    })
    cage.bridge(previous, ids)
    if (row === 1) cage.stations.push({ name: `thigh_${side}`, ids })
    if (ring.s === 0.78) cage.stations.push({ name: `lowerThigh_${side}`, ids })
    if (ring.s === 1.3) cage.stations.push({ name: `calf_${side}`, ids })
    if (ring.s === 1.9) cage.stations.push({ name: `ankle_${side}`, ids })
    previous = ids
    ankle = ids
  })
  handAndFoot.foot(cage, person, m, side, ankle)
}
