/** One recorded piece, fitted to a leg, a side and a speed; and what a source of movement says at one moment. */
import type { Quat } from '../../body/quat.ts'
import type { Grasp } from './handed.ts'
import { planted, type FootShape } from '../feet.ts'
import type { Block, Preshape } from './hand.ts'
import type { Ask } from '../ask.ts'
import type { Frame } from '../mover.ts'
import type { FootGoal, Rig } from '../solver.ts'
import type { Gait } from './gait.ts'
import { clamp, mix } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { Thing } from './acting.ts'
import { deg, G, gentle, lower, other, SIDES, smooth, within, wrap, type Side } from './legs.ts'

export type Kind = 'stop' | 'halt' | 'start' | 'crouch' | 'lift' | 'pick'
export interface Recorded { kind: Kind; foot: Side; /** when the hand is lowest, for what is done standing */ low?: number; froude: number; seconds: number; step: number; rows: number[][] }
export interface Library { names: string[]; pieces: Recorded[] }
const MIRRORED = ['x', 'list', 'turn', 'side', 'twist', 'roll', 'face', 'wristX']
export const ARM = ['flex', 'abd', 'rot', 'elbow', 'pronation', 'wrist', 'deviation', 'fist', 'shrug'] as const
/** How much faster or slower than recorded a piece may be played, half of it in the steps and half in their time: as far as
 *  no piece slid more than 6 mm or snapped above 60 g on a man of 1.78 m (README). */
export const BEND: Record<Kind, [number, number]> = { stop: [0.6, 1.35], halt: [0.85, 1.2], start: [0.6, 1.2], crouch: [1, 1], lift: [1, 1], pick: [1, 1] }

/** how far the hips lean aside in a step before a stop or out of rest, degrees: untouched up to the first, never past the second. Two of the five who
 *  were recorded stopping sway by 14, the others by 5 to 7: the hip of the leg in the air came 4 cm down, and its knee bent to 79 to clear the floor */
const LEANS = [5, 8] as const

/** a bent thigh as fingers feel it: round about the line from `from` along `line`, and as far from it as `high` says at each `at`, metres; `loose` tells one hand from another, -1 to 1 */
export interface Lap { from: Vec3; line: Vec3; at: number[]; high: number[]; loose: number; /** past the knee, `at` metres along: flat sides about the joint, the sine and cosine of how far each is turned from the top of the thigh to straight ahead, and how far it is */ knee?: { at: number; sides: number[][] } }
/** a hand on something: where the palm touches, away from the thing, along the fingers; `weight` is how far the arm has given itself to it */
export interface Hold { palm: Vec3; out: Vec3; along: Vec3; weight: number; fist: number; /** where the elbow goes: out, down and back */ elbow: Vec3; /** how much further the elbow bends and the arm goes out and ahead halfway there: a hand on its way to a thigh goes round it */ round?: Vec3; /** what the fingers lie on */ over?: Lap; /** what they close round */ box?: Block; shape?: Preshape; /** or how they are closed already, and how far */ shut?: { fingers: [name: string, turn: (share: number) => Quat][]; share: number } }
/** hips, trunk, head and arms in the world, by name; angles in radians */
export type Body = Record<string, number>
export interface Stand { x: number; z: number; yaw: number }
/** a foot of a source: its footprint while it is down, else how long until it lands */
export interface Foot { stand?: Stand; goal: FootGoal; left: number; /** where its ankle will be as it lands */ lands?: Vec3 }
export interface Look { body: Body; feet: Record<Side, Foot>; state: Frame['state']; /** how far the body has come to rest */ still: number; hands?: Partial<Record<Side, Hold>>; /** what is carried, and how much of it by now */ load?: { at: Vec3; mass: number; share: number; /** how far the hips already went back for it, metres */ gone?: number; /** and how far a trunk that leans to the other side takes the own weight there, metres in the world */ leant?: [number, number] } }
/** what is known of a box that lies on a shoulder */
export interface Lying { side: Side; /** how far the trunk leans, radians, and how far that takes the own weight, metres */ lean: number; leant: number; /** how high on its sides the hands had it, and whether they were below it */ grip: number; under: boolean; /** how far that shoulder is from the middle of the body, and the middle of the box, metres */ shoulder: number; off: number }
export interface Place { x: number; y: number; z: number; heading: number }
export interface Source { at: Place; look(): Look; advance(dt: number, ask?: Ask): void; /** learns the pose that came of it */ follow?(frame: Frame, rig: Rig): void }

