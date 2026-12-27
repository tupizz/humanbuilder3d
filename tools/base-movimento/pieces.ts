/** What people do besides going from place to place: crouch, lift and pick up. It rests on the walking people of src/motion/real. */
import { LIMITS, localRotations, type Angles, type Arm } from '../../src/body/joints.ts'
import { forward } from '../../src/body/pose.ts'
import { axisAngle, between, inverse, mul, rotate, rx, rz, type Quat } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import type { Command } from '../../src/motion/mover.ts'
import { deg, SIDES, wrap, type Side } from '../../src/motion/real/legs.ts'
import { People as Walking } from '../../src/motion/real/people.ts'
import { ARM, Piece, put, type Hold, type Look, type Place } from '../../src/motion/real/piece.ts'
import type { FootGoal, Solved } from '../../src/motion/solver.ts'
import { clamp, mix } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import type { PreviewMesh } from '../preview/raster.ts'
import { Acting, type Thing } from './acts.ts'
import { handFrame, wristAngles } from './hand.ts'
import { squatLeg } from './squat.ts'

/** the skin of the palm from the bones of the hand, share of the palm's length */
const PALM = 0.36

export class People extends Walking {
  /** which of the two ways to tell one direction of the upper arm is in use */
  private readonly halfTurn: Record<Side, number> = { l: 0, r: 0 }
  override command(c: Command) {
    const acting = this.source instanceof Acting ? this.source : undefined
    if (c.action === 'stop' && acting) return void (acting.hold = false)
    if (c.action === 'crouch' && this.standing) {
      this.waiting = false
      const down = this.prepare('crouch')
      down.hold = true
      this.act()
    } else if (acting?.hold && c.action !== 'stop') (acting.hold = false), (this.waiting = false), this.later.push(c)
    else super.command(c)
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

  protected override legs(solved: Solved, position: Vec3, pelvis: Quat, goals: Record<Side, FootGoal>): Solved {
    if (!(this.source instanceof Acting)) return solved
    const angles = { ...solved.angles }
    for (const s of SIDES) angles[s] = { ...angles[s], leg: squatLeg(this.rig, position, pelvis, s, goals[s], this.frame.angles[s]?.leg?.rot) }
    const pose = { translation: solved.pose.translation, rotations: localRotations(this.rig.measures, angles) }
    return { angles, pose, world: forward(this.rig.rest, pose) }
  }
  protected override hands(solved: Solved, look: Look): Solved {
    return look.hands ? this.grip(solved, look.hands) : solved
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
}
