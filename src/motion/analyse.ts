/** Runs the engine and measures what it did, the same way for tests, films and reports. */
import { bone } from '../body/skeleton.ts'
import type { Person } from '../person/person.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Cycle } from './curves.ts'
import { sampleCurve } from './curves.ts'
import { goalSole, footShape } from './feet.ts'
import { convexHull, clampToHull, Mover, type Command, type Frame } from './mover.ts'
import type { Posed } from './rules.ts'
import { People } from './real/people.ts'
import { Doing } from './real/doing.ts'
import { drawOf, type Curves } from './real/gait.ts'
import { Known, type Run, type Stairs } from './real/known.ts'
import type { Library } from './real/piece.ts'
import wave from './real/data/wave.json' with { type: 'json' }
import talk from './real/data/talk.json' with { type: 'json' }
import point from './real/data/point.json' with { type: 'json' }
import { gesture, readGesture } from './real/gesture.ts'
import acts from './real/data/acts.json' with { type: 'json' }
import gait from './real/data/gait.json' with { type: 'json' }
import run from './real/data/run.json' with { type: 'json' }
import stairs from './real/data/stairs.json' with { type: 'json' }
import steps from './real/data/steps.json' with { type: 'json' }
import type { Shared } from './moves.ts'
import type { Rig } from './solver.ts'

const deg = Math.PI / 180

export interface Moment {
  frame: Frame
  /** angles of each leg as a laboratory reads them, degrees */
  leg: Record<'l' | 'r', { thigh: number; knee: number; ankle: number }>
  /** lowest point of each sole over its floor, and the sole points */
  clearance: Record<'l' | 'r', number>
  soles: ReturnType<Mover['soles']>
}

export interface Script { at: number; command: Command }

export function legAngles(frame: Frame, side: 'l' | 'r') {
  const [h, k, a] = ['thigh', 'calf', 'foot'].map((n) => frame.world.position[bone(`${n}_${side}`)])
  // in the plane of the way the pelvis faces
  const yaw = frame.angles.pelvis!.turn!
  const ahead = (from: Vec3, to: Vec3) => Math.atan2((to[0] - from[0]) * Math.sin(yaw) + (to[2] - from[2]) * Math.cos(yaw), from[1] - to[1]) / deg
  const thigh = ahead(h, k)
  return { thigh, knee: thigh - ahead(k, a), ankle: frame.angles[side]!.leg!.dorsi! / deg }
}

/** Whoever moves as the page shows it: measured movement wherever there is some, our engine for the rest. */
export const known = new Known(gait as Curves, run as Run, steps as Library).climb(stairs as Stairs).act({ lib: acts as Library, Doing })
known.gesture = gesture
known.gestures.wave = readGesture('wave', wave)
known.gestures.talk = readGesture('talk', talk)
known.gestures.point = readGesture('point', point)
/** the same as the shared curves of a page once all of them have come */
export const here: Shared = { known, bring: async () => {} }
export const mobile = (known: Known) => (rig: Rig, person: Person) => new People(rig, person, known, drawOf(person.seed))
export const moves = mobile(known)
export const engine = (rig: Rig, person: Person) => new Mover(rig, person)

export function record<M extends Mover | People = People>(rig: Rig, person: Person, script: Script[], seconds: number, fps = 60, make: (rig: Rig, person: Person) => M = moves as unknown as (rig: Rig, person: Person) => M): Moment[] & { mover: M } {
  const mover = make(rig, person)
  const out: Moment[] = []
  let next = 0
  for (let i = 0; i < seconds * fps; i++) {
    while (next < script.length && script[next].at <= i / fps + 1e-9) mover.command(script[next++].command)
    const frame = mover.advance(1 / fps)
    const soles = mover.soles()
    const clearance = { l: Infinity, r: Infinity }
    for (const side of ['l', 'r'] as const) for (const p of [soles[side].heel, soles[side].ball, soles[side].toe]) clearance[side] = Math.min(clearance[side], p[1] - mover.ground(p[0], p[2]))
    out.push({ frame, leg: { l: legAngles(frame, 'l'), r: legAngles(frame, 'r') }, clearance, soles })
  }
  return Object.assign(out, { mover })
}

