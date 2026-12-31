/** What people do besides going from place to place: crouch, lift and pick up. Fetched when somebody first does it. */
import { LIMITS, localRotations, type Angles, type Arm } from '../../body/joints.ts'
import { forward, type Pose } from '../../body/pose.ts'
import { axisAngle, inverse, mul, rotate, rx, rz, type Quat } from '../../body/quat.ts'
import { bone, BONES } from '../../body/skeleton.ts'
import { clamp, mix } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { FootShape } from '../feet.ts'
import type { FootGoal, Rig, Solved } from '../solver.ts'
import type { Worn } from '../worn.ts'
import { SET, Acting, TooWide, type Act, type Thing } from './acting.ts'
import { heavy } from './clasp.ts'
import type { Work } from './work.ts'
import { borne, LIFTS, type Lifts } from './load.ts'
import { Handed, longest, lowest, span, type Grasp } from './handed.ts'
import { clasped, draped, handFrame, PALM, turnOf, wristAngles } from './hand.ts'
import type { Gait } from './gait.ts'
import { Laden, stays } from './laden.ts'
import { depths, Shouldered } from './shoulder.ts'
import { deg, SIDES, smooth, wrap, type Side } from './legs.ts'
import { ARM, Piece, pin, put, settle, type Body, type Hold, type Library, type Lying, type Place, type Recorded, type Stand } from './piece.ts'
import { squatLeg } from './squat.ts'

/** from one turn to another by the short way, all of it at `share` 1 */
function turned(from: Quat, to: Quat, share: number): Quat {
  const [x, y, z, w] = mul(to, inverse(from)), s = Math.hypot(x, y, z), side = w < 0 ? -1 : 1
  return s < 1e-9 ? from : mul(axisAngle([(side * x) / s, (side * y) / s, (side * z) / s], 2 * share * Math.atan2(s, Math.abs(w))), from)
}

function limited(from: Quat, to: Quat, limit: number, threshold: number): Quat {
  const dot = Math.abs(from[0] * to[0] + from[1] * to[1] + from[2] * to[2] + from[3] * to[3])
  return dot < threshold ? turned(from, to, limit / (2 * Math.acos(dot))) : to
}

/** what turns the hand on the arm */
const WRIST = ['pronation', 'wrist', 'deviation'] as const
/** the longest box that goes onto a shoulder, in arms: longer, one hand cannot stay on it */
const ON_SHOULDER = 0.8
/** And the shortest, centimetres. With one of 11 to 20 the elbow below it goes over to the other side of the arm in some people, and the hand sprang by 10 to 30 cm in one tick: not repaired yet.
 *  From 25 on nobody's did. */
const SHORTEST = 25
/** how often the wrist is placed again for the way the hand really turned */
const ROUNDS = 4
const drapedBones = (side: Side) => BONES.flatMap((name, i) => /^(index|middle|ring|pinky)_0/.test(name) && name.endsWith('_' + side) ? [i] : [])
const GRIPPING = BONES.flatMap((name, i) => /^(thumb|index|middle|ring|pinky)_0/.test(name) ? [i] : [])
const DRAPED = { l: drapedBones('l'), r: drapedBones('r') }

/** Who does it, and how they stand as they begin. */
export interface Doer { age: number; odd: number; calm: number; lead: number; prints: Record<Side, Stand>; heading: number; level: number; walk: Gait; ease: { body: Body; feet: Record<Side, Stand>; free: Side }; body: Body; leg: number; shape: FootShape; worn?: Worn; lifts: Lifts }

/** hands that far behind the middle of a heavy box, of its depth, are as good as any: whoever gets them there has it like this, others as near to it as they can */
const MIDDLE = -1 / 6 - 1e-6

export class Doing {
  private readonly rig: Rig
  private readonly thumbs: Record<Side, { last?: number; dt: number }> = { l: { dt: 0 }, r: { dt: 0 } }
  /** which of the two ways to tell one direction of the upper arm is in use */
  private readonly halfTurn: Record<Side, number> = { l: 0, r: 0 }
  constructor(rig: Rig) {
    this.rig = rig
  }

