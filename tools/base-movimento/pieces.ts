/**
 * Road C: what happens once - a first step, a stop from a walk, a stop from a run - is a short real piece, made to fit
 * this body, this speed, this foot and this place on the floor. Between the pieces the learned gait goes on (learned.ts),
 * and at the end somebody stands at ease as `atEase` says.
 *
 * Gait, piece and rest are three sources that say the same things: where hips, trunk, head and arms are and where the
 * feet stand. One place turns that into a pose (`pose`). When the source changes, what the body did less what the new
 * source says dies away, place and speed; a planted foot stays where it is until it is lifted.
 */
import { LIMITS, localRotations, type Angles, type Arm } from '../../src/body/joints.ts'
import { forward, type World } from '../../src/body/pose.ts'
import { axisAngle, between, inverse, mul, rotate, rx, ry, rz, type Quat } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { atEase } from '../../src/life/ease.ts'
import { footShape, goalSole, planted, sole, type FootShape } from '../../src/motion/feet.ts'
import type { Command, Frame } from '../../src/motion/mover.ts'
import { centreOfMass, solve, type ArmGoal, type FootGoal, type Rig, type Solved } from '../../src/motion/solver.ts'
import type { Person } from '../../src/person/person.ts'
import { clamp, mix } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { ARM, BEND, deg, G, other, Piece, Playing, put, SIDES, smooth, wrap, type Body, type Hold, type Kind, type Library, type Look, type Place, type Recorded, type Side, type Source, type Stand } from './piece.ts'
import type { PreviewMesh } from '../preview/raster.ts'
import { Acting, type Thing } from './acts.ts'
import { handFrame, wristAngles } from './hand.ts'
import { squatLeg } from './squat.ts'
import { Clearance, drawOf, heelLift, Learned, lower, stretch, type Curves } from './learned.ts'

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

