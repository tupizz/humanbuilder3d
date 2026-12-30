import { bone } from '../../body/skeleton.ts'
import { mix } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { Frame } from '../mover.ts'
import type { ArmGoal, Rig } from '../solver.ts'
import { SIDES, smooth, TAU, type Side } from './legs.ts'

/** the belly lies ahead of the line from hips to chest, and the seat a little behind it, metres */
const BELLY = 0.045, SEAT = -0.012
/** how fast an arm makes room, 1/s, how much harder it goes than what it lacks asks for, how fast it comes back, and how far it goes at most, radians.
 *  It lacks room for a moment of each stride only: going for just that, a runner's arms took five seconds to find their way past the belly.
 *  Somebody who stands or turns on the spot has time: `CALM` */
const QUICK = 16, CALM = 3, KEEN = 4, BACK = 0.03, MOST = 0.7
/** room between arm and body at which it begins to give way, metres */
const EARLY = 0.02
/** how much of its way out an arm turns about itself, which carries a bent forearm along */
export const TURNS = 1.2

/**
 * Keeps forearms and hands out of the trunk and the thighs, without a jerk.
 * The trunk is a stack of ellipses, wider than deep: as a tube of its own depth it let a hand 6 cm into the hip.
 */
export class Clearance {
  private readonly rig: Rig
  readonly out: Record<Side, number> = { l: 0, r: 0 }
  private readonly pace: Record<Side, number> = { l: 0, r: 0 }
  constructor(rig: Rig) {
    this.rig = rig
  }
  free(arm: ArmGoal, side: Side): ArmGoal {
    const by = this.out[side]
    return { ...arm, abd: (arm.abd ?? 0) + by, rot: (arm.rot ?? 0) - by * TURNS }
  }
  /** Takes the way out off an arm that was written down as it was posed, now and `dt` earlier, or it would be given twice. */
  off(side: Side, body: Record<string, number>, was: Record<string, number>, dt: number) {
    for (const [b, out] of [[body, this.out[side]], [was, this.out[side] - this.pace[side] * dt]] as const) (b[`${side}.abd`] -= out), (b[`${side}.rot`] += out * TURNS)
  }
  /** Looks at a posed body and moves the arms out as far as they need to go, over the next ticks. */
  watch({ world }: { world: Frame['world'] }, dt: number, speed: number) {
    if (dt <= 0) return
    const hurry = smooth(speed / 0.8), quick = mix(CALM, QUICK, hurry), keen = mix(1, KEEN, hurry)
    for (const side of SIDES) {
      const a = quick * quick * (keen * this.needs(world, side) - 2 * (this.pace[side] / quick))
      this.pace[side] = Math.max(0, this.pace[side] + a * dt)
      this.out[side] = Math.min(MOST, this.out[side] * Math.exp(-BACK * dt) + this.pace[side] * dt)
    }
  }
  /** Goes on from where another one is, whose way out is in the arms of `body` already, now and `dt` earlier, with a `share` of what this one had. */
  take(from: Clearance, share: number, body: Record<string, number>, was: Record<string, number>, dt: number) {
    for (const side of SIDES) {
      const by = from.out[side], pace = from.pace[side]
      this.out[side] = this.out[side] * share + by
      this.pace[side] = this.pace[side] * share + pace
      for (const [b, out] of [[body, by], [was, by - pace * dt]] as const) (b[`${side}.abd`] -= out), (b[`${side}.rot`] += out * TURNS)
    }
  }
  /** Leaves its way out to another one, whose own is in the arms of `there`; without one it dies away with whatever else `body` did. */
  give(to: Clearance | undefined, body: Record<string, number>, was: Record<string, number>, there: Record<string, number>, dt: number) {
    for (const side of SIDES) {
      const by = this.out[side], pace = this.pace[side]
      for (const [b, out] of [[body, by], [was, by - pace * dt], [there, to ? by - to.out[side] : 0]] as const) (b[`${side}.abd`] += out), (b[`${side}.rot`] -= out * TURNS)
      if (to) (to.out[side] = by), (to.pace[side] = pace)
      this.out[side] = this.pace[side] = 0
    }
  }
  /** how much further out an arm has to be, radians */
  private needs(world: Frame['world'], side: Side): number {
    const m = this.rig.measures, at = (n: string) => world.position[bone(n)], sign = side === 'l' ? 1 : -1
    const shoulder = at(`upperarm_${side}`), elbow = at(`lowerarm_${side}`), wrist = at(`hand_${side}`), knuckle = at(`middle_01_${side}`), tip = knuckle.map((v, k) => v + 0.4 * (v - wrist[k])) as Vec3
    const thighs = SIDES.map((s) => [at(`thigh_${s}`), at(`calf_${s}`)]), low = at('pelvis'), high = at('spine_03'), wide = thighs[0][0].map((v, k) => v - thighs[1][0][k])
    let by = 0
    for (let i = 1; i <= 12; i++) {
      const u = i / 4, p = [0, 1, 2].map((k) => (u <= 1 ? mix(elbow[k], wrist[k], u) : u <= 2 ? mix(wrist[k], knuckle[k], u - 1) : mix(knuckle[k], tip[k], u - 2))), thick = (u <= 1 ? mix(m.girth.forearm, m.girth.wrist, u) : m.girth.wrist) / TAU + EARLY
      let deep = this.beyond(p, low, high, wide, sign, thick, (t) => {
        const [x, z, c] = t < 0 ? [m.breadth.hip, m.depth.buttock, SEAT] : t < 0.5 ? [mix(m.breadth.hip, m.breadth.waist, 2 * t), mix(m.depth.buttock, m.depth.waist, 2 * t), mix(SEAT, BELLY, 2 * t)] : [mix(m.breadth.waist, m.breadth.chest, 2 * t - 1), mix(m.depth.waist, m.depth.chest, 2 * t - 1), BELLY]
        return [x / 2, z / 2, c]
      }, -0.3)
      for (const [from, to] of thighs) deep = Math.max(deep, this.beyond(p, from, to, wide, sign, thick, (t) => { const r = mix(m.girth.thigh, m.girth.lowerThigh, t) / TAU; return [r, r, 0.01] }, 0.05))
      if (deep > 0) by = Math.max(by, deep / (Math.max(0.2, shoulder[1] - p[1]) + TURNS * Math.hypot(p[0] - elbow[0], p[2] - elbow[2])))
    }
    return by
  }
  /** How far `p` has to go to its own side to leave a limb or the trunk from `a` to `b`, metres; `shape` tells half its width, half its depth and how far ahead of the line its middle is. */
  private beyond(p: readonly number[], a: Vec3, b: Vec3, wide: readonly number[], sign: number, thick: number, shape: (t: number) => number[], from: number): number {
    const d = b.map((v, k) => v - a[k]), t = d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / d.reduce((s, v) => s + v * v, 0)
    if (t < from || t > 1) return 0
    const n = Math.hypot(wide[0], wide[2]) || 1, x = wide[0] / n, z = wide[2] / n, q = p.map((v, k) => v - a[k] - d[k] * t), [X, Z, middle] = shape(t)
    // square to the limb and to the way out: before the trunk, and above a thigh that is lifted
    const front = [-z * d[1], z * d[0] - x * d[2], x * d[1]], long = Math.hypot(...front) * Math.sign(d[1] || 1), across = (q[0] * x + q[2] * z) * sign
    const ahead = (front.reduce((s, v, k) => s + v * q[k], 0) / long - middle) / (Z + thick)
    return Math.abs(ahead) >= 1 ? 0 : (X + thick) * Math.sqrt(1 - ahead * ahead) - across
  }
}
