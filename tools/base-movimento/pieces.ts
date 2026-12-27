/**
 * Road C: what happens once - a first step, a stop from a walk, a stop from a run - is a short real piece, made to fit
 * this body, this speed, this foot and this place on the floor. Between the pieces the learned gait goes on (learned.ts),
 * and at the end somebody stands at ease as `atEase` says.
 *
 * Gait, piece and rest are three sources that say the same things: where hips, trunk, head and arms are and where the
 * feet stand. One place turns that into a pose (`pose`). When the source changes, what the body did less what the new
 * source says dies away, place and speed; a planted foot stays where it is until it is lifted.
 */
import type { Angles, Arm } from '../../src/body/joints.ts'
import { localRotations } from '../../src/body/joints.ts'
import { forward, type World } from '../../src/body/pose.ts'
import { mul, rotate, ry } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { atEase } from '../../src/life/ease.ts'
import { footShape, goalSole, planted, sole, type FootShape } from '../../src/motion/feet.ts'
import type { Command, Frame } from '../../src/motion/mover.ts'
import { centreOfMass, solve, type ArmGoal, type FootGoal, type Rig } from '../../src/motion/solver.ts'
import type { Person } from '../../src/person/person.ts'
import { clamp, mix } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { Clearance, drawOf, heelLift, Learned, lower, stretch, type Curves } from './learned.ts'

export interface Recorded { kind: 'stop' | 'halt' | 'start'; foot: Side; froude: number; seconds: number; step: number; rows: number[][] }
export interface Library { names: string[]; pieces: Recorded[] }
type Side = 'l' | 'r'
const SIDES = ['l', 'r'] as const, deg = Math.PI / 180, G = 9.81
const other = (s: Side): Side => (s === 'l' ? 'r' : 'l')
const smooth = (t: number) => ((t = clamp(t, 0, 1)), t * t * (3 - 2 * t))
/** starts and ends without a push */
const gentle = (t: number) => ((t = clamp(t, 0, 1)), t * t * t * (10 + t * (6 * t - 15)))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const MIRRORED = ['x', 'list', 'turn', 'side', 'twist', 'roll', 'face']
const ARM = ['flex', 'abd', 'rot', 'elbow', 'pronation', 'wrist', 'deviation', 'fist', 'shrug'] as const
/** How much faster or slower than recorded a piece may be played, half of it in the steps and half in their time: as far as
 *  no piece slid more than 6 mm or snapped above 60 g on a man of 1.78 m (README). */
export const BEND: Record<Recorded['kind'], [number, number]> = { stop: [0.6, 1.35], halt: [0.85, 1.2], start: [0.6, 1.2] }

/** hips, trunk, head and arms in the world, by name; angles in radians */
type Body = Record<string, number>
interface Stand { x: number; z: number; yaw: number }
/** a foot of a source: its footprint while it is down, else how long until it lands */
interface Foot { stand?: Stand; goal: FootGoal; left: number }
interface Look { body: Body; feet: Record<Side, Foot>; state: Frame['state']; /** how far the body has come to rest */ still: number }
interface Place { x: number; y: number; z: number; heading: number }
interface Source { at: Place; look(): Look; advance(dt: number): void }

const put = (o: Place, x: number, z: number): [number, number] => {
  const c = Math.cos(o.heading), s = Math.sin(o.heading)
  return [o.x + x * c + z * s, o.z - x * s + z * c]
}