/** the skin of the palm from the bones of the hand, share of the palm's length */
const PALM = 0.36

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
  /** which of the two ways to tell one direction of the upper arm is in use */
  private readonly halfTurn: Record<Side, number> = { l: 0, r: 0 }
  private sag = 0
  private readonly clear: Clearance
  /** this person at ease, standing at the origin */
  private readonly ease: { body: Body; feet: Record<Side, Stand>; free: Side }
  /** for trying one piece on purpose: its number among those of its kind and its bend */
  only?: { kind?: Kind; piece?: number; bend?: number }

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
      if (this.source instanceof Acting) return void (this.source.hold = false)
      this.waiting = this.source === this.walking && !still
      if (this.waiting && ['up', 'down', 'crouch'].includes(this.frame.state)) (this.waiting = false), this.gait.command(c)
      return
    }
    this.waiting = false
    if (c.action === 'crouch' && still) {
      const down = this.prepare('crouch')
      down.hold = true
      this.act()
    } else if (this.source instanceof Acting && this.source.hold) (this.source.hold = false), this.later.push(c)
    else if (c.action === 'walk' && still) this.setOff(c)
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
    if (this.source instanceof Acting) this.source.follow(this.frame, this.rig)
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
  private choose(kind: Kind, speed: number): { r: Recorded; bend: number } {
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
    const [mx, mz] = this.settle(piece)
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

  // --- what is done standing

  /** what is drawn besides the person */
  props?: () => PreviewMesh[]
  /** Gets an action ready without starting it, so that its thing lies where it will be taken. */
  prepare(kind: 'crouch' | 'lift' | 'pick', thing?: Thing, up = false): Acting {
    const all = this.lib.pieces.filter((p) => p.kind === kind), r = all[(this.only?.piece ?? this.count++) % all.length], piece = new Piece(this.lib.names, r, this.leg, false, 1)
    const prints = this.prints(), free = this.ease.free, heading = this.facing(), { l, r: right } = piece.stands
    // a box is taken straight ahead, also by somebody who had theirs a little to the side
    if (kind !== 'pick') piece.calm(['x', 'list', 'turn', 'side', 'twist', 'roll', 'face'], kind === 'lift' ? 0.15 : 0.5)
    // the middle of the recorded feet comes to the middle of these
    const at: Place = { x: 0, y: this.level(), z: 0, heading }, [x, z] = put(at, (l[0].x + right[0].x) / 2, (l[0].z + right[0].z) / 2)
    at.x = (prints.l.x + prints.r.x) / 2 - x
    at.z = (prints.l.z + prints.r.z) / 2 - z
    if (kind === 'pick') {
      for (const s of SIDES) this.pin(piece.stands[s][0], prints[s], at)
      this.settle(piece)
    } else {
      // the feet go as far apart as the recorded ones, by two small steps
      for (const s of SIDES) {
        const to = piece.stands[s][0], from = { ...to }, off = s === free ? 0 : 0.46
        this.pin(from, prints[s], at)
        piece.stands[s] = [{ ...from, from: -9, to: off - 0.98 }, { ...to, from: off - 0.6 }]
      }
    }
    const ends = { l: piece.stands.l.at(-1)!, r: piece.stands.r.at(-1)! }, mx = (ends.l.x + ends.r.x) / 2, mz = (ends.l.z + ends.r.z) / 2, e = this.ease, b = e.body
    // on both feet the weight is in the middle; back in the own stance it is where this person has it
    const own = kind === 'pick', [px, pz] = put(at, mx + (own ? b.x - (e.feet.l.x + e.feet.r.x) / 2 : 0), mz + b.z - (e.feet.l.z + e.feet.r.z) / 2)
    const rest = { ...b, x: px, z: pz, y: b.y + at.y, turn: b.turn + heading, face: b.face + heading, ...(own ? {} : { list: 0, side: 0 }) }
    return (this.next = new Acting({ piece, at, leg: this.leg, shape: this.shape, hands: this.body, rest, rig: this.rig, thing, up, free: own ? undefined : free, hand: 'r' }))
  }
  private next?: Acting
  /** Starts what was prepared. */
  act() {
    if (!this.next || !this.standing) return false
    this.waiting = false
    this.change(this.next, 1 / 60)
    this.next = undefined
    return true
  }
  /** The last footprints of a piece become those of this person at ease, about where the recorded ones were. */
  private settle(piece: Piece): [number, number] {
    const ends = { l: piece.stands.l.at(-1)!, r: piece.stands.r.at(-1)! }, e = this.ease.feet
    const mx = (ends.l.x + ends.r.x - e.l.x - e.r.x) / 2, mz = (ends.l.z + ends.r.z - e.l.z - e.r.z) / 2
    for (const s of SIDES) Object.assign(ends[s], { x: e[s].x + mx, z: e[s].z + mz, yaw: e[s].yaw })
    return [mx, mz]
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

  /** Where the wrist is and how the hand is turned for its palm to lie on something. */
  private wristOf(hold: Hold, side: Side): { at: Vec3; turn: Quat } {
    const h = handFrame(this.rig, side), cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
    // from the frame of the resting hand to the asked one, by way of the upright frame of a hand that points down
    const first = between(h.d, hold.along), back = rotate(first, h.u), about = hold.along, sin = cross(back, hold.out).reduce((a, v, k) => a + v * about[k], 0), cos = back.reduce((a, v, k) => a + v * hold.out[k], 0)
    const turn = mul(axisAngle(about, Math.atan2(sin, cos)), first), on = rotate(turn, [0, 1, 2].map((k) => h.d[k] * 0.62 * h.palm - h.u[k] * PALM * h.palm) as Vec3)
    return { at: [0, 1, 2].map((k) => hold.palm[k] - on[k]) as Vec3, turn }
  }
  /** Brings the palms to what they hold: the elbow from two bones, back and down, then forearm and wrist until the palm lies as asked. */
  private grip(solved: Solved, holds: Partial<Record<Side, Hold>>): Solved {
    const { rig } = this, m = rig.measures, dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    const angles: Angles = { ...solved.angles }, translation = solved.pose.translation, chest = solved.world.rotation[bone('spine_03')], wide = rotate(chest, [1, 0, 0])
    // from shoulder to shoulder: the front of the chest looks at the floor, or behind, when somebody is bent double
    const ahead: Vec3 = [-wide[2], 0, wide[0]]
    for (const side of SIDES) {
      const hold = holds[side], L = LIMITS.arm
      if (!hold) continue
      if (hold.weight <= 0) {
        this.halfTurn[side] = 0
        angles[side] = { ...solved.angles[side], arm: { ...solved.angles[side]!.arm!, fist: hold.fist } }
        continue
      }
      const within = (v: number, [a, b]: readonly [number, number]) => clamp(v, a * deg, b * deg)
      const sign = side === 'l' ? 1 : -1, { at: asked, turn } = this.wristOf(hold, side), before = solved.angles[side]!.arm!
      const upper = Math.hypot(...sub(m.joints.elbow, m.joints.shoulder)), fore = Math.hypot(...sub(m.joints.wrist, m.joints.elbow)), flat = Math.hypot(ahead[0], ahead[2]) || 1
      const pole: Vec3 = [(ahead[2] / flat) * sign * hold.elbow[0] - (ahead[0] / flat) * hold.elbow[2], -hold.elbow[1], (-ahead[0] / flat) * sign * hold.elbow[0] - (ahead[2] / flat) * hold.elbow[2]]
      let world = solved.world, arm: Arm = before, at = asked, full: Arm = before
      // a wrist at the end of its way leaves the palm slanting: then it stays off by as much as fingers or edge would go in
      for (let round = 0; round < 2; round++) {
        let target = at
        // the shoulder gives way as the arm rises, so the target is corrected by what is missed
        for (let pass = 0; pass < 5; pass++) {
          const s = world.position[bone(`upperarm_${side}`)], reach = upper + fore, away = sub(at, s), long = Math.hypot(...away) / reach
          // an arm is never pulled quite straight: near its end it gives a little
          const give = long > 0.94 ? (0.94 + 0.05 * (1 - Math.exp((0.94 - long) / 0.05))) / long : 1, aim = s.map((v, k) => v + away[k] * give) as Vec3
          if (!pass) target = aim
          const to = sub(target, s), far = Math.min(Math.hypot(...to), 0.9995 * reach), u = to.map((v) => v / Math.hypot(...to)) as Vec3
          const along = (upper ** 2 - fore ** 2 + far ** 2) / (2 * far), high = Math.sqrt(Math.max(0, upper ** 2 - along ** 2)), q = pole.map((v, k) => v - u[k] * dot(pole, u)) as Vec3, n = Math.hypot(...q)
          const elbow = u.map((v, k) => v * along + (q[k] / n) * high) as Vec3, into = (v: Vec3) => rotate(inverse(chest), v.map((x) => x / Math.hypot(...v)) as Vec3)
          const a = into(elbow), f = into(u.map((v, k) => v * far - elbow[k]) as Vec3), flex = Math.atan2(a[2], -a[1]), abd = Math.asin(clamp(a[0], -1, 1))
          const w = rotate(mul(rz(-abd), rx(flex)), f), rot = -sign * Math.atan2(w[0], w[2]), bend = Math.acos(clamp(-w[1], -1, 1))
          // an elbow out to the side can be told in two ways, half a turn apart: the one that keeps to the joint
          const told = [[flex, sign * abd, rot], [wrap(flex - Math.PI), Math.PI - sign * abd, wrap(rot - Math.PI)]].map(([x, y, z]) => ({ asked: [x, y, z], kept: [within(x, L.flex), within(y, L.abd), within(z, L.rot)] }))
          const lost = told.map((v) => v.asked.reduce((sum, x, k) => sum + Math.abs(x - v.kept[k]), 0)), now = this.halfTurn[side]
          // an arm that is still coming, or already leaving, is a mix of angles, and those must not change their name halfway; a few degrees lost at the end of a joint are not worth it either
          if (hold.weight >= 1 && lost[1 - now] < lost[now] - 10 * deg) this.halfTurn[side] = 1 - now
          const [x, y, z] = told[this.halfTurn[side]].kept
          arm = { ...before, flex: x, abd: y, rot: z, elbow: within(bend, L.elbow) }
          angles[side] = { ...solved.angles[side], arm }
          world = forward(rig.rest, { rotations: localRotations(m, angles), translation })
          const miss = sub(aim, world.position[bone(`hand_${side}`)])
          if (Math.hypot(...miss) < 2e-4) break
          // a joint at the end of its way cannot be helped by asking for more
          target = target.map((v, k) => aim[k] + clamp(v + miss[k] - aim[k], -0.06, 0.06)) as Vec3
        }
        const { pronation, wrist, deviation } = wristAngles(side, world.rotation[bone(`lowerarm_${side}`)], turn)
        full = { ...arm, pronation: within(pronation, L.pronation), wrist: within(wrist, L.wrist), deviation: within(deviation, L.deviation), fist: hold.fist }
        if (round) break
        angles[side] = { ...solved.angles[side], arm: full }
        const h = handFrame(rig, side), q = forward(rig.rest, { rotations: localRotations(m, angles), translation }).rotation[bone(`hand_${side}`)], tip = dot(rotate(q, h.d), hold.out), edge = dot(rotate(q, [h.d[1] * h.u[2] - h.d[2] * h.u[1], h.d[2] * h.u[0] - h.d[0] * h.u[2], h.d[0] * h.u[1] - h.d[1] * h.u[0]]), hold.out)
        const off = h.palm * (Math.max(0, -tip) * 1.1 + Math.abs(edge) * 0.4)
        if (off < 1e-3) break
        at = asked.map((v, k) => v + hold.out[k] * off) as Vec3
      }
      angles[side] = { ...solved.angles[side], arm: Object.fromEntries(ARM.map((n) => [n, mix(before[n] ?? 0, full[n] ?? 0, n === 'fist' ? 1 : hold.weight)])) as Arm }
    }
    const pose = { translation, rotations: localRotations(m, angles) }
    return { angles, pose, world: forward(rig.rest, pose) }
  }

  /** Where the eyes look, as far as neck and head turn: somebody bent double looked at the wall by arching the upper back too, which our trunk does not have. */
  private sight(b: Body, pelvis: { tilt: number; list: number }, spine: { flex: number; side: number }) {
    const bow = pelvis.tilt + spine.flex, level = pelvis.list - spine.side
    const within = (v: number, from: number, to: number) => (Math.abs(v) < from ? v : Math.sign(v) * (from + (to - from) * Math.tanh((Math.abs(v) - from) / (to - from))))
    const down = bow + within(b.look - bow, 35 * deg, 52 * deg)
    // the neck takes half of a deep look down, on top of how far it is carried ahead
    return { yaw: b.face, pitch: -down, tilt: within(level + b.roll, 24 * deg, 40 * deg) - level, forward: Math.min(this.gait.mover.traits.neck * deg, 27 * deg - Math.max(0, down) / 2) }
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
    const hands = { l: arm('l'), r: arm('r') }, gaze = this.sight(b, pelvis, spine)
    const arms = (s: Side): ArmGoal => this.clear.free(hands[s], s)
    if (look.load) {
      // whoever holds something heavy leans back until both weights together are where the own one was
      const { at, mass, share } = look.load, part = (share * mass) / (mass + this.rig.measures.weight), c = this.frame.com
      position[0] -= part * clamp(at[0] - c[0], -0.45, 0.45)
      position[2] -= part * clamp(at[2] - c[2], -0.45, 0.45)
    }
    const deep = this.source instanceof Acting
    const run = (): Solved => {
      const out = solve(this.rig, { pelvis: { position, ...pelvis }, spine, feet: goals, hands: { l: arms('l'), r: arms('r') }, gaze }, this.frame.angles)
      if (!deep) return out
      const angles = { ...out.angles }
      for (const s of SIDES) angles[s] = { ...angles[s], leg: squatLeg(this.rig, position, local, s, goals[s], this.frame.angles[s]?.leg?.rot) }
      const pose = { translation: out.pose.translation, rotations: localRotations(this.rig.measures, angles) }
      return { angles, pose, world: forward(this.rig.rest, pose) }
    }
    const missed = () => Math.max(...SIDES.map((side) => (contact[side] ? Math.hypot(...solved.world.position[bone(`foot_${side}`)].map((k, i) => k - goals[side].ankle[i])) : 0)))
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
      const miss = missed(), by = Math.min(miss * 1.05, 0.12 * L - this.sag)
      // to a tenth of a millimetre: a nearly straight knee trembles by degrees when this is let go by one
      if (miss < 1e-4 || by <= 0) break
      position[1] -= by
      solved = run()
      // a leg at the end of what its hip and knee give is not helped by going down
      if (missed() > 0.9 * miss) {
        position[1] += by
        solved = run()
        break
      }
      this.sag += by
    }
    for (let pass = 0; pass < 3 && this.clear.lift(solved); pass++) solved = run()
    this.clear.rest(dt)
    if (look.hands) solved = this.grip(solved, look.hands)
    for (const side of SIDES) this.feet[side].goal = goals[side]
    const com = centreOfMass(this.rig, solved.world), old = this.frame.com, base = this.source === this.walking ? this.walking.frame() : this.frame
    if (this.source === this.walking && this.t > 0.5 && SIDES.every((s) => (this.feet[s].down ? Math.hypot(...this.feet[s].fix.p, this.feet[s].fix.yaw) < 1e-4 : this.feet[s].t > 0.5 || Math.hypot(...this.feet[s].fix.p) < 1e-4)) && this.sag < 1e-3) this.own = false
    const heading = this.source === this.walking ? base.heading : this.facing()
    return { ...base, ...solved, feet: goals, contact, com, time: this.frame.time + dt, speed: Math.hypot(com[0] - old[0], com[2] - old[2]) / dt, heading, state: look.state }
  }
}
