/**
 * Road C: a short real piece takes over from the learned gait and is made to fit: this body, this speed, this foot,
 * this place on the floor. Planted feet are ours (`planted`), so they neither slide nor sink.
 */
import type { Angles } from '../../src/body/joints.ts'
import { localRotations } from '../../src/body/joints.ts'
import { rotate } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { footShape, goalSole, planted, type FootShape } from '../../src/motion/feet.ts'
import type { Command, Frame, Step } from '../../src/motion/mover.ts'
import { centreOfMass, solve, type ArmGoal, type FootGoal, type Rig } from '../../src/motion/solver.ts'
import type { Person } from '../../src/person/person.ts'
import { clamp, mix } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { Clearance, Learned, lower, stretch, type Curves } from './learned.ts'

export interface Library { names: string[]; pieces: Record<string, { step: number; rows: number[][] }> }
type Side = 'l' | 'r'
const SIDES = ['l', 'r'] as const, deg = Math.PI / 180, G = 9.81
const smooth = (t: number) => ((t = clamp(t, 0, 1)), t * t * (3 - 2 * t))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const MIRRORED = ['x', 'list', 'turn', 'side', 'twist', 'roll', 'face']

interface Stand { from: number; to: number; x: number; z: number; yaw: number }

class Piece {
  readonly seconds: number
  private readonly rows: Record<string, number[]> = {}
  private readonly dt: number
  readonly stands: Record<Side, Stand[]>
  /** `side` is the foot that lands as the piece begins */
  constructor(lib: Library, name: string, leg: number, side: Side) {
    const p = lib.pieces[name], mirror = side === 'l'
    this.dt = p.step * Math.sqrt(leg / G)
    this.seconds = (p.rows[0].length - 1) * this.dt
    lib.names.forEach((n, i) => {
      const last = n.at(-1), own = last === 'L' || last === 'R'
      const base = own ? n.slice(0, -1) : n
      const flip = mirror && (MIRRORED.includes(base) || base === 'footX' || base === 'yaw')
      this.rows[mirror && own ? base + (last === 'L' ? 'R' : 'L') : n] = p.rows[i].map((v) => (flip ? -v : v))
    })
    this.stands = { l: this.standsOf('L'), r: this.standsOf('R') }
  }
  /** where each foot stood, from the part of its contact when it was flat */
  private standsOf(s: string): Stand[] {
    const down = this.rows['down' + s], out: Stand[] = []
    for (let i = 0; i < down.length; i++) {
      if (down[i] < 0.5) continue
      let j = i
      while (j + 1 < down.length && down[j + 1] >= 0.5) j++
      const flat: number[] = []
      for (let k = i; k <= j; k++) if (Math.abs(this.rows['pitch' + s][k]) < 9 * deg) flat.push(k)
      const use = flat.length ? flat : [Math.round((i + j) / 2)]
      const mean = (n: string) => use.reduce((sum, k) => sum + this.rows[n + s][k], 0) / use.length
      out.push({ from: i * this.dt < 0.08 ? -1 : i * this.dt, to: j === down.length - 1 ? Infinity : j * this.dt, x: mean('footX'), z: mean('footZ'), yaw: mean('yaw') })
      i = j
    }
    return out
  }
  at(name: string, t: number): number {
    const v = this.rows[name], x = clamp(t / this.dt, 0, v.length - 1), i = Math.min(v.length - 2, Math.floor(x)), u = x - i
    const a = v[Math.max(0, i - 1)], b = v[i], c = v[i + 1], d = v[Math.min(v.length - 1, i + 2)]
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
  }
}

/** Learned gaits, with real pieces for what happens once. */
export class People {
  readonly gait: Learned
  private readonly lib: Library
  private readonly rig: Rig
  private readonly shape: FootShape
  private waiting = false
  private piece?: Piece
  private t = 0
  private origin: { x: number; z: number; heading: number; stretch: number } = { x: 0, z: 0, heading: 0, stretch: 1 }
  /** what the body did at the join less what the piece begins with; it dies away */
  private offset: Record<string, number> = {}
  private rate: Record<string, number> = {}
  private feet!: Record<Side, { goal: FootGoal; off?: { goal: FootGoal; t: number } }>
  private angles?: Angles
  private frame!: Frame
  private before!: Frame
  private sag = 0
  private clear: Clearance
  private readonly still: Angles
  /** middle of the hips over the flat ankles when this person just stands: up, and ahead of them, shares of the leg */
  private readonly stood: { height: number; ahead: number }