/** One recording, for a leg of this length, mirrored if the other foot is needed and played at `bend` times its speed. */
class Piece {
  seconds: number
  readonly stands: Record<Side, (Stand & { from: number; to: number })[]>
  private readonly rows: Record<string, number[]> = {}
  private readonly dt: number
  private readonly leg: number
  readonly kind: Recorded['kind']
  constructor(names: string[], r: Recorded, leg: number, mirror: boolean, bend: number) {
    const long = Math.sqrt(bend)
    this.kind = r.kind
    this.leg = leg
    this.dt = (r.step * Math.sqrt(leg / G)) / long
    this.seconds = (r.seconds * Math.sqrt(leg / G)) / long
    names.forEach((n, i) => {
      const last = n.at(-1), own = last === 'L' || last === 'R', base = own ? n.slice(0, -1) : n
      const flip = mirror && (MIRRORED.includes(base) || base === 'footX' || base === 'yaw') ? -1 : 1
      const size = base === 'z' || base === 'footZ' ? long : 1
      this.rows[mirror && own ? base + (last === 'L' ? 'R' : 'L') : n] = r.rows[i].map((v) => (v * flip * size) / 1000)
    })
    // somebody who looked at something in the hall looks ahead now, and turns the head as they did
    const face = this.rows.face, usual = [...face].sort((a, b) => a - b)[face.length >> 1]
    this.rows.face = face.map((v) => 14 * deg * Math.tanh((v - usual) / (14 * deg)))
    const calm = r.kind === 'start' ? this.rows.look[0] : this.rows.look.at(-1)!
    this.rows.look = this.rows.look.map((v) => 4 * deg + (v - calm) * 0.6)
    this.stands = { l: this.standsOf('L'), r: this.standsOf('R') }
  }
  /** where each foot stood, from the part of its contact when it was flat */
  private standsOf(s: string) {
    const down = this.rows['down' + s], out: (Stand & { from: number; to: number })[] = []
    for (let i = 0; i < down.length; i++) {
      if (down[i] < 0.5) continue
      let j = i
      while (j + 1 < down.length && down[j + 1] >= 0.5) j++
      const flat: number[] = []
      for (let k = i; k <= j; k++) if (Math.abs(this.rows['pitch' + s][k]) < 9 * deg) flat.push(k)
      const use = flat.length ? flat : [Math.round((i + j) / 2)]
      const mean = (n: string) => use.reduce((sum, k) => sum + this.rows[n + s][k], 0) / use.length
      out.push({ from: i * this.dt < 0.08 ? -1 : i * this.dt, to: j === down.length - 1 ? Infinity : j * this.dt, x: mean('footX') * this.leg, z: mean('footZ') * this.leg, yaw: mean('yaw') })
      i = j
    }
    return out
  }
  /** Hips that would be too high for a foot to reach its print come down beforehand, not when the foot is already there. */
  bow(shape: FootShape, half: number) {
    const { height, x, z, turn } = this.rows, L = this.leg
    const hipAt = (i: number, s: Side): Vec3 => {
      const c = s === 'l' ? half : -half
      return [x[i] * L + c * Math.cos(turn[i]), shape.ankle + height[i] * L, z[i] * L - c * Math.sin(turn[i])]
    }
    // somebody who sets one foot almost before the other would run one shin through the other on wider legs
    const steps = SIDES.flatMap((s) => this.stands[s].map((q) => ({ s, q }))).filter((o) => o.q.from >= 0 && o.q.to < Infinity).sort((a, b) => a.q.from - b.q.from)
    for (const { s, q } of steps) {
      const by = this.stands[other(s)].findLast((o) => o.from < q.from)
      if (by) q.x = s === 'l' ? Math.max(q.x, by.x + 0.09) : Math.min(q.x, by.x - 0.09)
    }
    for (const s of SIDES)
      for (const q of this.stands[s]) {
        if (q.to === Infinity) continue
        // a foot is off the floor a little before it is fast enough to be seen leaving, and no later than its leg lasts
        q.to -= 0.04
        const landed = Math.max(...this.stands[other(s)].filter((o) => o.from < q.to).map((o) => o.from))
        for (let t = Math.max(q.from + 0.1, landed + 0.05); t < q.to; t += this.dt / 2) {
          const i = Math.round(t / this.dt), hip = hipAt(i, s), pitch = Math.max(this.rows['pitch' + s.toUpperCase()][i] - 14 * deg, -58 * deg), a = planted(shape, q.x, 0, q.z, q.yaw, pitch).ankle
          if (hip[2] > a[2] + 0.2 * L && Math.hypot(hip[0] - a[0], hip[1] - a[1], hip[2] - a[2]) > 0.998 * L) q.to = t
        }
      }
    // a step too long for this leg is set down a little shorter: the body bows for it by 3 % of the leg at most
    for (const { s, q } of steps) {
      const i = Math.min(height.length - 1, Math.round(q.from / this.dt)), hip = hipAt(i, s), pitch = this.rows['pitch' + s.toUpperCase()][i]
      while (hip[2] < q.z - 0.1 * L && lower(planted(shape, q.x, 0, q.z, q.yaw, pitch).ankle, hip, 0.993 * L) > 0.03 * L) q.z -= 0.005
    }
    const need = height.map((_, i) => {
      let most = 0
      for (const s of SIDES) {
        const t = i * this.dt, on = this.stands[s].find((q) => q.from >= 0 && t >= q.from - this.dt && t <= q.to)
        if (!on) continue
        const hip = hipAt(i, s)
        // behind the body the heel rises instead
        if (hip[2] - on.z > 0.1 * L) continue
        most = Math.max(most, lower(planted(shape, on.x, 0, on.z, on.yaw, this.rows['pitch' + s.toUpperCase()][i]).ankle, hip, 0.993 * L))
      }
      return most / L
    })
    const span = 0.3 / this.dt
    this.rows.height = height.map((h, i) => h - need.reduce((most, n, k) => Math.max(most, n * gentle(1.1 - Math.abs(i - k) / span)), 0))
  }
  at(name: string, t: number): number {
    const v = this.rows[name], x = clamp(t / this.dt, 0, v.length - 1), i = Math.min(v.length - 2, Math.floor(x)), u = x - i
    const a = v[Math.max(0, i - 1)], b = v[i], c = v[i + 1], d = v[Math.min(v.length - 1, i + 2)]
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
  }
}