  /** One of these recordings done by this person, the first that brings both hands to `thing`, or an error that says how wide or how heavy a box may be: whichever comes first,
   *  the answer is the same. */
  *ready(names: Library['names'], from: Recorded[], who: Doer, thing?: Thing, up?: Side, depth = 1): Work<Acting> {
    const wide = thing?.size[0] ?? 0, m = this.rig.measures
    if (thing) this.lifts(thing, who.lifts, up)
    const under = !!thing && heavy(thing.mass, m.weight), acting = (r: Recorded) => { const a = this.act(names, r, who, thing, up, depth); a.under = under; return { a, act: new Acting(a) } }
    if (!thing || from[0].kind !== 'lift') { const { a, act } = acting(from[0]); return yield* act.ready(a) }
    const all: { a: Act; act: Acting }[] = [], can: { a: Act; act: Acting; place: number }[] = []
    for (const r of from) {
      const one = acting(r)
      all.push(one)
      const place = yield* one.act.grasps(thing, under)
      if (place !== undefined) can.push({ ...one, place })
      // the rest is not needed
      if (place !== undefined && place >= MIDDLE) break
    }
    can.sort((a, b) => Math.min(MIDDLE, b.place) - Math.min(MIDDLE, a.place))
    const high = !can.length ? undefined : yield* stays(this.rig, who.shape, thing, who.ease.body, who.walk)
    for (const { a, act, place } of can) {
      a.place = place
      a.stays = high
      try { return yield* act.ready(a) } catch (e) { if (!(e instanceof TooWide)) throw e }
    }
    let widest = 10
    for (const { act } of [...all, ...from.slice(all.length).map(acting)]) widest = yield* act.widest(thing, under, widest)
    // however narrow it were: what no arm goes round is how far it reaches ahead
    if (widest <= 10 && wide > 0.1) {
      let deepest = 10
      for (const { act } of all) deepest = yield* act.deepestBox(thing, under, deepest)
      throw new TooWide(`a box ${Math.round(thing.size[2] * 100)} cm deep is too deep for these arms: up to ${deepest} cm they can hold`)
    }
    throw new TooWide(`a box ${Math.round(wide * 100)} cm wide is too wide for these arms: up to ${Math.min(widest, Math.floor(wide * 100) - 1)} cm they can hold`)
  }

