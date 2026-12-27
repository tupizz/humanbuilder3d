/**
 * What is done standing, on recorded pieces: crouch and rise, lift a box from the floor, pick up something light.
 *
 * The recording says how the body goes down and up, when, and where its weight is. Feet and hands are ours: feet stay on
 * their prints, hands stay on the thing. People and boxes differ from the recorded ones, so the body goes as deep as its
 * own hands need, by more or less of the recorded way down; and the box goes up where shins, knees and belly leave it room.
 */
import { localRotations } from '../../src/body/joints.ts'
import { forward, type World } from '../../src/body/pose.ts'
import { rotate } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import type { FootShape } from '../../src/motion/feet.ts'
import { centreOfMass, type Rig } from '../../src/motion/solver.ts'
import { clamp, mix } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { handFrame } from './hand.ts'
import { deg, gentle, Playing, put, SIDES, smooth, type Body, type Hold, type Look, type Piece, type Place, type Side } from './piece.ts'

/** A thing in the world: breadth, height and depth in metres, mass, its middle, and its turns about the vertical and forward. */
export interface Thing { size: Vec3; mass: number; at: Vec3; yaw: number; roll: number; round?: boolean }

const TAU = Math.PI * 2
/** air between the body and what it carries, metres */
const ROOM = 0.03
const HANDS = 0.41
/** forearms come down to the box from above it: they need room between knees and box that much higher than its top, metres */
const OVER = 0.15
/** Where the elbows go down there, out, down and back: over the knees of somebody who squats, nearly hanging for somebody who stoops. Higher up they hang. */
const SQUAT = [0.95, -0.2, 0.05], STOOP = [0.62, 0.28, 0.38]
/** a small round thing between thumb and fingers: its middle along the fingers, off the palm and towards the thumb, in palms, and how closed the hand is. Found on the skin. */
const PINCH = { along: 1, off: 0.26, thumb: 0.02, fist: 0.05 }
/** how far the trunk leans at most: the recorded stoops reached 88 to 96 degrees */
const MOST = 96 * deg
/** how low the hips come above the ankles for a lift, in legs: the recorded ones came to 0.46 to 0.53 with bent knees */
const LOWEST = 0.42