/** The gait, carried to where it goes on. */
class Walking implements Source {
  readonly gait: Learned
  at: Place
  private readonly read: (angles: Angles, world: World) => Body
  constructor(gait: Learned, read: Walking['read'], at: Place = { x: 0, y: 0, z: 0, heading: 0 }) {
    this.gait = gait
    this.read = read
    this.at = at
  }
  advance(dt: number) {
    this.gait.advance(dt)
  }
  get home() {
    return !this.at.x && !this.at.y && !this.at.z && !this.at.heading
  }
  /** the frame of the gait where it is in the world */
  frame(): Frame {
    const f = this.gait.current, o = this.at
    if (this.home) return f
    const q = ry(o.heading), move = (p: Vec3): Vec3 => { const [x, z] = put(o, p[0], p[2]); return [x, p[1] + o.y, z] }
    const goal = (g: FootGoal): FootGoal => ({ ...g, ankle: move(g.ankle), yaw: g.yaw + o.heading })
    const step = (s: Frame['step']['l']) => { const [x, z] = put(o, s.x, s.z), [cx, cz] = put(o, s.cx, s.cz); return { ...s, x, z, cx, cz, y: s.y + o.y, yaw: s.yaw + o.heading, heading: s.heading + o.heading } }
    const angles: Angles = { ...f.angles, pelvis: { ...f.angles.pelvis, turn: f.angles.pelvis!.turn! + o.heading } }
    const world = { position: f.world.position.map(move), rotation: f.world.rotation.map((r) => mul(q, r)) }
    const rotations = [...f.pose.rotations], root = bone('pelvis')
    rotations[root] = mul(q, rotations[root])
    const now = f.world.position[root], to = world.position[root], t = f.pose.translation
    return { ...f, angles, world, pose: { rotations, translation: [t[0] + to[0] - now[0], t[1] + o.y, t[2] + to[2] - now[2]] }, feet: { l: goal(f.feet.l), r: goal(f.feet.r) }, step: { l: step(f.step.l), r: step(f.step.r) }, com: move(f.com), cop: put(o, ...f.cop), heading: f.heading + o.heading }
  }
  look(): Look {
    const f = this.frame(), feet = {} as Look['feet']
    for (const s of SIDES) feet[s] = { stand: f.contact[s] ? f.step[s] : undefined, goal: f.feet[s], left: f.contact[s] ? 0 : Math.max(0, f.step[s].strike - this.gait.time) }
    return { body: this.read(f.angles, f.world), feet, state: f.state, still: 0 }
  }
}

/** A recorded piece on the floor of the world; a stop goes over into the person's own rest. */
class Playing implements Source {
  t = 0
  readonly at: Place
  readonly piece: Piece
  private readonly shape: FootShape
  private readonly leg: number
  private readonly hands: Body
  private readonly rest?: { body: Body; from: number; long: number }
  constructor(piece: Piece, at: Place, leg: number, shape: FootShape, hands: Body, rest?: Body) {
    this.piece = piece
    this.at = at
    this.leg = leg
    this.shape = shape
    this.hands = hands
    if (rest) {
      const last = Math.max(...SIDES.map((s) => piece.stands[s].at(-1)!.from))
      const from = Math.max(last + 0.1, piece.seconds - 1.2)
      this.rest = { body: rest, from, long: 1.5 }
    }
  }
  /** the last foot has landed and the body is quiet */
  get over() {
    return this.rest ? this.t > this.rest.from + this.rest.long : this.t >= this.piece.seconds - 1e-6
  }
  /** near enough to rest to set off again */
  get quiet() {
    return !!this.rest && this.t > this.rest.from + this.rest.long * 0.45
  }
  advance(dt: number) {
    this.t += dt
  }
  look(): Look {
    const p = this.piece, t = this.t, o = this.at, L = this.leg, v = (n: string) => p.at(n, t)
    const [x, z] = put(o, v('x') * L, v('z') * L)
    const body: Body = { ...this.hands, x, z, y: o.y + this.shape.ankle + v('height') * L, turn: o.heading + v('turn'), face: o.heading + v('face') }
    for (const n of ['tilt', 'list', 'flex', 'side', 'twist', 'look', 'roll']) body[n] = v(n)
    for (const s of SIDES) for (const [n, name] of [['flex', 'armFlex'], ['abd', 'armAbd'], ['rot', 'armRot'], ['elbow', 'elbow']]) body[`${s}.${n}`] = v(name + s.toUpperCase())
    let state: Frame['state'] = p.kind === 'halt' ? 'run' : 'walk'
    const still = this.rest ? gentle((t - this.rest.from) / this.rest.long) : 0
    if (this.rest) {
      const w = still, to = this.rest.body
      for (const n of Object.keys(body)) body[n] += (n === 'turn' || n === 'face' ? wrap(to[n] - body[n]) : to[n] - body[n]) * w
      if (t > this.rest.from) state = 'stand'
    }
    const feet = {} as Look['feet']
    for (const s of SIDES) {
      const S = s.toUpperCase(), list = p.stands[s], on = list.find((q) => t >= q.from && t <= q.to)
      const stand = (q: Stand): Stand => { const [a, b] = put(o, q.x, q.z); return { x: a, z: b, yaw: o.heading + q.yaw } }
      const print = (q: Stand, when: number) => { const f = stand(q); return planted(this.shape, f.x, o.y, f.z, f.yaw, p.at('pitch' + S, when) * (1 - still)) }
      if (on) {
        feet[s] = { stand: stand(on), goal: print(on, t), left: 0 }
        continue
      }
      const next = list.find((q) => q.from > t), last = list.findLast((q) => q.to < t), t0 = last ? last.to : 0, t1 = next ? next.from : p.seconds
      const u = clamp((t - t0) / Math.max(0.05, t1 - t0), 0, 1), w = smooth(u)
      const path = (when: number): Vec3 => { const [a, b] = put(o, p.at('footX' + S, when) * L, p.at('footZ' + S, when) * L); return [a, o.y + this.shape.ankle + p.at('footY' + S, when) * L, b] }
      // the recorded path, bent so that it leaves from and lands on our own footprints
      const here = path(t), a = path(t0), b = path(t1), off = last ? print(last, t0) : undefined, land = next ? print(next, t1) : undefined
      const ankle = here.map((k, i) => k + (off ? (off.ankle[i] - a[i]) * (1 - w) : 0) + (land ? (land.ankle[i] - b[i]) * w : 0)) as Vec3
      const yaw = o.heading + (off && land ? mix(last!.yaw, next!.yaw, w) : (last ?? next)!.yaw)
      feet[s] = { goal: { ankle, pitch: p.at('pitch' + S, t), yaw, toes: (off?.toes ?? 0) * (1 - smooth(u * 2.2)) + (land?.toes ?? 0) * smooth(u * 3 - 2) }, left: Math.max(0, t1 - t) }
    }
    return { body, feet, state, still }
  }
}