  /** Throws when a box is not for a shoulder: both hands have to go round it beside the head, and at the end its middle has to be between what the shoulder has of it and the palm. */
  fits(thing: Thing) {
    const { joints: { shoulder, elbow, wrist }, girth } = this.rig.measures, [wide, , deep] = thing.size.map((v) => Math.round(v * 1000) / 10), long = (a: Vec3, b: Vec3) => Math.hypot(...a.map((v, k) => v - b[k])), arm = long(shoulder, elbow) + long(elbow, wrist), longest = Math.floor(ON_SHOULDER * arm * 100)
    if (wide > longest) throw new TooWide(`a box ${Math.round(wide)} cm long is too long for this shoulder: up to ${longest} cm`)
    if (wide < SHORTEST) throw new TooWide(`a box ${Math.floor(wide)} cm long is too short for this shoulder: from ${SHORTEST} cm`)
    const [least, most] = depths(Math.abs(shoulder[0]), girth.neck, arm).map((v, k) => (k ? Math.floor(v * 100 + 1e-6) : Math.ceil(v * 100 - 1e-6)))
    if (deep < least) throw new TooWide(`a box ${Math.round(deep)} cm deep is too narrow for this shoulder: from ${least} cm`)
    if (deep > most) throw new TooWide(`a box ${Math.round(deep)} cm deep is too wide for this shoulder: up to ${most} cm`)
  }
  /** From before the belly to that shoulder, as after a lift with the recording it was taken up by. */
  *raises(names: Library['names'], by: Recorded, who: Doer, thing: Thing, up: Side): Work<Acting> {
    const a = this.lifted(names, by, who, thing, up)
    a.raised = true
    a.stays = yield* stays(this.rig, who.shape, thing, who.ease.body, who.walk)
    return yield* new Acting(a).ready(a)
  }
  /** somebody with a box they lifted, on the feet they have now */
  private lifted(names: Library['names'], by: Recorded, who: Doer, thing: Thing, up?: Side): Act {
    const a = this.act(names, by, who, thing, up, 1, true)
    a.carried = true
    a.under = heavy(thing.mass, this.rig.measures.weight)
    a.place = thing.place?.[0]
    return a
  }
  /** Something light taken with one hand, or an error that says how heavy or how wide it may be. */
  *picks(names: Library['names'], from: Recorded, who: Doer, thing: Thing, hand: Side): Work<Acting> {
    this.holds(thing)
    const a = this.act(names, from, who, thing, undefined, 1, false, hand)
    return yield* new Acting(a).ready(a)
  }
  /** Throws when a box is too heavy to lift, or too long for the shoulder: what is known without working anything out. */
  lifts(thing: Thing, lifts: Lifts, up?: Side) {
    borne(thing.mass, this.rig.measures.weight, lifts, false)
    if (up) this.fits(thing)
  }
  /** Throws when something is not for one hand. */
  holds(thing: Thing) {
    const wide = Math.min(thing.size[0], thing.size[2]), long = Math.max(thing.size[1], thing.size[0] + thing.size[2] - wide), widest = Math.floor(100 * span(this.rig))
    borne(thing.mass, this.rig.measures.weight, LIFTS, true)
    if (100 * wide > widest + 1e-6) throw new TooWide(`a thing ${Math.round(100 * wide)} cm wide is too wide for this hand: up to ${widest} cm`)
    if (long > longest + 1e-9) throw new TooWide(`a thing ${Math.round(100 * long)} cm long is too long for one hand: up to ${Math.round(100 * longest)} cm`)
    if (!thing.round && thing.size[1] < lowest(this.rig) - 1e-9) throw new TooWide(`a thing ${Math.round(1000 * thing.size[1]) / 10} cm high is too flat for one hand: from ${Math.ceil(100 * lowest(this.rig))} cm on`)
  }
  /** The same backwards: it goes from the hand to the floor. */
  *lays(names: Library['names'], by: Recorded, who: Doer, thing: Thing, hand: Side): Work<Acting> {
    const a = this.act(names, by, who, thing, undefined, 1, true, hand)
    return yield* new Acting(a).ready(a)
  }

  /** The lift backwards: `thing` goes from the hands to the floor by the recording it was taken up by, which has room for it. */
  *lowers(names: Library['names'], by: Recorded, who: Doer, thing: Thing, carried: boolean, up?: Side): Work<Acting> {
    const a = this.lifted(names, by, who, thing, up)
    a.carried = carried
    a.stays = yield* stays(this.rig, who.shape, thing, who.ease.body, who.walk)
    return yield* new Acting(a).ready(a)
  }