/** The body without arms and with knees from two bones: enough to know how much room there is, a hundred times cheaper than a pose. */
export class Room {
  private readonly rig: Rig
  private readonly shape: FootShape
  readonly reach: number
  readonly palm: number
  readonly weightOf: number
  constructor(rig: Rig, shape: FootShape) {
    this.rig = rig
    this.shape = shape
    this.weightOf = rig.measures.weight
    this.palm = handFrame(rig, 'r').palm
    const j = rig.measures.joints, gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    this.reach = gap(j.shoulder, j.elbow) + gap(j.elbow, j.wrist)
  }
  /** joints in a frame where the person faces +z */
  joints(b: Body, ankles: Record<Side, Vec3>, yaw: Record<Side, number>) {
    const { rig } = this, r = rig.rest, m = rig.measures, pelvis = { tilt: b.tilt, list: b.list, turn: b.turn }
    // shoulders come forward with arms that reach
    const arm = { flex: 60 * deg, abd: 18 * deg }, rot = localRotations(m, { pelvis, spine: { flex: b.flex, side: b.side, twist: b.twist }, l: { arm }, r: { arm } })
    const w = forward(r, { rotations: rot, translation: [0, 0, 0] }), at = (n: string) => w.position[bone(n)], hips = [0, 1, 2].map((k) => (at('thigh_l')[k] + at('thigh_r')[k]) / 2)
    const by = [b.x - hips[0], b.y - hips[1], b.z - hips[2]], move = (n: string) => at(n).map((v, k) => v + by[k]) as Vec3
    const knee = {} as Record<Side, Vec3>, thigh = Math.hypot(...[0, 1, 2].map((k) => r[bone('thigh_l')][k] - r[bone('calf_l')][k])), shin = Math.hypot(...[0, 1, 2].map((k) => r[bone('calf_l')][k] - r[bone('foot_l')][k]))
    for (const s of SIDES) {
      const h = move(`thigh_${s}`), a = ankles[s], d = [0, 1, 2].map((k) => a[k] - h[k]), far = Math.min(Math.hypot(...d), 0.999 * (thigh + shin)), u = d.map((v) => v / Math.hypot(...d))
      const along = (thigh ** 2 - shin ** 2 + far ** 2) / (2 * far), out = Math.sqrt(Math.max(0, thigh ** 2 - along ** 2)), way = [Math.sin(yaw[s]), 0, Math.cos(yaw[s])], on = way[0] * u[0] + way[2] * u[2], f = way.map((v, k) => v - on * u[k]), n = Math.hypot(...f)
      knee[s] = [0, 1, 2].map((k) => h[k] + u[k] * along + (f[k] / n) * out) as Vec3
    }
    const chest = w.rotation[bone('spine_03')], waist = w.rotation[bone('spine_01')], front = (n: string, q: typeof chest, deep: number): Vec3 => { const p = move(n), f = rotate(q, [0, 0, deep]); return [p[0] + f[0], p[1] + f[1], p[2] + f[2]] }
    return { world: w, all: w.position.map((v) => v.map((c, k) => c + by[k]) as Vec3), shoulder: { l: move('upperarm_l'), r: move('upperarm_r') }, hip: { l: move('thigh_l'), r: move('thigh_r') }, knee, belly: front('spine_01', waist, m.depth.waist * 0.2), navel: front('spine_02', waist, m.depth.waist * 0.2), breast: front('spine_03', chest, m.depth.chest * 0.2) }
  }
  /** how far ahead the middle of all weight is, with both hands on a thing of this mass at `at` */
  weight(b: Body, ankles: Record<Side, Vec3>, yaw: Record<Side, number>, at: Vec3, mass: number): number {
    const j = this.joints(b, ankles, yaw), p = [...j.all]
    for (const s of SIDES) {
      p[bone(`calf_${s}`)] = j.knee[s]
      p[bone(`foot_${s}`)] = ankles[s]
      p[bone(`hand_${s}`)] = at
      p[bone(`lowerarm_${s}`)] = j.shoulder[s].map((v, k) => (v + at[k]) / 2) as Vec3
    }
    const own = this.rig.measures.weight
    return (centreOfMass(this.rig, { ...j.world, position: p })[2] * own + at[2] * mass) / (own + mass)
  }
  /** how far ahead the back of a box has to be for this body to have room behind it: the box spans `wide` and from `low` to `high` */
  behind(b: Body, ankles: Record<Side, Vec3>, yaw: Record<Side, number>, x: number, wide: number, low: number, high: number): number {
    const { belly, navel, breast, knee, hip } = this.joints(b, ankles, yaw), m = this.rig.measures, g = m.girth
    let most = -Infinity
    const ball = (p: Vec3, r: number) => {
      const dx = Math.max(0, Math.abs(p[0] - x) - wide / 2), dy = Math.max(0, low - p[1], p[1] - high), left = r * r - dx * dx - dy * dy
      if (left > 0) most = Math.max(most, p[2] + Math.sqrt(left))
    }
    for (const s of SIDES)
      for (let i = 0; i <= 6; i++) {
        const u = i / 6, mixed = (a: Vec3, c: Vec3) => a.map((v, k) => mix(v, c[k], u)) as Vec3
        ball(mixed(ankles[s], knee[s]), mix(g.ankle, g.calf, Math.min(1, u * 2)) / TAU + ROOM)
        ball(mixed(knee[s], hip[s]), mix(g.lowerThigh, g.thigh, u) / TAU + ROOM)
        // the shoe
        if (low < 0.1) ball([ankles[s][0], Math.min(low + 0.04, ankles[s][1]), ankles[s][2] + this.shape.toe * u - 0.03], 0.055)
      }
    for (const [p, r] of [[belly, m.depth.waist * 0.42 + ROOM], [navel, m.depth.waist * 0.42 + ROOM], [breast, m.depth.chest * 0.4 + ROOM]] as [Vec3, number][]) ball(p, r)
    return most
  }
}