interface Held { goal: FootGoal; down: boolean; /** ours less the source's: where it stands, or its path */ fix: { p: Vec3; yaw: number; pitch: number; toes: number }; rate: Vec3; t: number; source: FootGoal }

/** Learned gaits, with real pieces for what happens once. */
export class People {
  readonly rig: Rig
  private readonly person: Person
  private readonly curves: Curves
  private readonly lib: Library
  private readonly draw: number[]
  private readonly shape: FootShape
  private readonly leg: number
  private readonly hips: Vec3
  private walking: Walking
  private source: Source
  /** a gait that is brought to its full stride while the first steps are played */
  private spare?: { gait: Learned; ready: boolean; foot: Side }
  private waiting = false
  private readonly later: Command[] = []
  private count = 0
  /** time since the source changed, what is left of the change, and whether the pose has to be solved here */
  private t = 0
  private left: Body = {}
  private rate: Body = {}
  private own = false
  private body: Body
  private bodyWas: Body
  private feet!: Record<Side, Held>
  private frame: Frame
  private before: Frame
  private sag = 0
  private readonly clear: Clearance
  /** this person at ease, standing at the origin */
  private readonly ease: { body: Body; feet: Record<Side, Stand>; free: Side }
  /** for trying one piece on purpose: its number among those of its kind and its bend */
  only?: { kind?: Recorded['kind']; piece?: number; bend?: number }

  constructor(rig: Rig, person: Person, curves: Curves, lib: Library, draw: number[] = drawOf(1)) {
    Object.assign(this, { rig, person, curves, lib, draw })
    this.rig = rig
    this.person = person
    this.curves = curves
    this.lib = lib
    this.draw = draw
    this.clear = new Clearance(rig)
    this.shape = footShape(rig.measures)
    const gait = new Learned(rig, person, curves, draw)
    this.leg = gait.leg
    this.hips = gait.hips
    this.source = this.walking = new Walking(gait, (a, w) => this.read(a, w))
    this.frame = this.before = gait.current
    this.count = Math.abs(Math.round((draw[1] ?? 0) * 40))
    this.body = this.bodyWas = this.read(this.frame.angles, this.frame.world)
    this.ease = this.restOf()
  }
  get gait() {
    return this.walking.gait
  }
  get current() {
    return this.frame
  }
  ground(x: number, z: number) {
    const o = this.walking.at, c = Math.cos(o.heading), s = Math.sin(o.heading), a = x - o.x, b = z - o.z
    return this.gait.mover.ground(a * c - b * s, a * s + b * c) + o.y
  }

  command(c: Command) {
    if (this.spare) {
      this.later.push(c)
      return
    }
    const still = this.standing
    if (c.action === 'stop') {
      this.waiting = this.source === this.walking && !still
      if (this.waiting && ['up', 'down', 'crouch'].includes(this.frame.state)) (this.waiting = false), this.gait.command(c)
      return
    }
    this.waiting = false
    if (c.action === 'walk' && still) this.setOff(c)
    else if (this.source !== this.walking) {
      if (!still) this.later.push(c)
      else this.fresh(), this.gait.command(this.turned(c))
    } else this.gait.command(this.turned(c))
  }
  /** a heading of the world for a gait that was carried and turned */
  private turned(c: Command): Command {
    return 'heading' in c && c.heading !== undefined ? { ...c, heading: c.heading - this.walking.at.heading } : c
  }
  private get standing() {
    return this.source instanceof Playing ? this.source.quiet : this.frame.state === 'stand' && this.frame.contact.l && this.frame.contact.r
  }