  /** One recorded act for this person, from where they stand. What it takes hold of now lies where it will be taken. */
  private act(names: Library['names'], r: Recorded, who: Doer, thing?: Thing, up?: Side, depth = 1, down = false, one?: Side): Act {
    const { kind } = r, piece = new Piece(names, r, who.leg, kind === 'pick' && one === 'l', 1), { prints, heading, ease: e } = who, { free, body: b } = e, { l, r: right } = piece.stands
    // a box is taken straight ahead, also by somebody who had theirs a little to the side
    if (kind !== 'pick') piece.calm(['x', 'list', 'turn', 'side', 'twist', 'roll', 'face'], kind === 'lift' ? 0.15 : 0.5)
    // the middle of the recorded feet comes to the middle of these: of the last ones for what is played backwards, for whoever was recorded went a step ahead
    const first = kind === 'pick' && down ? -1 : 0, [a, c] = [l.at(first)!, right.at(first)!], at: Place = { x: 0, y: who.level, z: 0, heading }, [x, z] = put(at, (a.x + c.x) / 2, (a.z + c.z) / 2)
    at.x = (prints.l.x + prints.r.x) / 2 - x
    at.z = (prints.l.z + prints.r.z) / 2 - z
    // whoever sets a box down does it from where their feet are
    const fixed = kind !== 'lift' || down
    if (fixed) {
      // nobody shifts their feet to crouch: those of the two who were recorded only stood wider
      if (kind === 'pick') settle(piece, e.feet, down)
      // what is played backwards begins at the last footprints and ends at the first
      for (const s of SIDES) pin(piece.stands[s].at(first)!, prints[s], at)
    } else {
      // the feet go as far apart as the recorded ones, by two small steps
      for (const s of SIDES) {
        const to = piece.stands[s][0], from = { ...to }, leaves = SET[s === free ? 'first' : 'second']
        pin(from, prints[s], at)
        piece.stands[s] = [{ ...from, from: -9, to: leaves }, { ...to, from: leaves + SET.long }]
      }
    }
    const ends = { l: piece.stands.l.at(-1)!, r: piece.stands.r.at(-1)! }, mx = (ends.l.x + ends.r.x) / 2, mz = (ends.l.z + ends.r.z) / 2
    // on both feet the weight is in the middle; back in the own stance it is where this person has it
    const own = fixed, [px, pz] = put(at, mx + (own ? b.x - (e.feet.l.x + e.feet.r.x) / 2 : 0), mz + b.z - (e.feet.l.z + e.feet.r.z) / 2)
    const rest = { ...b, x: px, z: pz, y: b.y + at.y, turn: b.turn + heading, face: b.face + heading, ...(own ? {} : { list: 0, side: 0 }) }
    return { age: who.age, odd: who.odd, calm: who.calm, lead: who.lead, piece, by: r, at, leg: who.leg, shape: who.shape, hands: who.body, rest, rig: this.rig, thing, up, down, depth, worn: who.worn, free: own ? undefined : free, hand: one }
  }

  /** Somebody goes off with the box that is in their hands: `hips` where the middle of their hip joints is now. */
  carries(...[thing, shape, hips, heading, rest, walk, moved]: [Thing, FootShape, Vec3, number, Body, Gait, number]): Laden {
    return new Laden(this.rig, shape, thing, hips, heading, rest, walk, moved)
  }

  /** The same with the box on a shoulder. */
  shoulders(thing: Thing, lies: Lying, pose: Pick<Solved, 'world'>): Shouldered {
    return new Shouldered(this.rig, thing, lies, pose)
  }

  /** Or with something in one hand, `off` how far aside of the own weight. */
  hands(thing: Thing, grasp: Grasp, rest: Body, off: number, heading: number, held: number): Handed {
    return new Handed(this.rig, thing, grasp, rest, off, heading, held)
  }

  /** Legs that bend deeper than the solver of the engine can. */
  legs(solved: Solved, position: Vec3, pelvis: Quat, goals: Record<Side, FootGoal>, before: Angles): Solved {
    const angles = { ...solved.angles }
    for (const s of SIDES) angles[s] = { ...angles[s], leg: squatLeg(this.rig, position, pelvis, s, goals[s], before[s]?.leg?.rot) }
    const pose = { translation: solved.pose.translation, rotations: localRotations(this.rig.measures, angles) }
    return { angles, pose, world: forward(this.rig.rest, pose) }
  }

  /** Where the wrist is and how the hand is turned for its palm to lie on something. */
  private wristOf(hold: Hold, side: Side): { at: Vec3; turn: Quat } {
    const h = handFrame(this.rig, side), turn = turnOf(h, hold.along, hold.out), on = rotate(turn, [0, 1, 2].map((k) => h.d[k] * 0.62 * h.palm - h.u[k] * PALM * h.palm) as Vec3)
    return { at: [0, 1, 2].map((k) => hold.palm[k] - on[k]) as Vec3, turn }
  }