export interface Act { piece: Piece; at: Place; leg: number; shape: FootShape; hands: Body; rest: Body; rig: Rig; thing?: Thing; /** the foot that may step out first */ free?: Side; /** which hand takes something light */ hand?: Side }

/** A recorded piece done with our own feet and hands. */
export class Acting extends Playing {
  readonly thing?: Thing
  /** for somebody who stays down until told to rise */
  hold = false
  private readonly room: Room
  private readonly deep: number = 1
  private readonly extra: number = 0
  /** how far the hips stay back for both weights to be over the feet, metres */
  private readonly back: number = 0
  private readonly before: number
  private readonly kind: Piece['kind']
  private readonly slow: number = 1
  private readonly hand: Side
  private readonly free?: Side
  /** the way of the box in the frame of the piece: height and depth of its middle every so often */
  private readonly way?: { from: number; to: number; x: number; y: number[]; z: number[]; grip: number }
  private high = 0
  private off?: Vec3
  /** when the hands begin to go for the box, and when they are beside it */
  private readonly come: { begin: number; side: number } = { begin: 0, side: 0 }
  private readonly spot?: Vec3

  constructor(a: Act) {
    super(a.piece, a.at, a.leg, a.shape, a.hands, a.rest, a.piece.kind === 'pick' ? { from: a.piece.seconds - 0.7, long: 1 } : { from: a.piece.seconds - 0.4, long: 0.9 })
    this.kind = a.piece.kind
    this.thing = a.thing
    this.free = a.free
    this.hand = a.hand ?? 'r'
    this.room = new Room(a.rig, a.shape)
    const { piece } = this, steps = a.free && piece.stands[a.free].length > 1
    this.before = steps ? 1.02 : 0.05
    this.t = -this.before
    // calf and thigh meet before the hips are as low as those of the slim people who were recorded
    if (this.kind === 'crouch') this.deep = 0.8 - 0.3 * clamp((a.rig.measures.bmi - 24) / 12, 0, 1)
    if (this.kind === 'lift' && a.thing) {
      this.slow = 1 + 0.6 * smooth((a.thing.mass / a.rig.measures.weight - 0.04) / 0.2)
      const plan = this.plan(a.thing)
      this.deep = plan.deep
      this.extra = plan.extra
      this.back = plan.back
      this.way = plan.way
    }
    if (this.kind === 'pick' && a.thing) {
      const S = this.hand.toUpperCase(), tip = 0.075
      // it lies where the recorded hand went down to, a little ahead of the wrist
      this.spot = [this.leg * piece.at('wristX' + S, piece.low), a.thing.size[1] / 2, this.leg * piece.at('wristZ' + S, piece.low) + tip]
      // the standing knee gives until the arm has the last of the way
      const { along, out } = this.towards(0), off = this.pinched(along, out, this.room.palm, this.hand), wrist = this.spot.map((v, k) => v - off[k]) as Vec3, g = this.hand
      const lacks = (extra: number) => { const s = this.room.joints(this.bodyAt(piece.low, 1, extra), this.ankles(), { l: 0, r: 0 }).shoulder[g]; return Math.hypot(...s.map((v, k) => v - wrist[k])) - 0.94 * this.room.reach }
      let extra = 0
      while (extra < 0.5 && lacks(extra) > 0) extra += 0.01
      this.extra = extra
    }
    if (this.kind === 'lift' && a.thing) {
      // the hands are beside the box before they are as low as its top
      const high = (t: number) => (Math.min(piece.at('wristYL', t), piece.at('wristYR', t)) - Math.min(piece.at('wristYL', piece.low), piece.at('wristYR', piece.low))) * this.leg
      let side = piece.low - 0.12
      while (side > 0 && high(side) < a.thing.size[1] - this.way!.grip + 0.14) side -= 0.01
      this.come = { begin: Math.max(-0.4, side - 0.75), side: Math.max(side, 0.1) }
    }
    if (a.thing) this.carry()
  }
  get done() {
    return this.over
  }
  override get quiet() {
    return !this.way && super.quiet && !this.hold
  }