  advance(dt: number): Frame {
    const was = this.source === this.walking ? { ...this.gait.current.contact } : undefined
    this.source.advance(dt)
    this.t += dt
    this.bodyWas = this.body
    this.before = this.frame
    if (this.source === this.walking && !this.own) {
      this.frame = this.walking.frame()
      this.body = this.read(this.frame.angles, this.frame.world)
    } else this.frame = this.pose(dt)
    if (this.spare) this.warm()
    if (this.waiting && was) for (const s of SIDES) if (this.gait.current.contact[s] && !was[s]) { this.halt(s, dt); break }
    if (this.source instanceof Playing) {
      if (this.spare?.ready && this.source.over) this.join(dt)
      else if (this.later.length && !this.spare && this.source.quiet) this.command(this.later.shift()!)
    }
    return this.frame
  }

  /** The gait of the coming walk is walked out of sight, three ticks for each one shown, until it strikes with the right foot. */
  private warm() {
    const s = this.spare!
    for (let i = 0; i < 3 && !s.ready; i++) {
      const down = s.gait.current.contact[s.foot]
      s.gait.advance(1 / 60)
      s.ready = s.gait.time > 2.6 && !down && s.gait.current.contact[s.foot]
    }
  }

  // --- the three changes of source

  /** Which recording: of the four nearest in speed the next one of this person, so that nobody stops twice alike. */
  private choose(kind: Recorded['kind'], speed: number): { r: Recorded; bend: number } {
    const froude = speed / Math.sqrt(G * this.leg), all = this.lib.pieces.filter((p) => p.kind === kind)
    const off = (p: Recorded) => Math.abs(Math.log(froude / p.froude)), [lo, hi] = BEND[kind]
    const near = [...all].sort((a, b) => off(a) - off(b)).filter((p, i) => i === 0 || (i < 4 && froude / p.froude > lo && froude / p.froude < hi))
    const r = this.only?.piece !== undefined ? all[this.only.piece] : near[this.count++ % near.length]
    return { r, bend: this.only?.bend ?? clamp(froude / r.froude, lo, hi) }
  }

  private halt(side: Side, dt: number) {
    this.waiting = false
    const f = this.frame, step = f.step[side]
    // speed of travel over the last step, the way the pieces were measured
    const { r, bend } = this.choose(this.only?.kind ?? (f.state === 'run' ? 'halt' : 'stop'), step.speed || f.speed)
    const piece = new Piece(this.lib.names, r, this.leg, side !== r.foot, bend), first = piece.stands[side][0]
    const at: Place = { x: 0, y: this.ground(step.x, step.z), z: 0, heading: f.heading }
    const [x, z] = put(at, first.x, first.z)
    at.x = step.x - x
    at.z = step.z - z
    for (const s of SIDES) {
      const q = piece.stands[s][0]
      // a foot that is in the air stays there, whatever the recorded one still did
      if (q.from < 0 && f.contact[s]) this.pin(q, f.step[s], at)
      else if (q.from < 0) piece.stands[s].shift()
    }
    // the last footprints are those of this person at ease, about where the recorded ones were
    const ends = { l: piece.stands.l.at(-1)!, r: piece.stands.r.at(-1)! }, e = this.ease.feet
    const mx = (ends.l.x + ends.r.x - e.l.x - e.r.x) / 2, mz = (ends.l.z + ends.r.z - e.l.z - e.r.z) / 2
    for (const s of SIDES) Object.assign(ends[s], { x: e[s].x + mx, z: e[s].z + mz, yaw: e[s].yaw })
    const [rx, rz] = put(at, mx, mz), b = this.ease.body, [px, pz] = put({ ...at, x: rx, z: rz }, b.x, b.z)
    const rest = { ...b, x: px, z: pz, y: b.y + at.y, turn: b.turn + at.heading, face: b.face + at.heading }
    piece.bow(this.shape, this.rig.measures.joints.hip[0])
    this.change(new Playing(piece, at, this.leg, this.shape, this.body, rest), dt)
  }
  /** a footprint of a piece goes where the foot already stands */
  private pin(q: Stand, on: Stand, at: Place) {
    const c = Math.cos(at.heading), s = Math.sin(at.heading), a = on.x - at.x, b = on.z - at.z
    Object.assign(q, { x: a * c - b * s, z: a * s + b * c, yaw: wrap(on.yaw - at.heading) })
  }