/** Furthest a point of a sole that rests on the floor moves from where it came to rest, metres. */
export function slide(moments: Moment[], ground: (x: number, z: number) => number = () => 0): number {
  const anchors: Partial<Record<string, Vec3>> = {}
  let worst = 0
  for (const { frame, soles } of moments) {
    for (const side of ['l', 'r'] as const) {
      for (const part of ['heel', 'ball', 'toe'] as const) {
        const key = side + part
        const p = soles[side][part]
        const down = frame.contact[side] && p[1] - ground(p[0], p[2]) < 0.003
        if (!down) delete anchors[key]
        else if (!anchors[key]) anchors[key] = p
        else worst = Math.max(worst, Math.hypot(p[0] - anchors[key]![0], p[2] - anchors[key]![2]))
      }
    }
  }
  return worst
}

/** Like `slide`, for feet that may turn on the ball: heel and ball while the sole is flat, the ball alone with the heel up. */
export function slip(moments: Moment[]): number {
  const anchors: Partial<Record<string, Vec3>> = {}
  let worst = 0
  for (const { frame, soles } of moments) for (const side of ['l', 'r'] as const) {
    const { heel, ball } = soles[side]
    const down = { ball: frame.contact[side] && ball[1] < 0.003, heel: frame.contact[side] && ball[1] < 0.003 && heel[1] < 0.003 }
    for (const part of ['heel', 'ball'] as const) {
      const p = soles[side][part], at = anchors[side + part]
      if (!down[part]) delete anchors[side + part]
      else if (!at) anchors[side + part] = p
      else worst = Math.max(worst, Math.hypot(p[0] - at[0], p[2] - at[2]))
    }
  }
  return worst
}

/**
 * The force of the floor the posed body needs, from the path of its own centre of mass: upwards share of
 * weight, and how far outside the soles on the floor its line meets the ground.
 */
export function groundForce(rig: Rig, moments: Moment[], fps = 60) {
  const shape = footShape(rig.measures)
  const out: { up: number; outside: number; contact: boolean }[] = []
  const n = moments.length
  // second difference over a tenth of a second, as a force plate filtered at that rate would read
  const w = Math.max(1, Math.round(fps / 20))
  for (let i = w; i < n - w; i++) {
    const a = moments[i - w].frame.com, b = moments[i].frame.com, c = moments[i + w].frame.com
    const dt = w / fps
    const acc = [0, 1, 2].map((k) => (a[k] - 2 * b[k] + c[k]) / (dt * dt))
    const f = moments[i].frame
    const up = (9.81 + acc[1]) / 9.81
    const points: [number, number][] = []
    let floor = Infinity
    for (const side of ['l', 'r'] as const) {
      if (!f.contact[side]) continue
      const s = goalSole(shape, f.feet[side])
      const yaw = f.feet[side].yaw, nx = Math.cos(yaw) * shape.halfWidth, nz = -Math.sin(yaw) * shape.halfWidth
      for (const p of [s.heel, s.ball, s.toe]) {
        points.push([p[0] + nx, p[2] + nz], [p[0] - nx, p[2] - nz])
        floor = Math.min(floor, p[1])
      }
    }
    let outside = 0
    if (points.length && up > 0.15) {
      const h = b[1] - floor
      const at: [number, number] = [b[0] - (h * acc[0]) / (9.81 + acc[1]), b[2] - (h * acc[2]) / (9.81 + acc[1])]
      const q = clampToHull(at, convexHull(points))
      outside = Math.hypot(q[0] - at[0], q[1] - at[1])
    }
    out.push({ up, outside, contact: points.length > 0 })
  }
  return out
}