  /** While the knee straightens, contact can move from one phalanx to the next
   * in a tick. Once the feet take over, leave from the last actual bend. */
  easeFingers(solved: Solved, previous: Pose, dt: number, leaving: Pose | undefined, elapsed: number, hands?: Partial<Record<Side, Hold>>): Solved {
    const release = smooth(elapsed / 0.2)
    if (leaving && release === 1) return solved
    const { pose } = solved, limit = 270 * deg * dt, threshold = Math.cos(limit / 2)
    let changed = false
    // When picking up a small object only the free hand rests on a knee.
    for (const side of SIDES) if (leaving || hands?.[side]?.over) for (const k of DRAPED[side]) {
      const from = previous.rotations[k], goal = pose.rotations[k]
      const to = leaving ? turned(leaving.rotations[k], goal, release) : goal
      const turn = limited(from, to, limit, threshold)
      if (turn === goal) continue
      pose.rotations[k] = turn
      changed = true
    }
    return changed ? { ...solved, world: forward(this.rig.rest, pose) } : solved
  }
  /** Brings the palms to what they hold: the elbow from two bones, back and down, then forearm and wrist until the palm lies as asked. */
  grip(solved: Solved, holds: Partial<Record<Side, Hold>>, previous: Pose, dt: number): Solved {
    const { rig } = this, m = rig.measures, dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    const angles: Angles = { ...solved.angles }, translation = solved.pose.translation, chest = solved.world.rotation[bone('spine_03')], wide = rotate(chest, [1, 0, 0])
    // from shoulder to shoulder: the front of the chest looks at the floor, or behind, when somebody is bent double
    const ahead: Vec3 = [-wide[2], 0, wide[0]]
    const fingers: ReturnType<typeof draped>[number][] = [], shares: number[] = []
    for (const side of SIDES) {
      const hold = holds[side], L = LIMITS.arm
      if (!hold) continue
      if (hold.shut) for (const f of hold.shut.fingers) fingers.push(f), shares.push(hold.shut.share)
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
      // a wrist at the end of its way turns the hand less than asked: the palm stays where it was asked, and off by as much as fingers or edge would go in
      for (let round = 0; round < ROUNDS; round++) {
        let target = at
        // the shoulder gives way as the arm rises, so the target is corrected by what is missed
        for (let pass = 0; pass < 5; pass++) {
          const s = world.position[bone(`upperarm_${side}`)], reach = upper + fore, away = sub(at, s), long = Math.hypot(...away) / reach
          // an arm is never pulled quite straight: near its end it gives a little, one with something in its hand nearer to it
          const has = hold.box || hold.shut, soft = hold.box ? 0.97 : has ? 0.98 : 0.94, left = hold.box ? 0.025 : has ? 0.017 : 0.05, give = long > soft ? (soft + left * (1 - Math.exp((soft - long) / left))) / long : 1, aim = s.map((v, k) => v + away[k] * give) as Vec3
          if (!pass) target = aim
          // How far an arm stretches for a box that is out of its reach is settled, and only its way is corrected: to make up for two millimetres
          // the elbow shot from 12 degrees to 4 on its way to a box, and back in the next tick.
          const to = sub(target, s), far = Math.min(mix(Math.hypot(...to), Math.hypot(...sub(aim, s)), hold.box ? smooth((long - soft) / 0.1) : 0), 0.9995 * reach), u = to.map((v) => v / Math.hypot(...to)) as Vec3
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
        if (round === ROUNDS - 1) break
        angles[side] = { ...solved.angles[side], arm: full }
        const h = handFrame(rig, side), q = forward(rig.rest, { rotations: localRotations(m, angles), translation }).rotation[bone(`hand_${side}`)], tip = dot(rotate(q, h.d), hold.out), edge = dot(rotate(q, [h.d[1] * h.u[2] - h.d[2] * h.u[1], h.d[2] * h.u[0] - h.d[0] * h.u[2], h.d[0] * h.u[1] - h.d[1] * h.u[0]]), hold.out)
        const off = h.palm * (Math.max(0, -tip) * 1.1 + Math.abs(edge) * 0.4)
        const on = rotate(q, [0, 1, 2].map((k) => h.d[k] * 0.62 * h.palm - h.u[k] * PALM * h.palm) as Vec3), next = (hold.over ? asked.map((v, k) => v + hold.out[k] * off) : hold.palm.map((v, k) => v - on[k] + hold.out[k] * off)) as Vec3
        if (Math.hypot(...sub(next, at)) < 1e-3) break
        at = next
      }
      if (hold.over) {
        // the fingers find what they lie on from where the hand will be, also while it is still on its way
        angles[side] = { ...solved.angles[side], arm: full }
        const { position, rotation } = forward(rig.rest, { rotations: localRotations(m, angles), translation }), lies = draped(rig, side, position[bone(`hand_${side}`)], rotation[bone(`hand_${side}`)], hold.over)
        for (const f of lies) fingers.push(f), shares.push(smooth(hold.weight / 0.75))
      }
      if (hold.box) {
        angles[side] = { ...solved.angles[side], arm: full }
        const { position, rotation } = forward(rig.rest, { rotations: localRotations(m, angles), translation })
        const shape = hold.shape, thumb = this.thumbs[side]
        thumb.dt = dt
        if (shape) thumb.last = undefined
        const grip = clasped(rig, side, position[bone(`hand_${side}`)], rotation[bone(`hand_${side}`)], hold.box, { shape, thumb: hold.box.size[0] > upper + fore ? thumb : undefined })
        for (const f of grip) fingers.push(f), shares.push(shape ? 1 : smooth(hold.weight / 0.5))
      }
      // a hand comes off what it lies on before the arm goes its way: hanging, it would drag the palm down into it
      const share = hold.over ? 1 - (1 - hold.weight) ** 2 : hold.weight
      angles[side] = { ...solved.angles[side], arm: Object.fromEntries(ARM.map((n) => [n, mix(before[n] ?? 0, full[n] ?? 0, n === 'fist' ? 1 : share)])) as Arm }
      if (hold.round) {
        const arm = angles[side]!.arm!, by = 4 * share * (1 - share)
        arm.elbow = within(arm.elbow! + by * hold.round[0], L.elbow)
        arm.abd = within(arm.abd! + by * hold.round[1], L.abd)
        arm.flex = within(arm.flex! + by * hold.round[2], L.flex)
      }
      if (hold.over && hold.weight < 1) {
        // and before it turns with the forearm, or the fingers dip into it
        const arm = angles[side]!.arm!, { rotation } = forward(rig.rest, { rotations: localRotations(m, angles), translation }), own = rotation[bone(`hand_${side}`)]
        // turned part of the way and only then told in angles: with the forearm gone, those of the whole way pass half a turn, and the wrist sprang from one end of its way to the other
        const part = wristAngles(side, rotation[bone(`lowerarm_${side}`)], turned(own, turn, smooth(hold.weight / 0.75)))
        for (const n of WRIST) arm[n] = within(part[n], L[n])
      }
    }
    const pose = { translation, rotations: localRotations(m, angles) }
    fingers.forEach(([name, turn], i) => (pose.rotations[bone(name)] = mul(pose.rotations[bone(name)], turn(shares[i]))))
    if (holds.l?.box || holds.r?.box) {
      // As the box turns in the hands, a different joint may take the load.
      const limit = 295 * deg * dt, threshold = Math.cos(limit / 2)
      for (const k of GRIPPING) pose.rotations[k] = limited(previous.rotations[k], pose.rotations[k], limit, threshold)
    }
    return { angles, pose, world: forward(rig.rest, pose) }
  }
}