  constructor(rig: Rig, person: Person, curves: Curves, lib: Library, draw?: number[]) {
    this.rig = rig
    this.lib = lib
    this.clear = new Clearance(rig)
    this.shape = footShape(rig.measures)
    this.gait = new Learned(rig, person, curves, draw)
    this.frame = this.before = this.gait.current
    this.still = this.frame.angles
    const v = this.values(this.frame), f = this.frame.feet
    this.stood = { height: v.height, ahead: v.z - (f.l.ankle[2] + f.r.ankle[2]) / 2 / this.gait.leg }
  }
  ground(x: number, z: number) {
    return this.gait.mover.ground(x, z)
  }
  command(c: Command) {
    // a run is stopped the way people stop one; everything else is the gait's
    if (c.action === 'stop' && this.gait.current.state === 'run') this.waiting = true
    else {
      this.waiting = false
      this.gait.command(c)
    }
  }
  advance(dt: number): Frame {
    if (!this.piece) {
      const strike = { l: this.gait.current.contact.l, r: this.gait.current.contact.r }
      this.before = this.frame
      this.frame = this.gait.advance(dt)
      if (this.waiting) for (const side of SIDES) if (this.frame.contact[side] && !strike[side]) return this.begin(side, dt)
      return this.frame
    }
    this.t += dt
    return (this.frame = this.pose(dt))
  }

  private values(f: Frame): Record<string, number> {
    const a = f.angles, o = this.origin, p = f.world.position[bone('pelvis')], L = this.gait.leg
    const local = localRotations(this.rig.measures, { pelvis: a.pelvis })[bone('pelvis')]
    const mid = rotate(local, this.gait.hips), at: Vec3 = [p[0] + mid[0] - o.x, p[1] + mid[1] - this.shape.ankle, p[2] + mid[2] - o.z]
    const c = Math.cos(o.heading), s = Math.sin(o.heading)
    const out: Record<string, number> = {
      x: (at[0] * c - at[2] * s) / L, z: (at[0] * s + at[2] * c) / L, height: at[1] / L,
      tilt: a.pelvis!.tilt!, list: a.pelvis!.list!, turn: wrap(a.pelvis!.turn! - o.heading), flex: a.spine!.flex!, side: a.spine!.side!, twist: a.spine!.twist!,
      look: a.pelvis!.tilt! + a.spine!.flex! + a.neck!.flex! + a.head!.flex!, roll: -a.pelvis!.list! + a.spine!.side! + a.neck!.side! + a.head!.side!,
      face: wrap(a.pelvis!.turn! + a.spine!.twist! + a.neck!.twist! + a.head!.twist! - o.heading),
    }
    for (const [side, S] of [['l', 'L'], ['r', 'R']] as const) {
      const arm = a[side]!.arm!
      Object.assign(out, { ['armFlex' + S]: arm.flex!, ['armAbd' + S]: arm.abd!, ['armRot' + S]: arm.rot!, ['elbow' + S]: arm.elbow! })
    }
    return out
  }

  private begin(side: Side, dt: number): Frame {
    const L = this.gait.leg, piece = (this.piece = new Piece(this.lib, 'stop', L, side)), f = this.frame
    const step: Step = f.step[side]
    // the piece goes on from the foot that has just landed, at the speed the person has
    const speed = (piece.at('z', 0.36) - piece.at('z', 0)) * L / 0.36
    this.origin = { x: 0, z: 0, heading: f.heading, stretch: clamp(f.speed / speed, 0.6, 1.4) }
    const first = piece.stands[side][0], c = Math.cos(f.heading), s = Math.sin(f.heading), z = first.z * L * this.origin.stretch, x = first.x * L
    this.origin.x = step.x - x * c - z * s
    this.origin.z = step.z + x * s - z * c
    first.yaw = wrap(step.yaw - f.heading)
    const now = this.values(f), was = this.values(this.before)
    for (const n of Object.keys(now)) {
      const own = (t: number) => piece.at(n, t) * (n === 'z' ? this.origin.stretch : 1)
      this.offset[n] = now[n] - own(0)
      this.rate[n] = clamp((now[n] - was[n]) / dt - (own(0.03) - own(0)) / 0.03, -8, 8)
    }
    const other: Side = side === 'l' ? 'r' : 'l'
    this.feet = { [side]: { goal: f.feet[side] }, [other]: { goal: f.feet[other], off: { goal: f.feet[other], t: -0.1 } } } as typeof this.feet
    this.clear = this.gait.clear
    this.angles = f.angles
    this.t = 0
    return f
  }