export const put = (o: Place, x: number, z: number): [number, number] => {
  const c = Math.cos(o.heading), s = Math.sin(o.heading)
  return [o.x + x * c + z * s, o.z - x * s + z * c]
}

/** the hips turn to their own rest from so long before the last foot lands until so long after it, seconds */
const HOME = [0.35, 0.45]

/** One recording, for a leg of this length, mirrored if the other foot is needed and played at `bend` times its speed. */
/** seconds an arm takes to hang after its last swing in a stop from a run: the recorded ones fall in 0.4 to 0.7 */
const SINKS = 0.8

export class Piece {
  seconds: number
  readonly stands: Record<Side, (Stand & { from: number; to: number })[]>
  private readonly rows: Record<string, number[]> = {}
  private readonly dt: number
  private readonly leg: number
  readonly kind: Kind
  readonly low: number
  /** `long` times as far as recorded and `bend` times as fast: half of the speed is in the steps unless told otherwise */
  constructor(names: string[], r: Recorded, leg: number, mirror: boolean, bend: number, long = Math.sqrt(bend)) {
    const quick = bend / long
    this.kind = r.kind
    this.leg = leg
    this.dt = (r.step * Math.sqrt(leg / G)) / quick
    this.seconds = (r.seconds * Math.sqrt(leg / G)) / quick
    names.forEach((n, i) => {
      if (!r.rows[i]) return
      const last = n.at(-1), own = last === 'L' || last === 'R', base = own ? n.slice(0, -1) : n
      const flip = mirror && (MIRRORED.includes(base) || base === 'footX' || base === 'yaw') ? -1 : 1
      const size = base === 'z' || base === 'footZ' ? long : 1
      this.rows[mirror && own ? base + (last === 'L' ? 'R' : 'L') : n] = r.rows[i].map((v) => (v * flip * size) / 1000)
    })
    // somebody who looked at something in the hall looks ahead now, and turns the head as they did
    const face = this.rows.face, usual = [...face].sort((a, b) => a - b)[face.length >> 1]
    this.rows.face = face.map((v) => 14 * deg * Math.tanh((v - usual) / (14 * deg)))
    // the trunk over the hips stays as upright as it was
    if (r.kind === 'stop' || r.kind === 'start') this.rows.list = this.rows.list.map((v, i) => { const now = within(v, LEANS[0] * deg, LEANS[1] * deg); this.rows.side[i] -= v - now; return now })
    const still = r.low !== undefined, calm = r.kind === 'lift' || r.kind === 'start' ? this.rows.look[0] : this.rows.look.at(-1)!
    this.rows.look = this.rows.look.map((v) => 4 * deg + (v - calm) * (still ? 1 : 0.6))
    this.low = ((r.low ?? 0) * Math.sqrt(leg / G)) / quick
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
  /** The skeletons of the recordings read a knee too bent: where 28 people on a laboratory's markers land with 14 degrees, theirs says 31.
   *  The hips come up until the leg that carries is straighter by `by`. */
  straighten(shape: FootShape, half: number, by: number) {
    const { height, x, z, turn } = this.rows, L = this.leg, known: [number, number][] = []
    height.forEach((h, i) => {
      let up = Infinity
      for (const s of SIDES) {
        const t = i * this.dt, on = this.stands[s].find((q) => t >= q.from && t <= q.to), c = s === 'l' ? half : -half
        if (!on) continue
        const a = planted(shape, on.x, 0, on.z, on.yaw, this.rows['pitch' + s.toUpperCase()][i]).ankle, hip: Vec3 = [x[i] * L + c * Math.cos(turn[i]), shape.ankle + h * L, z[i] * L - c * Math.sin(turn[i])]
        // behind the body the heel rises and says nothing of the knee
        if (hip[2] - a[2] > 0.15 * L) continue
        const far = Math.hypot(a[0] - hip[0], a[1] - hip[1], a[2] - hip[2]) / L, knee = 2 * Math.acos(Math.min(1, far)), flat = Math.hypot(a[0] - hip[0], a[2] - hip[2]) / L
        const straight = Math.cos(Math.max(Math.min(knee, 6 * deg), knee - by) / 2)
        up = Math.min(up, Math.sqrt(Math.max(0, straight ** 2 - flat ** 2)) - (hip[1] - a[1]) / L)
      }
      if (up < Infinity) known.push([i, up])
    })
    if (!known.length) return
    const at = (i: number) => {
      const k = known.findIndex(([j]) => j >= i)
      if (k <= 0) return known.at(k)![1]
      const [a, u] = known[k - 1], [b, v] = known[k]
      return mix(u, v, (i - a) / (b - a))
    }
    // without corners: over a fifth of a second
    const w = Math.max(1, Math.round(0.1 / this.dt)), bell = Array.from({ length: 2 * w + 1 }, (_, k) => 1 + Math.cos((Math.PI * (k - w)) / (w + 1))), sum = bell.reduce((a, b) => a + b)
    this.rows.height = height.map((h, i) => h + bell.reduce((a, b, k) => a + b * at(clamp(i + k - w, 0, height.length - 1)), 0) / sum)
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
        const t = i * this.dt, on = this.stands[s].find((q) => q.from >= 0 && t >= q.from && t <= q.to)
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
  /** The first step of `first` no longer than `most`, in metres: a recorded one made as long as a walk took legs shorter than its own down by a hand. */
  shorten(first: Side, most: number) {
    const on = this.stands[first][1], stay = this.stands[other(first)].findLast((q) => q.from < on.from)!, by = on.z - stay.z - most, leaves = this.stands[first][0].to
    if (by <= 0) return
    // the foot lands so much nearer to the hips, and they give the same back before the other one lands
    const later = (from: number, to: number) => (v: number, i: number) => v - (by / this.leg) * smooth((i * this.dt - from) / (to - from))
    for (const n of ['footZL', 'footZR']) this.rows[n] = this.rows[n].map(later(leaves, on.from))
    this.rows.z = this.rows.z.map(later((leaves + on.from) / 2, mix(on.from, this.stands[other(first)].find((q) => q.from > on.from)?.from ?? this.seconds, 0.7)))
    for (const s of SIDES) for (const q of this.stands[s]) if (q.from >= on.from) q.z -= by
  }
  /** The next step of `s` no longer than `most`, in metres, and all that comes after it so much nearer: each step of a stop is shorter than the last. */
  nearer(s: Side, most: number) {
    const on = this.stands[s].find((q) => q.from > this.from), stay = this.stands[other(s)].findLast((q) => on && q.from < on.from)
    if (!on || !stay) return
    const by = on.z - stay.z - most, S = s.toUpperCase(), next = this.stands[other(s)].find((q) => q.from > on.from)?.from ?? this.seconds
    if (by <= 0) return
    const later = (from: number, to: number) => (v: number, i: number) => v - (by / this.leg) * smooth((i * this.dt - from) / (to - from)), leaves = this.stands[s].find((q) => q.to < on.from)?.to ?? this.from
    this.rows['footZ' + S] = this.rows['footZ' + S].map(later(leaves, on.from))
    const O = 'footZ' + other(s).toUpperCase()
    this.rows[O] = this.rows[O].map(later(stay.to, next))
    // the body gives it back once the foot is down: before that nothing ahead of it could brake it
    this.rows.z = this.rows.z.map(later(on.from, next))
    for (const o of SIDES) for (const q of this.stands[o]) if (q.from >= on.from) q.z -= by
  }
  /** the hips sink by `less` less under their standing height */
  lighter(less: number) {
    const stands = this.rows.height.at(-1)!
    this.rows.height = this.rows.height.map((h) => h + less * Math.max(0, stands - h))
  }
  /** the first moment, `most` seconds in at the latest, at which the hips are as far as `z` */
  when(z: number, most: number): number {
    let t = this.from
    while (t < this.from + most && this.at('z', t) < z) t += 0.005
    return t
  }
  /** The body is `by` of the leg further on over the foot `s` that has just landed than the recorded one was, and so is all that follows. Drawn back
   *  to where that one was, a runner who stops stood nearly still for a moment and set off again. */
  onward(s: Side, by: number) {
    const stay = this.stands[s].find((q) => q.to > this.from)!, S = s.toUpperCase(), O = other(s).toUpperCase(), next = this.stands[s].find((q) => q.from > stay.to)?.from ?? this.seconds
    this.rows.z = this.rows.z.map((v) => v + by)
    this.rows['footZ' + O] = this.rows['footZ' + O].map((v) => v + by)
    this.rows['footZ' + S] = this.rows['footZ' + S].map((v, i) => v + by * smooth((i * this.dt - stay.to) / (next - stay.to)))
    for (const o of SIDES) for (const q of this.stands[o]) if (q !== stay && q.from > this.from) q.z += by * this.leg
  }
  /** On both feet the knee of the one behind bends as it did in the recording: its heel rises for that, however the hips lie now. */
  roll(shape: FootShape, half: number, by: number, was: Record<string, number[]>) {
    const { height, x, z, turn } = this.rows, L = this.leg
    for (const s of SIDES) {
      const S = s.toUpperCase(), c = s === 'l' ? half : -half, pitch = this.rows['pitch' + S]
      for (const q of this.stands[s]) {
        const landed = Math.max(...this.stands[other(s)].filter((o) => o.from < q.to).map((o) => o.from))
        if (q.to === Infinity || landed < 0) continue
        this.rows['pitch' + S] = pitch.map((v, i) => {
          const t = i * this.dt
          if (t <= landed || t > q.to + 0.1) return this.rows['pitch' + S][i]
          const hip: Vec3 = [x[i] * L + c * Math.cos(turn[i]), shape.ankle + height[i] * L, z[i] * L - c * Math.sin(turn[i])], far = (a: number) => { const k = planted(shape, q.x, 0, q.z, q.yaw, a).ankle; return Math.hypot(k[0] - hip[0], k[1] - hip[1], k[2] - hip[2]) }
          const own = Math.min(1, Math.hypot(was.x[i] + (c * Math.cos(turn[i])) / L - was['footX' + S][i], was.height[i] - was['footY' + S][i], was.z[i] - (c * Math.sin(turn[i])) / L - was['footZ' + S][i])), knee = 2 * Math.acos(own)
          // a knee read too bent as it carries is read well as it lets go
          const w = smooth((t - landed) / Math.max(0.05, q.to - landed)), wants = mix(far(v), Math.cos(Math.max(Math.min(knee, 6 * deg), knee - by * (1 - w)) / 2) * L, w)
          let lo = Math.max(-68 * deg, v - 40 * deg), hi = v
          if (lo >= hi || far(hi) <= wants) return v
          for (let n = 0; n < 14; n++) far((lo + hi) / 2) > wants ? (hi = (lo + hi) / 2) : (lo = (lo + hi) / 2)
          return hi
        })
      }
    }
  }
  /** As each foot lands the hips are no lower than in the walk that follows, `up` above its curves: some of the recorded sank 2 cm deeper into the
   *  knee of the third step, and seen from the side that was a stumble. */
  carried(gait: Gait, free: Side, up: number) {
    const lands = SIDES.flatMap((s) => this.stands[s].filter((q) => q.from > 0).map((q) => q.from)).sort((a, b) => a - b), start = free === 'l' ? 0 : 0.5
    const knots = [[this.stands[free][0].to, 0], ...lands.map((t, i) => [t, Math.max(0, gait.body('height', start + i / 2) + up - this.at('height', t))])]
    this.rows.height = this.rows.height.map((h, i) => {
      const t = i * this.dt, k = knots.findIndex(([m]) => m > t)
      if (k === 0) return h
      if (k < 0) return h + knots.at(-1)![1]
      const [a, u] = knots[k - 1], [b, v] = knots[k]
      return h + mix(u, v, smooth((t - a) / (b - a)))
    })
  }
  /** The arms swing with the legs from the first step on, as in the walk that follows, and the trunk leans `bowed` of what it did in the
   *  recording, over what it does in that walk. `free` steps first. */
  walks(gait: Gait, free: Side, bowed: number) {
    const lands = SIDES.flatMap((s) => this.stands[s].filter((q) => q.from > this.from).map((q) => ({ s, t: q.from }))).sort((a, b) => a.t - b.t)
    // a foot that is in the air from the first moment has no footprint left: feet far apart, as after a stoop, set off like that, and the next print is where it lands
    const [print] = this.stands[free], off = print.from > this.from ? this.from : print.to, start = free === 'l' ? 0 : 0.5
    // where in a stride of the walk each moment is: a foot lands every half of it, and leaves the floor two fifths before
    const marks = [[off - 0.5 * (lands[0].t - off), start - 0.5], [off, start - 0.4], ...lands.map((l, i) => [l.t, start + i / 2])]
    const phase = (t: number) => {
      const k = clamp(marks.findIndex(([m]) => m >= t), 1, marks.length - 1), [a, u] = marks[k - 1], [b, v] = marks[k]
      return t > marks.at(-1)![0] ? marks.at(-1)![1] : mix(u, v, clamp((t - a) / (b - a), 0, 1))
    }
    const each = (name: string, f: (v: number, t: number) => number) => (this.rows[name] = this.rows[name].map((v, i) => f(v, i * this.dt)))
    const grown = (t: number) => smooth((t - this.from) / (lands[0].t - this.from))
    // one of the recorded turned the chest by 30 degrees towards the first foot, as somebody who creeps
    for (const n of ['tilt', 'flex', 'turn', 'twist']) each(n, (v, t) => mix(gait.body(n, phase(t), grown(t)), v, bowed))
    for (const s of SIDES) for (const n of ['armFlex', 'armAbd', 'armRot', 'elbow'])
      each(n + s.toUpperCase(), (_, t) => gait.body(n, phase(t) + (s === 'l' ? 0 : 0.5), grown(t), s))
  }
  /** While somebody walking stops the arms swing on as in their walk, less and less until the last foot is down: a recorded swing was wider than
   *  this one's own, and went on over feet that stood. `at` is where in a stride of the left foot the walk was. */
  dies(gait: Gait, at: number) {
    const lands = SIDES.flatMap((s) => this.stands[s].filter((q) => q.from > this.from).map((q) => ({ s, t: q.from }))).sort((a, b) => a.t - b.t)
    if (!lands.length) return
    const next = lands[0].s === 'l' ? 0 : 0.5, now = next - ((((next - at) % 1) + 1) % 1), marks = [[this.from, now], ...lands.map(({ t }, i) => [t, next + i / 2])], last = lands.at(-1)!.t
    const phase = (t: number) => {
      const k = clamp(marks.findIndex(([m]) => m >= t), 1, marks.length - 1), [a, u] = marks[k - 1], [b, v] = marks[k]
      return t > last ? marks.at(-1)![1] : mix(u, v, clamp((t - a) / (b - a), 0, 1))
    }
    for (const s of SIDES) for (const n of ['armFlex', 'armAbd', 'armRot', 'elbow']) {
      const name = n + s.toUpperCase()
      this.rows[name] = this.rows[name].map((_, i) => gait.body(n, phase(i * this.dt) + (s === 'l' ? 0 : 0.5), 1 - smooth((i * this.dt - this.from) / (last - this.from)), s))
    }
  }
  /** When somebody who stops is down to half of the speed they came with, and when they as good as stand. */
  slows(): [number, number] {
    const { x, z } = this.rows, w = Math.max(1, Math.round(0.1 / this.dt)), fast = (i: number) => { const a = Math.max(0, i - w), b = Math.min(z.length - 1, i + w); return Math.hypot(x[b] - x[a], z[b] - z[a]) / (b - a) }
    const top = fast(Math.round(this.from / this.dt) + w), last = (share: number) => z.findLastIndex((_, i) => fast(i) > share * top) * this.dt, half = last(0.5)
    return [half, Math.max(half + 0.6, last(0.1))]
  }
  /** When the arms of a runner who stops have done with their last swing: one forearm comes up with the last step in all recordings, and as it
   *  turns back the other one is down. */
  swung(): number {
    const last = Math.max(...SIDES.map((s) => this.stands[s].at(-1)!.from)), tops = SIDES.flatMap((s) => {
      const S = s.toUpperCase(), all: number[] = []
      let low = Infinity, high = -Infinity, top = 0
      for (let t = 0; t < this.seconds; t += 0.01) {
        const v = this.at('armFlex' + S, t) + this.at('elbow' + S, t)
        if (v > high) (high = v), (top = t)
        // up by nine degrees and back by three: less is a tremble of the recording
        if (high - low > 0.15 && high - v > 0.05) all.push(top), (low = high = v)
        else if (v < low) (low = high = v), (top = t)
      }
      return all
    })
    return tops.reduce((a, b) => (Math.abs(b - last) < Math.abs(a - last) ? b : a), last + this.seconds)
  }
  /** From when until when both feet are off the floor. */
  flights(): [number, number][] {
    const stands = SIDES.flatMap((s) => this.stands[s]).sort((a, b) => a.from - b.from), out: [number, number][] = []
    let down = -Infinity
    for (const q of stands) {
      if (down > this.from && q.from > down) out.push([down, q.from])
      down = Math.max(down, q.to)
    }
    return out
  }
  /** what the recording says, by name: shares of the leg and radians */
  get said() {
    return { ...this.rows }
  }
  /** The recorded people come to rest with their hips further ahead of their feet than this one does: hips on their way to `x`, `y`,
   *  `z` as the last foot lands do not go on to where theirs stayed, to creep back from there. */
  comes(x: number, y: number, z: number) {
    const last = Math.max(...SIDES.map((s) => this.stands[s].at(-1)!.from))
    for (const [n, to] of [['x', x], ['height', y], ['z', z]] as const) {
      const by = to / this.leg - this.rows[n].at(-1)!
      this.rows[n] = this.rows[n].map((v, i) => v + by * smooth((i * this.dt - last + HOME[0]) / (HOME[0] + HOME[1])))
    }
  }
  /** where it is taken up, seconds: feet that had left the floor by then never stood */
  from = 0
  enter(at: number) {
    this.from = at
    for (const s of SIDES) this.stands[s] = this.stands[s].filter((q) => q.to > at)
  }
  /** the last step, shares of the leg */
  get step(): number {
    const ends = SIDES.map((s) => this.stands[s].at(-1)!.z)
    return Math.abs(ends[0] - ends[1]) / this.leg
  }
  /** Less of what turns and leans to a side, about the way it begins. */
  calm(names: string[], share: number) {
    for (const n of names) this.rows[n] = this.rows[n].map((v) => (n === 'x' ? this.rows.x[0] * (1 - share) : 0) + v * share)
  }
  at(name: string, t: number): number {
    const v = this.rows[name], x = clamp(t / this.dt, 0, v.length - 1), i = Math.min(v.length - 2, Math.floor(x)), u = x - i
    // past the ends it goes on as it was going: a piece begins and ends at speed
    const b = v[i], c = v[i + 1], a = i > 0 ? v[i - 1] : 2 * b - c, d = i + 2 < v.length ? v[i + 2] : 2 * c - b
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
  }
}

/** a footprint of a piece goes where the foot already stands */
export function pin(q: Stand, on: Stand, at: Place) {
  const c = Math.cos(at.heading), s = Math.sin(at.heading), a = on.x - at.x, b = on.z - at.z
  Object.assign(q, { x: a * c - b * s, z: a * s + b * c, yaw: wrap(on.yaw - at.heading) })
}
/** The last footprints of a piece, or the first of one that is played `backwards`, become those of a person at ease, about where the recorded ones were. */
export function settle(piece: Piece, ease: Record<Side, Stand>, backwards = false): [number, number] {
  const i = backwards ? 0 : -1, ends = { l: piece.stands.l.at(i)!, r: piece.stands.r.at(i)! }
  const mx = (ends.l.x + ends.r.x - ease.l.x - ease.r.x) / 2, mz = (ends.l.z + ends.r.z - ease.l.z - ease.r.z) / 2
  for (const s of SIDES) Object.assign(ends[s], { x: ease[s].x + mx, z: ease[s].z + mz, yaw: ease[s].yaw })
  return [mx, mz]
}

/** how long the floor pushes a runner up before a flight and takes them after it, seconds */
const PUSH = { up: 0.15, lands: 0.2 }
/** how far the mass of a runner comes up over the hips as the legs are drawn up in a flight, shares of the leg */
const TUCKED = 0.024

/** A recorded piece on the floor of the world; a stop goes over into the person's own rest. */
export class Playing implements Source {
  t: number
  /** what is done standing: whether somebody stays down until told to rise */
  hold?: boolean
  readonly at: Place
  readonly piece: Piece
  protected readonly shape: FootShape
  protected readonly leg: number
  private readonly hands: Body
  protected readonly rest?: { body: Body; from: number; long: number }
  /** while somebody stops: from when until when the arms come to hang */
  private readonly hang?: [number, number]
  /** while a runner stops: how far the hips are from the recorded ones at a time around each flight, metres in the world */
  private thrown: ((t: number) => Vec3)[] = []
  /** when the last foot lands */
  private readonly last: number = Infinity
  constructor(piece: Piece, at: Place, leg: number, shape: FootShape, hands: Body, rest?: Body, when?: { from: number; long: number }) {
    this.piece = piece
    this.t = piece.from
    this.at = at
    this.leg = leg
    this.shape = shape
    // its own: whoever hands it over goes on writing in theirs
    this.hands = { ...hands }
    if (rest) {
      const last = Math.max(...SIDES.map((s) => piece.stands[s].at(-1)!.from))
      this.last = last
      const from = Math.max(last + 0.1, piece.seconds - 1.2)
      this.rest = { body: rest, from, long: 1.5, ...when }
      if (piece.kind === 'stop' || piece.kind === 'halt') {
        const done = piece.kind === 'halt' ? piece.swung() : 0
        this.hang = done ? [done, done + SINKS] : piece.slows()
      }
    }
  }
  /** What the recordings miss of a flight, with one sample in 0.035 s: the push that begins it, its arc, the same speed ahead all the way, and the
   *  knees that take the landing. `more` is what is left of the movement before, in metres at a time of the piece. */
  throw(more: (n: 'x' | 'y' | 'z', t: number) => number) {
    this.thrown = []
    if (this.piece.kind !== 'halt') return
    const { leg, piece } = this, hips = (t: number): Vec3 => { const [x, z] = put(this.at, piece.at('x', t) * leg, piece.at('z', t) * leg); return [x + more('x', t), piece.at('height', t) * leg + more('y', t), z + more('z', t)] }
    const rate = (t: number) => { const a = hips(t - 0.01), b = hips(t + 0.01); return a.map((v, k) => (b[k] - v) / 0.02) }
    for (const [off, on] of piece.flights()) {
      const T = on - off
      // one foot takes over from the other: nobody has to be thrown for that
      if (T < 0.05) continue
      const from = hips(off), to = hips(on), leaves = rate(off), lands = rate(on), before = Math.max(0.05, Math.min(PUSH.up, off - piece.from))
      // drawn up legs lift the mass over the hips, and the hips come down by as much
      const tucked = TUCKED * leg * Math.min(1, T / 0.1), ways = [0, 1, 2].map((k) => {
        const g = k === 1 ? G : 0, sinks = k === 1 ? tucked : 0, mean = (to[k] - from[k] + sinks) / T
        return { g, sinks, mean, up: mean + (g * T) / 2 - leaves[k], down: mean - (g * T) / 2 - lands[k] }
      })
      this.thrown.push((t) => {
        const b = (t - on) / PUSH.lands, x = t - off
        if (x <= -before || b >= 1) return [0, 0, 0]
        // at full speed for the last two ticks: it flies on as fast as it went, not as it was about to
        if (t < off) return ways.map(({ up }) => up * x * smooth((x + before) / (before - 0.034))) as Vec3
        if (t > on) return ways.map(({ sinks, down }) => sinks * (1 - smooth(b)) + down * (t - on) * (1 - b) ** 2) as Vec3
        const now = hips(t)
        return ways.map(({ g, mean }, k) => from[k] + mean * x + (g * x * (T - x)) / 2 - now[k]) as Vec3
      })
    }
  }
  /** the last foot has landed and the body is quiet */
  get over() {
    return this.rest ? this.t > this.rest.from + this.rest.long : this.t >= this.piece.seconds - 1e-6
  }
  /** on both feet for good, if not yet at rest: enough to go down from */
  get landed() {
    return this.t > this.last
  }
  /** something is in the hands: the engine, which would let it go, does not take over */
  get holding() {
    return false
  }
  readonly thing?: Thing
  /** a box is in both hands, or about to be; and whether somebody has come to rest with it */
  get boxed() {
    return false
  }
  get laden() {
    return false
  }
  /** what is in the hands is on its way to the floor, or lies there already */
  get sinks() {
    return false
  }
  /** how one hand takes or lays down something light, which says itself how that is turned */
  get grasp(): Grasp | undefined {
    return undefined
  }
  /** what is in one hand, taken and not about to be laid down: how that has it, and how far aside of the own weight */
  get single(): { grasp: Grasp; off: number; held: number } | undefined {
    return undefined
  }
  /** how long the hands have been on their way to where they carry it, seconds after the body came to rest: see `shifted` */
  get moved() {
    return Infinity
  }
  /** and how it lies on a shoulder, for a box that is taken there */
  get lies(): Lying | undefined {
    return undefined
  }
  /** what they are about to take or to set down, which is what they look at */
  get sees(): Thing | undefined {
    return undefined
  }
  /** near enough to rest to set off again */
  get quiet() {
    return !!this.rest && this.t > this.rest.from + this.rest.long * 0.1
  }
  advance(dt: number) {
    this.t += dt
  }
  look(): Look {
    const p = this.piece, t = this.t, o = this.at, L = this.leg, v = (n: string) => p.at(n, t)
    const [x, z] = put(o, v('x') * L, v('z') * L)
    const body: Body = { ...this.hands, x, z, y: o.y + this.shape.ankle + v('height') * L, turn: o.heading + v('turn'), face: o.heading + v('face') }
    for (const f of this.thrown) f(t).forEach((by, k) => (body[k === 0 ? 'x' : k === 1 ? 'y' : 'z'] += by))
    for (const n of ['tilt', 'list', 'flex', 'side', 'twist', 'look', 'roll']) body[n] = v(n)
    for (const s of SIDES) for (const [n, name] of [['flex', 'armFlex'], ['abd', 'armAbd'], ['rot', 'armRot'], ['elbow', 'elbow']]) body[`${s}.${n}`] = v(name + s.toUpperCase())
    let state: Frame['state'] = p.kind === 'halt' ? 'run' : 'walk'
    const still = this.rest ? gentle((t - this.rest.from) / this.rest.long) : 0
    if (this.rest) {
      const w = still, to = this.rest.body
      // the arms sink with the speed of a walk, and after a run they end the swing they are in: the recorded ones swung once more over feet that stood
      if (this.hang) { const [a, b] = this.hang, sunk = gentle((t - a) / (b - a)); for (const s of SIDES) for (const n of ['flex', 'abd', 'rot', 'elbow']) body[`${s}.${n}`] = mix(body[`${s}.${n}`], to[`${s}.${n}`], sunk) }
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
      const next = list.find((q) => q.from > t), last = list.findLast((q) => q.to < t), t0 = last ? last.to : p.from, t1 = next ? next.from : p.seconds
      const u = clamp((t - t0) / Math.max(0.05, t1 - t0), 0, 1), w = smooth(u)
      const path = (when: number): Vec3 => { const [a, b] = put(o, p.at('footX' + S, when) * L, p.at('footZ' + S, when) * L); return [a, o.y + this.shape.ankle + p.at('footY' + S, when) * L, b] }
      // the recorded path, bent so that it leaves from and lands on our own footprints
      const here = path(t), a = path(t0), b = path(t1), off = last ? print(last, t0) : undefined, land = next ? print(next, t1) : undefined
      const ankle = here.map((k, i) => k + (off ? (off.ankle[i] - a[i]) * (1 - w) : 0) + (land ? (land.ankle[i] - b[i]) * w : 0)) as Vec3
      const yaw = o.heading + (off && land ? mix(last!.yaw, next!.yaw, w) : (last ?? next)!.yaw)
      feet[s] = { goal: { ankle, pitch: p.at('pitch' + S, t), yaw, toes: (off?.toes ?? 0) * (1 - smooth(u * 2.2)) + (land?.toes ?? 0) * smooth(u * 3 - 2) }, left: Math.max(0, t1 - t), lands: land?.ankle }
    }
    return { body, feet, state, still }
  }
}