  override advance(dt: number) {
    const low = this.piece.low, u = smooth((this.t - low + 0.05) / 0.25)
    let rate = mix(1, 1 / this.slow, u * (1 - smooth((this.t - this.piece.seconds) / 0.2)))
    // down there the clock stops softly, where the body hardly moves anyway
    if (this.hold) rate *= clamp((low - this.t) / 0.12, 0, 1)
    this.t += dt * rate
    if (this.thing) this.carry()
  }

  /** the body of the recording at `t`, as deep as this person has to go, in the frame of the piece */
  private bodyAt(t: number, deep: number, extra: number, back = this.back): Body {
    const p = this.piece, L = this.leg, first = Math.max(0, t), v = (n: string) => p.at(n, first), more = (n: string, at: number) => p.at(n, at) - p.at(n, 0)
    const down = this.kind === 'pick' ? gentle((first - p.low + 0.75) / 0.65) * (1 - gentle((first - p.low - 0.04) / 0.65)) : clamp(more('height', first) / Math.min(-0.05, more('height', p.low)), 0, 1)
    // the hips go no lower than knees that hold a load let them, the trunk no further than those who bent it most
    const lowest = p.at('height', p.low), asked = lowest + more('height', p.low) * (deep - 1) - 0.6 * extra, sink = (this.kind === 'lift' ? Math.max(asked, Math.min(lowest, LOWEST)) : asked) - lowest
    const start = p.at('tilt', 0) + p.at('flex', 0), lean = more('tilt', p.low) + more('flex', p.low), add = clamp(MOST - start - lean, 0, lean * (deep - 1) + extra), less = (n: string) => p.at(n, 0) + more(n, first) * deep
    // a back bends by 74 degrees, the hips turn for the rest
    const flex = Math.min(add, Math.max(0, 74 * deg - p.at('flex', p.low)))
    return { x: less('x') * L, y: this.shape.ankle + v('height') * L + sink * L * down, z: less('z') * L - back * down, tilt: v('tilt') + (add - flex) * down, list: v('list'), turn: v('turn'), flex: v('flex') + flex * down, side: v('side'), twist: v('twist') }
  }
  private ankles(): Record<Side, Vec3> {
    const s = (q: Side): Vec3 => { const f = this.piece.stands[q].at(-1)!; return [f.x, this.shape.ankle, f.z] }
    return { l: s('l'), r: s('r') }
  }