  private setOff(c: { speed?: number; heading?: number }) {
    const gait = new Learned(this.rig, this.person, this.curves, this.draw), speed = c.speed ?? gait.walk.chosen
    gait.command({ action: 'walk', speed })
    if (c.heading !== undefined) this.later.push({ action: 'turn', heading: c.heading })
    // the foot that carries less goes first
    const stands = this.prints(), over = this.body, near = (s: Side) => Math.hypot(over.x - stands[s].x, over.z - stands[s].z)
    const free: Side = Math.abs(near('l') - near('r')) < 0.02 ? this.ease.free : near('l') > near('r') ? 'l' : 'r'
    const { r, bend } = this.choose('start', speed)
    const lead = (mirror: boolean) => { const p = new Piece(this.lib.names, r, this.leg, mirror, bend); return { p, first: p.stands.l[0].to < p.stands.r[0].to ? 'l' : 'r' } }
    const tried = lead(false), piece = tried.first === free ? tried.p : lead(true).p
    const foot: Side = tried.first === free ? r.foot : other(r.foot), stay = other(free), first = piece.stands[stay][0]
    const heading = this.facing(), at: Place = { x: 0, y: this.level(), z: 0, heading }, [x, z] = put(at, first.x, first.z)
    at.x = stands[stay].x - x
    at.z = stands[stay].z - z
    for (const s of SIDES) this.pin(piece.stands[s][0], stands[s], at)
    piece.bow(this.shape, this.rig.measures.joints.hip[0])
    // the gait takes over at the very moment the last foot is down
    piece.seconds = piece.stands[foot].at(-1)!.from
    this.spare = { gait, ready: false, foot }
    this.change(new Playing(piece, at, this.leg, this.shape, this.body), 1 / 60)
  }

  /** The gait takes over from the first steps as a foot lands. */
  private join(dt: number) {
    const { gait, foot } = this.spare!, p = this.source as Playing, step = gait.current.step[foot], print = this.prints()[foot]
    const at: Place = { x: 0, y: p.at.y, z: 0, heading: p.at.heading - gait.current.heading }, [x, z] = put(at, step.x, step.z)
    at.x = print.x - x
    at.z = print.z - z
    this.spare = undefined
    this.walking = new Walking(gait, (a, w) => this.read(a, w), at)
    this.change(this.walking, dt)
    for (const c of this.later.splice(0)) this.command(c)
  }

  /** The engine stands where this person stands, for whatever has no recording yet. */
  private fresh() {
    const gait = new Learned(this.rig, this.person, this.curves, this.draw), p = this.prints()
    this.walking = new Walking(gait, (a, w) => this.read(a, w), { x: (p.l.x + p.r.x) / 2, y: this.level(), z: (p.l.z + p.r.z) / 2, heading: this.facing() })
    this.change(this.walking, 1 / 60)
  }

  private facing() {
    return this.source instanceof Playing ? this.source.at.heading : this.frame.heading
  }
  private level() {
    return this.source instanceof Playing ? this.source.at.y : this.frame.step.l.y
  }
  /** where the feet stand now */
  private prints(): Record<Side, Stand> {
    const out = {} as Record<Side, Stand>, now = this.source.look()
    for (const s of SIDES) {
      const q = now.feet[s].stand ?? { x: now.feet[s].goal.ankle[0], z: now.feet[s].goal.ankle[2], yaw: now.feet[s].goal.yaw }, h = this.own && this.feet[s].down ? this.feet[s].fix : undefined
      out[s] = { x: q.x + (h?.p[0] ?? 0), z: q.z + (h?.p[2] ?? 0), yaw: q.yaw + (h?.yaw ?? 0) }
    }
    return out
  }

  /** From now on `source` leads. It says the present moment; what the body does differently dies away. */
  private change(source: Source, dt: number) {
    const now = source.look(), stood = this.prints(), f = this.frame
    const back = source instanceof Playing ? (source.advance(0.02), source.look()) : undefined
    if (back) source.advance(-0.02)
    for (const n of Object.keys(this.body)) {
      const turn = n === 'turn' || n === 'face', less = (a: number, b: number) => (turn ? wrap(a - b) : a - b)
      this.left[n] = less(this.body[n], now.body[n])
      const own = back ? less(back.body[n], now.body[n]) / 0.02 : less(this.body[n], this.bodyWas[n]) / dt
      this.rate[n] = clamp(less(this.body[n], this.bodyWas[n]) / dt - own, -8, 8)
    }
    const feet = {} as Record<Side, Held>
    for (const s of SIDES) {
      const goal = f.feet[s], q = now.feet[s], down = f.contact[s] && !!q.stand
      const p: Vec3 = down ? [stood[s].x - q.stand!.x, 0, stood[s].z - q.stand!.z] : [0, 1, 2].map((k) => goal.ankle[k] - q.goal.ankle[k]) as Vec3
      const moves = back && !down ? [0, 1, 2].map((k) => (back.feet[s].goal.ankle[k] - q.goal.ankle[k]) / 0.02) : undefined
      feet[s] = {
        goal, down, source: q.goal, t: 0, fix: { p, yaw: wrap((down ? stood[s].yaw : goal.yaw) - (down ? q.stand!.yaw : q.goal.yaw)), pitch: goal.pitch - q.goal.pitch, toes: (goal.toes ?? 0) - (q.goal.toes ?? 0) },
        rate: moves && !this.before.contact[s] ? [0, 1, 2].map((k) => clamp((goal.ankle[k] - this.before.feet[s].ankle[k]) / dt - moves[k], -4, 4)) as Vec3 : [0, 0, 0],
      }
    }
    this.feet = feet
    this.source = source
    this.own = true
    this.t = 0
  }

