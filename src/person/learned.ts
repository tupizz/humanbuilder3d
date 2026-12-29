/** The sizes of the finished learned body, for everybody who asks how big a person is. */
import { BONES, bone } from '../body/skeleton.ts'
import type { Person } from './person.ts'
import { carried } from './posture.ts'
import { bonePlace, point, solve, tape, type Solution } from './solve.ts'
import { targets, type Measures } from './targets.ts'
import type { Vec3 } from './vec.ts'

const CHEST = bone('spine_03'), HAND = bone('hand_l')

const known = new WeakMap<Person, Measures>()

/** Solved once for each person: the head, the hair and the resting pose all ask again. */
export function learnedMeasures(person: Person, asked?: Measures, body?: Solution): Measures {
  let measures = body ? undefined : known.get(person)
  if (!measures) {
    asked ??= targets(person)
    known.set(person, (measures = read(person, asked, body ?? solve(person, asked))))
  }
  return measures
}

/** What is not read from the body itself stays as it was asked. */
function read(person: Person, asked: Measures, body: Solution): Measures {
  const { numbers: x, scale: s } = body
  const place = (p: Vec3): Vec3 => [p[0] * s, (p[1] - body.floor) * s, (p[2] - body.ankle) * s]
  const bent = (b: number, p: Vec3) => (body.bend ? carried(body.bend, b, p) : p)
  const rest = BONES.map((name, i): Vec3 => (name === 'root' ? [0, 0, 0] : place(bent(i, bonePlace(i, x)))))
  const at = (name: string) => rest[bone(name)], skin = (name: Parameters<typeof point>[0]) => place(name === 'notch' ? bent(CHEST, point(name, x)) : name === 'fingertip' || name.startsWith('hand') ? bent(HAND, point(name, x)) : point(name, x))
  const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const ring = Object.fromEntries((['neck', 'chest', 'waist', 'seat', 'thigh', 'lowerThigh', 'calf', 'upperArm', 'forearm', 'wrist', 'ankle'] as const).map((name) => [name, tape(name, x)])) as Record<'neck' | 'chest' | 'waist' | 'seat' | 'thigh' | 'lowerThigh' | 'calf' | 'upperArm' | 'forearm' | 'wrist' | 'ankle', ReturnType<typeof tape>>
  const ankle = at('foot_l'), ball = at('ball_l'), heel = skin('heel'), toe = skin('toe')
  return {
    ...asked,
    heights: { ...asked.heights, suprasternale: skin('notch')[1], malleolus: ankle[1], knee: at('calf_l')[1] },
    length: { ...asked.length, upperArm: apart(at('upperarm_l'), at('lowerarm_l')), forearm: apart(at('lowerarm_l'), at('hand_l')), hand: apart(at('hand_l'), skin('fingertip')), foot: toe[2] - heel[2] },
    breadth: { ...asked.breadth, chest: ring.chest.wide * s, waist: ring.waist.wide * s, hip: ring.seat.wide * s, hand: apart(skin('handIn'), skin('handOut')), foot: skin('footOut')[0] - skin('footIn')[0], heel: skin('heelOut')[0] - skin('heelIn')[0] },
    depth: { chest: ring.chest.deep * s, waist: ring.waist.deep * s, buttock: ring.seat.deep * s },
    girth: {
      ...asked.girth, neck: ring.neck.girth * s, chest: ring.chest.girth * s, waist: ring.waist.girth * s, buttock: ring.seat.girth * s, thigh: ring.thigh.girth * s, lowerThigh: ring.lowerThigh.girth * s,
      calf: ring.calf.girth * s, biceps: ring.upperArm.girth * s, forearm: ring.forearm.girth * s, wrist: ring.wrist.girth * s, ankle: ring.ankle.girth * s,
    },
    joints: {
      pelvis: at('pelvis'), spine_01: at('spine_01'), spine_02: at('spine_02'), spine_03: at('spine_03'), neck_01: at('neck_01'), neck_02: at('neck_02'), head: at('head'), jaw: at('jaw'), eye: at('eye_l'),
      clavicle: at('clavicle_l'), scapula: at('scapula_l'), shoulder: at('upperarm_l'), elbow: at('lowerarm_l'), wrist: at('hand_l'), hip: at('thigh_l'), knee: at('calf_l'), ankle, ball,
      toe: [ball[0], 0.014 * (person.height / 1.7), toe[2]], heel: [ankle[0], 0.02 * (person.height / 1.7), heel[2]],
    },
    rest,
  }
}