/** How deep one limb goes into another or into the trunk in this frame, metres. Bones with the thickness of the flesh. */
export function intrusion(rig: Rig, frame: Frame): { depth: number; where: string } {
  const m = rig.measures
  const at = (name: string) => frame.world.position[bone(name)]
  const radius = (girth: number) => girth / (2 * Math.PI)
  type Capsule = [name: string, from: Vec3, to: Vec3, radius: number]
  const side = (s: 'l' | 'r') => ({
    thigh: ['thigh_' + s, at(`thigh_${s}`), at(`calf_${s}`), radius(m.girth.lowerThigh)] as Capsule,
    shin: ['shin_' + s, at(`calf_${s}`), at(`foot_${s}`), radius(m.girth.ankle)] as Capsule,
    foot: ['foot_' + s, at(`foot_${s}`), at(`ball_${s}`), m.breadth.heel / 2] as Capsule,
    forearm: ['forearm_' + s, at(`lowerarm_${s}`), at(`hand_${s}`), radius(m.girth.wrist)] as Capsule,
    hand: ['hand_' + s, at(`hand_${s}`), at(`middle_01_${s}`), m.breadth.hand * 0.2] as Capsule,
  })
  const l = side('l'), r = side('r')
  const trunk: Capsule = ['trunk', at('pelvis'), at('spine_03'), Math.min(m.depth.waist, m.breadth.waist) / 2]
  const pairs: [Capsule, Capsule][] = []
  for (const a of [l.shin, l.foot]) for (const b of [r.shin, r.foot]) pairs.push([a, b])
  for (const one of [l, r]) for (const limb of [one.forearm, one.hand]) pairs.push([limb, trunk], [limb, l.thigh], [limb, r.thigh])
  let depth = 0, where = ''
  for (const [a, b] of pairs) {
    let near = Infinity
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 8; j++) {
        const u = i / 8, v = j / 8
        near = Math.min(near, Math.hypot(...[0, 1, 2].map((k) => a[1][k] + (a[2][k] - a[1][k]) * u - b[1][k] - (b[2][k] - b[1][k]) * v)))
      }
    const inside = a[3] + b[3] - near
    if (inside > depth) (depth = inside), (where = `${a[0]} in ${b[0]}`)
  }
  return { depth, where }
}

/** One stride of the left leg from a steady stretch, resampled on its own phase. */
export function stride(moments: Moment[], points = 41, side: 'l' | 'r' = 'l') {
  const starts: number[] = []
  for (let i = 1; i < moments.length; i++) if (moments[i].frame.phase[side] < moments[i - 1].frame.phase[side] - 0.5) starts.push(i)
  if (starts.length < 2) throw new Error('no whole stride in the recording')
  const a = starts[starts.length - 2], b = starts[starts.length - 1]
  const rows = moments.slice(a - 1, b + 2)
  const at = (phase: number, key: 'thigh' | 'knee' | 'ankle') => {
    const phases = rows.map((m, i) => m.frame.phase[side] + (i === 0 ? -1 : i >= rows.length - 2 ? 1 : 0))
    let i = 0
    while (i < rows.length - 2 && phases[i + 1] < phase) i++
    const u = (phase - phases[i]) / (phases[i + 1] - phases[i] || 1)
    return rows[i].leg[side][key] * (1 - u) + rows[i + 1].leg[side][key] * u
  }
  const series = (key: 'thigh' | 'knee' | 'ankle') => Array.from({ length: points }, (_, i) => at(i / (points - 1), key))
  return { thigh: series('thigh'), knee: series('knee'), ankle: series('ankle'), seconds: (b - a) / 60 }
}

/** Share of the stride each joint spends within two standard deviations of the measured mean, and how far it goes. */
export function against(curves: { thigh: number[]; knee: number[]; ankle: number[] }, cycle: Cycle) {
  const out = {} as Record<'thigh' | 'knee' | 'ankle', { inside: number; worst: number; rms: number }>
  for (const key of ['thigh', 'knee', 'ankle'] as const) {
    const values = curves[key]
    let inside = 0, worst = 0, rms = 0
    values.forEach((v, i) => {
      const p = i / (values.length - 1)
      const mean = sampleCurve(cycle[key], p === 1 ? 0 : p)
      const z = Math.abs(v - mean) / Math.max(2, sampleCurve(cycle[`${key}Sd`], p === 1 ? 0 : p))
      if (z <= 2) inside++
      worst = Math.max(worst, z)
      rms += (v - mean) ** 2
    })
    out[key] = { inside: inside / values.length, worst, rms: Math.sqrt(rms / values.length) }
  }
  return out
}

/** The finished poses of a recording, as `rules.ts` reads them. */
export const posed = (moments: Moment[]): Posed[] =>
  moments.map(({ frame: { world, angles, contact, feet } }) => ({ ...world, angles, plan: { l: contact.l ? feet.l.ankle : undefined, r: contact.r ? feet.r.ankle : undefined } }))