  // --- one pose

  private read(a: Angles, w: World): Body {
    const p = w.position[bone('pelvis')], pel = a.pelvis!, sp = a.spine ?? {}, nk = a.neck ?? {}, hd = a.head ?? {}
    const mid = rotate(localRotations(this.rig.measures, { pelvis: pel })[bone('pelvis')], this.hips)
    const out: Body = {
      x: p[0] + mid[0], y: p[1] + mid[1], z: p[2] + mid[2], tilt: pel.tilt ?? 0, list: pel.list ?? 0, turn: pel.turn ?? 0, flex: sp.flex ?? 0, side: sp.side ?? 0, twist: sp.twist ?? 0,
      look: (pel.tilt ?? 0) + (sp.flex ?? 0) + (nk.flex ?? 0) + (hd.flex ?? 0), roll: -(pel.list ?? 0) + (sp.side ?? 0) + (nk.side ?? 0) + (hd.side ?? 0),
      face: (pel.turn ?? 0) + (sp.twist ?? 0) + (nk.twist ?? 0) + (hd.twist ?? 0),
    }
    for (const s of SIDES) for (const n of ARM) out[`${s}.${n}`] = (a[s]?.arm?.[n] as number | undefined) ?? 0
    return out
  }

  /** `atEase`, stood on the floor with both soles flat. */
  private restOf(): People['ease'] {
    const angles = atEase(this.person), { rig } = this, w = forward(rig.rest, { rotations: localRotations(rig.measures, angles), translation: [0, 0, 0] })
    const feet = {} as Record<Side, Stand>
    for (const s of SIDES) {
      const p = w.position[bone(`foot_${s}`)], q = sole(rig, w, s)
      feet[s] = { x: p[0], z: p[2], yaw: Math.atan2(q.toe[0] - q.heel[0], q.toe[2] - q.heel[2]) }
    }
    const body = this.read(angles, w), free: Side = Math.abs(body.x - feet.l.x) > Math.abs(body.x - feet.r.x) ? 'l' : 'r'
    // the leg that carries says how high the hips are
    body.y -= w.position[bone(`foot_${other(free)}`)][1] - this.shape.ankle
    return { body, feet, free }
  }

  /** What the source says plus what is left of the change: it starts with the value and the speed the body had. */
  private blend(now: Body): Body {
    const T = 0.45, u = clamp(this.t / T, 0, 1), left = (1 - u) ** 3 * (1 + 3 * u), carry = this.t * (1 - u) ** 3, out: Body = {}
    for (const n of Object.keys(now)) out[n] = now[n] + (this.left[n] ?? 0) * left + (this.rate[n] ?? 0) * carry
    return out
  }