  /** How deep, where the box stands and which way it goes up. */
  private plan(box: Thing) {
    const { piece, room, leg: L } = this, [w, h, d] = box.size, feet = this.ankles(), yaw = { l: piece.stands.l.at(-1)!.yaw, r: piece.stands.r.at(-1)!.yaw }, x = (feet.l.at(0)! + feet.r.at(0)!) / 2, low = piece.low
    const grip = Math.min(0.78 * h, 0.28), times = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
    // it stands ahead of the toes, also of those that still step; and hands and forearms need room between it and the knees
    const toes = Math.max(...SIDES.flatMap((s) => piece.stands[s].map((f) => f.z + this.shape.toe * Math.cos(f.yaw)))) + 0.02, arms = w + 0.2
    const spot = (deep: number, extra: number, back: number) => Math.max(toes, ...times(0, low, 8).map((t) => room.behind(this.bodyAt(t, deep, extra, back), feet, yaw, x, arms, 0, h + OVER))) + d / 2 + 0.012
    /** where the wrists are from the middle of the box: above the palm and a little behind it */
    const wristY = grip - h / 2 + 0.05, wristZ = -0.03, arm = 0.95 * room.reach, near = 0.56 * room.reach
    const lacks = (deep: number, extra: number) => {
      const z = spot(deep, extra, back) + wristZ, { shoulder } = room.joints(this.bodyAt(low, deep, extra, back), feet, yaw)
      return Math.max(...SIDES.map((s) => Math.hypot(shoulder[s][0] - x - (s === 'l' ? 1 : -1) * (w / 2 + 0.02), shoulder[s][1] - h / 2 - wristY, shoulder[s][2] - z))) - arm
    }
    let deep = 0.6, extra = 0, back = 0
    // the hips go back as the hands go ahead: found in turns
    const ball = Math.min(feet.l[2], feet.r[2]) + this.shape.ball
    for (let turn = 0; turn < 4; turn++) {
      for (deep = 0.6; deep < 1.2 && lacks(deep, 0) > 0; ) deep += 0.02
      for (extra = 0; extra < 1 && lacks(deep, extra) > 0; ) extra += 0.02
      const ahead = room.weight(this.bodyAt(low, deep, extra, back), feet, yaw, [x, h / 2, spot(deep, extra, back)], box.mass) - (ball - 0.015)
      back = clamp(back + 1.15 * ahead, 0, 0.22 * L)
    }
    // up to where the hands of somebody upright hold it before the belly, as fast as the recorded hands went up
    const rise = (t: number) => (piece.at('wristYL', t) + piece.at('wristYR', t)) / 2, top = Math.min(1.02, rise(piece.seconds) - 0.02)
    let to = low
    while (to < piece.seconds && rise(to) < rise(low) + 0.96 * (top - rise(low))) to += 0.01
    const from = low + 0.06, y0 = h / 2, y1 = Math.max(this.rest!.body.y - this.at.y + 0.1 * L + h / 2 - grip, h), z0 = spot(deep, extra, back), span = Math.max(to + 0.25, this.rest!.from + this.rest!.long) - from, m = 24, n = Math.ceil((m * span) / (to + 0.25 - from))
    const soft = (v: number[]) => v.map((_, i) => (v[Math.max(0, i - 1)] + 2 * v[i] + v[Math.min(n, i + 1)]) / 4), wide = (v: number[]) => v.map((_, i) => Math.max(...v.slice(Math.max(0, i - 1), i + 2)))
    // the body comes to rest while it holds the box, and leans back for it
    const c = Math.cos(this.at.heading), s = Math.sin(this.at.heading), e = this.rest!.body
    const ex = e.x - this.at.x, ez = e.z - this.at.z, stood: Record<string, number> = { x: ex * c - ez * s, z: ex * s + ez * c, y: e.y - this.at.y, tilt: e.tilt, flex: e.flex }
    const part = box.mass / (box.mass + room.weightOf)
    const bodies = times(from, from + span, n).map((t) => { const b = this.bodyAt(t, deep, extra, back), k = gentle((t - this.rest!.from) / this.rest!.long); for (const q of Object.keys(stood)) b[q] = mix(b[q], stood[q], k); return b }), y = times(from, from + span, n).map((t) => mix(y0, y1, gentle((t - from) / (to - from))))
    let z = y.map(() => z0), end = y1
    const leant: number[] = []
    // the body leaves room for the box and stretched arms take it along: each asks something of the other
    for (let pass = 0; pass < 3; pass++) {
      if (pass) bodies.forEach((b, i) => { const lean = part * clamp(z[i] - room.weight(b, feet, yaw, [x, y[i], z[i]], 0), 0, 0.45); b.z -= lean - (leant[i] ?? 0); leant[i] = lean })
      const need = bodies.map((b, i) => Math.max(0, room.behind(b, feet, yaw, x, w, y[i] - h / 2, y[i] + h / 2)) + d / 2 + 0.012)
      z = soft(soft(wide(need))).map((v, i) => mix(z0, Math.max(v, need[i]), gentle((i / m) * 3)))
      const heights = (b: Body, i: number) => {
        const { shoulder } = room.joints(b, feet, yaw)
        return (long: number) => SIDES.map((s) => shoulder[s][1] - wristY - Math.sqrt(Math.max(0, long * long - (shoulder[s][0] - x - (s === 'l' ? 1 : -1) * (w / 2 + 0.02)) ** 2 - (shoulder[s][2] - z[i] - wristZ) ** 2)))
      }
      const at = bodies.map((b, i) => { const of = heights(b, i); return { least: Math.max(...of(arm)), most: Math.min(...of(near)) } })
      // a belly or a deep box takes it further ahead: then it is held higher, with elbows that still bend
      end = Math.max(end, ...heights(bodies[n], n)(0.86 * room.reach))
      // not so near the shoulders that the elbows fold up
      const lifted = soft(wide(at.map((v) => v.least))), high = soft(at.map((v) => v.most))
      for (let i = 1; i <= n; i++) y[i] = Math.max(y0, Math.min(end, i === n ? end : high[i] + 0.4 * Math.max(0, end - high[i]) * gentle((i / m - 0.6) / 0.4), Math.max(y[i], mix(y0, lifted[i], smooth(i / 3)))))
    }
    return { deep, extra, back, way: { from, to: from + span, x, y: [y0, ...soft(y).slice(1)], z, grip } }
  }
  /** how much of the way up is done */
  private get up() {
    const { y } = this.way!
    return clamp((this.high - y[0]) / (y.at(-1)! - y[0]), 0, 1)
  }
  /** moves the thing to where it is now */
  private carry() {
    const o = this.at, thing = this.thing!
    if (this.way) {
      const q = this.way, n = q.z.length - 1, u = clamp((this.t - q.from) / (q.to - q.from), 0, 1) * n, i = Math.min(n - 1, Math.floor(u)), k = u - i
      const at = (v: number[]) => { const [a, b, c, e] = [i - 1, i, i + 1, i + 2].map((j) => v[clamp(j, 0, n)]); return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - e + k * (3 * (b - c) + e - a))) }
      const [X, Z] = put(o, q.x, at(q.z))
      this.high = at(q.y)
      thing.at = [X, o.y + this.high, Z]
      thing.yaw = o.heading
    } else if (this.spot && this.t <= this.piece.low) {
      const [X, Z] = put(o, this.spot[0], this.spot[2])
      thing.at = [X, o.y + this.spot[1], Z]
      thing.yaw = o.heading
    }
  }

  /** from the wrist to the middle of what is pinched, for a hand with its fingers along `d` and its back towards `u` */
  private pinched(d: Vec3, u: Vec3, palm: number, side: Side): Vec3 {
    const g = side === 'l' ? 1 : -1, w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], r = this.thing!.size[0] / 2
    return [0, 1, 2].map((k) => d[k] * PINCH.along * palm - u[k] * (PINCH.off * palm + r) + g * w[k] * PINCH.thumb * palm) as Vec3
  }
  /** Something light goes where the hand goes, from the moment it is taken. */
  follow(f: { world: World }, rig: Rig) {
    if (!this.spot || !this.thing || this.t <= this.piece.low) return
    const s = this.hand, h = handFrame(rig, s), to = this.pinched(h.d, h.u, h.palm, s), k = bone(`hand_${s}`), q = f.world.rotation[k], p = f.world.position[k]
    const on = rotate(q, to)
    const at = [p[0] + on[0], p[1] + on[1], p[2] + on[2]] as Vec3
    // what the hand was off as it closed goes away while it rises
    this.off ??= this.thing.at.map((v, c) => v - at[c]) as Vec3
    const left = 1 - gentle((this.t - this.piece.low) / 0.4)
    this.thing.at = at.map((v, c) => v + this.off![c] * left) as Vec3
    this.thing.at[1] = Math.max(this.thing.at[1], this.at.y + this.thing.size[1] / 2)
  }

  override look(): Look {
    const now = super.look(), { t, at: o, rest } = this
    if (this.deep !== 1 || this.extra || this.kind !== 'pick') {
      // as deep as it has to be; the rest at the end is not touched
      const b = this.bodyAt(t, this.deep, this.extra), [x, z] = put(o, b.x, b.z), mine: Body = { ...b, x, z, y: o.y + b.y, turn: o.heading + b.turn }
      for (const n of ['x', 'y', 'z', 'tilt', 'flex']) now.body[n] = mix(mine[n], rest!.body[n], now.still)
    }
    now.state = this.over ? 'stand' : 'crouch'
    // a step to the side is lifted, not pushed
    if (t < 0) for (const s of SIDES) if (!now.feet[s].stand) now.feet[s].goal.ankle[1] += 0.035 * Math.sin(Math.PI * clamp((t + (s === this.free ? 0.98 : 0.52)) / 0.38, 0, 1))
    if (this.way) this.holdBox(now)
    else if (this.spot) this.holdLight(now)
    return now
  }

  private holdBox(now: Look) {
    const q = this.way!, box = this.thing!, { low } = this.piece, t = this.t
    const { begin, side } = this.come, weight = gentle((t - begin) / (side - begin)), away = 0.07 * (1 - smooth((t - low + 0.2) / 0.17))
    const squat = clamp((80 * deg - this.piece.at('tilt', low) - this.piece.at('flex', low)) / (30 * deg), 0, 1)
    // they come down beside it as the recorded hands came
    const p = this.piece, soon = Math.min(low, Math.max(0, t) + 0.05), hand = (n: string, at: number) => (p.at(`wrist${n}L`, at) + p.at(`wrist${n}R`, at)) / 2, above = Math.max(0, hand('Y', soon) - hand('Y', low)) * this.leg, behind = Math.min(0, hand('Z', soon) - hand('Z', low)) * this.leg * smooth(above / 0.3 - 0.3)
    const [w, h] = box.size, right: Vec3 = [Math.cos(box.yaw), 0, -Math.sin(box.yaw)], ahead: Vec3 = [Math.sin(box.yaw), 0, Math.cos(box.yaw)]
    // the fingers point down where the arm hangs, and ahead where the elbow is bent
    const slope = mix(52, 34, this.up) * deg, along = ahead.map((v, k) => v * Math.cos(slope) - (k === 1 ? Math.sin(slope) : 0)) as Vec3
    now.hands = {}
    for (const s of SIDES) {
      const g = s === 'l' ? 1 : -1, out = right.map((v) => v * g) as Vec3
      const palm = [0, 1, 2].map((k) => box.at[k] + out[k] * (w / 2 + away) + (k === 1 ? q.grip - h / 2 + above : 0) + ahead[k] * behind) as Vec3
      now.hands[s] = { palm, out, along, weight, fist: -HANDS * weight, elbow: [0.45, 0.6, 0.7].map((v, k) => mix(mix(STOOP[k], SQUAT[k], squat), v, gentle(this.up * 1.6))) as Vec3 } satisfies Hold
    }
    now.load = { at: box.at, mass: box.mass, share: smooth((t - low + 0.02) / 0.14) }
  }

  /** how a hand goes to something on the floor: the way of its fingers and of its back, for somebody who faces `heading` */
  private towards(heading: number): { along: Vec3; out: Vec3 } {
    const g = this.hand === 'l' ? 1 : -1, c = Math.cos(heading), s = Math.sin(heading)
    return { along: [0.66 * s, -0.751, 0.66 * c], out: [g * c, 0, -g * s] }
  }
  private holdLight(now: Look) {
    const { low } = this.piece, t = this.t, o = this.at, s = this.hand
    // the arm leaves the recorded way only to close the last of it
    const weight = gentle((t - low + 0.55) / 0.5) * (1 - gentle((t - low) / 0.6)), [X, Z] = put(o, this.spot![0], this.spot![2])
    const { along, out } = this.towards(o.heading), palm = this.room.palm
    // where the palm is when the thing lies between thumb and fingers, which come at it along their own way
    const off = this.pinched(along, out, palm, s), short = 0.11 * (1 - smooth((t - low + 0.32) / 0.3)), at = [X, o.y + this.spot![1], Z].map((v, k) => v - along[k] * short)
    const on = at.map((v, k) => v - off[k] + along[k] * 0.62 * palm - out[k] * 0.36 * palm) as Vec3, held = smooth((t - low) / 0.6)
    now.hands = { [s]: { palm: on, out, along, weight, fist: weight > 0 && t < low ? mix(-0.25, PINCH.fist, smooth((t - low + 0.08) / 0.08)) * weight : PINCH.fist, elbow: [0.4, 0.3, 0.8] } }
    // the thing needs room between hand and thigh
    now.body[`${s}.abd`] += 9 * deg * held
  }
}