  /** The recorded value with what is left of the join: it starts with the value and the speed the body had. */
  private value(n: string): number {
    const T = 0.45, u = clamp(this.t / T, 0, 1), left = (1 - u) ** 3 * (1 + 3 * u), carry = this.t * (1 - u) ** 3
    return this.piece!.at(n, this.t) * (n === 'z' ? this.origin.stretch : 1) + this.offset[n] * left + this.rate[n] * carry
  }

  private pose(dt: number): Frame {
    const piece = this.piece!, o = this.origin, L = this.gait.leg, c = Math.cos(o.heading), s = Math.sin(o.heading)
    const place = (x: number, z: number): [number, number] => [o.x + (x * c + z * s) * L, o.z + (-x * s + z * c) * L]
    const v = (n: string) => this.value(n)
    // people come to rest in their own way of standing: the end goes over into the engine's
    const rest = smooth((this.t - piece.seconds + 0.7) / 1.1)
    const pelvis = { tilt: mix(v('tilt'), 0, rest * 0.7), list: v('list') * (1 - rest * 0.5), turn: o.heading + v('turn') * (1 - rest * 0.5) }
    const spine = { flex: v('flex') * (1 - rest * 0.5), side: v('side') * (1 - rest * 0.5), twist: v('twist') * (1 - rest * 0.5) }
    const gaze = { yaw: o.heading + v('face') * (1 - rest), pitch: -4 * deg - (v('look') - this.piece!.at('look', piece.seconds)) * 0.6 * (1 - rest), tilt: v('roll') * (1 - rest) }
    const local = localRotations(this.rig.measures, { pelvis })[bone('pelvis')], mid = rotate(local, this.gait.hips)
    const ends = SIDES.map((side) => piece.stands[side].at(-1)!)
    const [x, z] = place(v('x'), mix(v('z'), ((ends[0].z + ends[1].z) / 2) * o.stretch + this.stood.ahead, rest))
    const position: Vec3 = [x - mid[0], this.shape.ankle + mix(Math.min(v('height'), 0.992), this.stood.height, rest) * L - mid[1], z - mid[2]]
    const hipOf = (side: Side): Vec3 => {
      const h = rotate(local, [0, 1, 2].map((k) => this.rig.rest[bone(`thigh_${side}`)][k] - this.rig.rest[bone('pelvis')][k]) as Vec3)
      return [position[0] + h[0], position[1] + h[1], position[2] + h[2]]
    }
    const goals = {} as Record<Side, FootGoal>, contact = {} as Record<Side, boolean>
    let drop = 0
    for (const side of SIDES) {
      const S = side === 'l' ? 'L' : 'R', st = this.feet[side], list = piece.stands[side]
      const on = list.find((q) => this.t >= q.from && this.t <= q.to), next = list.find((q) => q.from > this.t)
      contact[side] = !!on
      const spot = (q: Stand) => place(q.x, q.z * o.stretch)
      const h = hipOf(side)
      if (on) {
        st.off = undefined
        const [px, pz] = spot(on)
        let pitch = piece.at('pitch' + S, this.t)
        if (on.from < 0) pitch += (this.feet[side].goal.pitch - pitch) * (1 - smooth(this.t / 0.12)) * (this.t < 0.12 ? 1 : 0)
        const put = (a: number) => planted(this.shape, px, 0, pz, o.heading + on.yaw, a)
        const reach = (a: number) => Math.hypot(...put(a).ankle.map((k, i) => k - h[i]))
        const wanted = stretch(reach(pitch), L)
        if (wanted < reach(pitch) - 1e-5) {
          const heel = on.to < Infinity ? smooth(((this.t - on.from) / (on.to - on.from) - 0.35) / 0.2) : 0
          let lo = Math.max(-75 * deg, pitch - 0.6), hi = pitch
          for (let i = 0; i < 16; i++) {
            const half = (lo + hi) / 2
            if (reach(half) > wanted) hi = half
            else lo = half
          }
          pitch = mix(pitch, lo, heel)
          drop = Math.max(drop, lower(put(pitch).ankle, h, wanted))
        }
        goals[side] = put(pitch)
      } else {
        st.off ??= { goal: st.goal, t: this.t - dt }
        const off = st.off, t0 = off.t, t1 = next ? next.from : piece.seconds
        const u = clamp((this.t - t0) / Math.max(0.05, t1 - t0), 0, 1)
        const rec = (t: number): Vec3 => {
          const [a, b] = place(piece.at('footX' + S, t), piece.at('footZ' + S, t) * o.stretch)
          return [a, this.shape.ankle + piece.at('footY' + S, t) * L, b]
        }
        const land = next ? planted(this.shape, spot(next)[0], 0, spot(next)[1], o.heading + next.yaw, piece.at('pitch' + S, t1)) : st.goal
        // the recorded path, bent so that it leaves from and lands on our own footprints
        const a = rec(Math.max(0, t0)), b = rec(t1), w = smooth(u), here = rec(this.t)
        const ankle = here.map((k, i) => k + (off.goal.ankle[i] - a[i]) * (1 - w) + (land.ankle[i] - b[i]) * w) as Vec3
        const pitch = piece.at('pitch' + S, this.t) + (off.goal.pitch - piece.at('pitch' + S, Math.max(0, t0))) * (1 - smooth(u * 1.6))
        const goal: FootGoal = { ankle, pitch, yaw: off.goal.yaw + wrap(land.yaw - off.goal.yaw) * w, toes: (off.goal.toes ?? 0) * (1 - smooth(u * 2.2)) + (land.toes ?? 0) * smooth(u * 3 - 2) }
        const q = goalSole(this.shape, goal), clear = 0.012 * smooth(u * 5) * smooth((1 - u) * 5)
        const need = Math.max(...[q.heel, q.ball, q.toe].map((k) => clear - k[1]))
        if (need > -0.015) goal.ankle[1] += need > 0.015 ? need : (need + 0.015) ** 2 / 0.06
        const far = Math.hypot(...goal.ankle.map((k, i) => k - h[i]))
        drop = Math.max(drop, lower(goal.ankle, h, stretch(far, L)) * smooth((u - 0.5) / 0.3))
        goals[side] = goal
      }
    }
    this.sag = Math.max(drop, this.sag * Math.exp(-8 * dt))
    position[1] -= this.sag
    const hands = {} as Record<Side, ArmGoal>
    const ran = this.gait.current.angles, calm = smooth((this.t - piece.seconds * 0.45) / 0.9)
    for (const side of SIDES) {
      const S = side === 'l' ? 'L' : 'R'
      const a = ran[side]!.arm!, b = this.still[side]!.arm!, over = (k: 'pronation' | 'wrist' | 'deviation' | 'fist' | 'shrug') => mix(a[k] ?? 0, b[k] ?? 0, calm)
      hands[side] = { ...a, pronation: over('pronation'), wrist: over('wrist'), deviation: over('deviation'), fist: over('fist'), shrug: over('shrug'), flex: v('armFlex' + S), abd: mix(v('armAbd' + S), Math.max(6 * deg, v('armAbd' + S)), rest), rot: mix(v('armRot' + S), 4 * deg, rest), elbow: mix(v('elbow' + S), 16 * deg, rest * 0.6) }
    }
    const run = () => solve(this.rig, { pelvis: { position, ...pelvis }, spine, feet: goals, hands: { l: this.clear.free(hands.l, 'l'), r: this.clear.free(hands.r, 'r') }, gaze }, this.angles)
    let solved = run()
    for (let pass = 0; pass < 4; pass++) {
      const miss = Math.max(...SIDES.map((side) => (contact[side] ? Math.hypot(...solved.world.position[bone(`foot_${side}`)].map((k, i) => k - goals[side].ankle[i])) : 0)))
      if (miss < 0.001) break
      position[1] -= miss * 1.2
      this.sag += miss * 1.2
      solved = run()
    }
    for (let pass = 0; pass < 3 && this.clear.lift(solved); pass++) solved = run()
    this.clear.rest(dt)
    this.angles = solved.angles
    for (const side of SIDES) this.feet[side].goal = goals[side]
    const com = centreOfMass(this.rig, solved.world), old = this.frame.com
    return { ...this.frame, ...solved, feet: goals, contact, com, time: this.frame.time + dt, speed: Math.hypot(com[0] - old[0], com[2] - old[2]) / dt, state: this.t < piece.seconds ? 'run' : 'stand' }
  }
}