  private pose(dt: number): Frame {
    const look = this.source.look(), b = (this.body = this.blend(look.body)), L = this.leg, level = this.level()
    const pelvis = { tilt: b.tilt, list: b.list, turn: b.turn }, spine = { flex: b.flex, side: b.side, twist: b.twist }
    const local = localRotations(this.rig.measures, { pelvis })[bone('pelvis')], mid = rotate(local, this.hips)
    const position: Vec3 = [b.x - mid[0], Math.min(b.y, level + this.shape.ankle + 1.005 * L) - mid[1], b.z - mid[2]]
    const hipOf = (side: Side): Vec3 => {
      const h = rotate(local, [0, 1, 2].map((k) => this.rig.rest[bone(`thigh_${side}`)][k] - this.rig.rest[bone('pelvis')][k]) as Vec3)
      return [position[0] + h[0], position[1] + h[1], position[2] + h[2]]
    }
    const goals = {} as Record<Side, FootGoal>, contact = {} as Record<Side, boolean>
    let drop = 0
    for (const side of SIDES) {
      const st = this.feet[side], now = look.feet[side], h = hipOf(side)
      st.t += dt
      contact[side] = !!now.stand
      if (now.stand) {
        if (!st.down) st.fix = { p: [0, 0, 0], yaw: 0, pitch: 0, toes: 0 }, (st.down = true), (st.t = dt)
        const { x, z, yaw } = now.stand, dead = st.fix.pitch * (1 - smooth(st.t / 0.15)), floor = this.ground(x + st.fix.p[0], z + st.fix.p[2])
        let pitch = now.goal.pitch + dead
        const set = (a: number) => planted(this.shape, x + st.fix.p[0], floor, z + st.fix.p[2], yaw + st.fix.yaw, a)
        const reach = (a: number) => Math.hypot(...set(a).ankle.map((k, i) => k - h[i])), wanted = mix(stretch(reach(pitch), L), Math.min(reach(pitch), 0.9996 * L), look.still)
        if (wanted < reach(pitch) - 1e-5) {
          // behind the body the heel rises for it, elsewhere the pelvis comes down
          const at = set(pitch).ankle, behind = (h[0] - at[0]) * Math.sin(b.turn) + (h[2] - at[2]) * Math.cos(b.turn), heel = look.state === 'stand' ? 0 : smooth((behind / L - 0.12) / 0.15)
          let lo = Math.max(-75 * deg, pitch - 0.6), hi = pitch
          for (let i = 0; i < 16; i++) {
            const half = (lo + hi) / 2
            if (reach(half) > wanted) hi = half
            else lo = half
          }
          pitch = mix(pitch, lo, heel)
          drop = Math.max(drop, lower(set(pitch).ankle, h, wanted))
        }
        goals[side] = set(pitch)
      } else {
        if (st.down) {
          // it leaves from where it really stood
          const g = st.goal, q = st.source
          st.down = false
          st.t = dt
          st.rate = [0, 0, 0]
          st.fix = { p: [0, 1, 2].map((k) => g.ankle[k] - q.ankle[k]) as Vec3, yaw: wrap(g.yaw - q.yaw), pitch: g.pitch - q.pitch, toes: (g.toes ?? 0) - (q.toes ?? 0) }
        }
        const u = clamp(st.t / Math.max(0.05, st.t + now.left), 0, 1), w = 1 - smooth(u), quick = 1 - smooth(u * 1.6), run = st.t * (1 - u) ** 3
        const goal: FootGoal = {
          ankle: now.goal.ankle.map((k, i) => k + st.fix.p[i] * w + st.rate[i] * run) as Vec3,
          pitch: now.goal.pitch + st.fix.pitch * quick, yaw: now.goal.yaw + st.fix.yaw * w, toes: (now.goal.toes ?? 0) + st.fix.toes * quick,
        }
        const q = goalSole(this.shape, goal), clear = 0.012 * smooth(u * 5) * smooth((1 - u) * 5)
        const need = Math.max(...[q.heel, q.ball, q.toe].map((k) => this.ground(k[0], k[2]) + clear - k[1]))
        if (need > -0.015) goal.ankle[1] += need > 0.015 ? need : (need + 0.015) ** 2 / 0.06
        const far = Math.hypot(...goal.ankle.map((k, i) => k - h[i]))
        drop = Math.max(drop, lower(goal.ankle, h, stretch(far, L)) * smooth((u - 0.5) / 0.3))
        goals[side] = goal
      }
      st.source = now.goal
    }
    this.sag = Math.max(Math.min(drop, 0.12 * L), this.sag * Math.exp(-8 * dt))
    position[1] -= this.sag
    const arm = (s: Side): ArmGoal => ({ ...(Object.fromEntries(ARM.map((n) => [n, b[`${s}.${n}`]])) as Arm), elbow: Math.max(2 * deg, b[`${s}.elbow`]) })
    const hands = { l: arm('l'), r: arm('r') }, gaze = { yaw: b.face, pitch: -b.look, tilt: b.roll }
    const run = () => solve(this.rig, { pelvis: { position, ...pelvis }, spine, feet: goals, hands: { l: this.clear.free(hands.l, 'l'), r: this.clear.free(hands.r, 'r') }, gaze }, this.frame.angles)
    let solved = run()
    for (let pass = 0; pass < 6; pass++) {
      let again = false
      for (const side of SIDES) {
        const lift = contact[side] && Math.abs(goals[side].pitch) < 60 * deg ? heelLift(solved.world, side, goals[side]) : 0, on = look.feet[side].stand, fix = this.feet[side].fix
        if (lift < 0.3 * deg || !on) continue
        goals[side] = planted(this.shape, on.x + fix.p[0], this.ground(on.x + fix.p[0], on.z + fix.p[2]), on.z + fix.p[2], on.yaw + fix.yaw, goals[side].pitch - lift * 1.1)
        again = true
      }
      if (again) solved = run()
      const miss = Math.max(...SIDES.map((side) => (contact[side] ? Math.hypot(...solved.world.position[bone(`foot_${side}`)].map((k, i) => k - goals[side].ankle[i])) : 0)))
      // a leg at the end of what its hip gives is not helped by going down for ever
      const by = Math.min(miss * 1.2, 0.12 * L - this.sag)
      if (miss < 0.001 || by <= 0) break
      position[1] -= by
      this.sag += by
      solved = run()
    }
    for (let pass = 0; pass < 3 && this.clear.lift(solved); pass++) solved = run()
    this.clear.rest(dt)
    for (const side of SIDES) this.feet[side].goal = goals[side]
    const com = centreOfMass(this.rig, solved.world), old = this.frame.com, base = this.source === this.walking ? this.walking.frame() : this.frame
    if (this.source === this.walking && this.t > 0.5 && SIDES.every((s) => (this.feet[s].down ? Math.hypot(...this.feet[s].fix.p, this.feet[s].fix.yaw) < 1e-4 : this.feet[s].t > 0.5 || Math.hypot(...this.feet[s].fix.p) < 1e-4)) && this.sag < 1e-3) this.own = false
    const heading = this.source === this.walking ? base.heading : this.facing()
    return { ...base, ...solved, feet: goals, contact, com, time: this.frame.time + dt, speed: Math.hypot(com[0] - old[0], com[2] - old[2]) / dt, heading, state: look.state }
  }
}
