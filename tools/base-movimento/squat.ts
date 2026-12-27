/**
 * The leg of somebody deep down. The solver of the engine turns the thigh until the foot points where it should, which
 * works for a leg that hangs; with the thigh level that turn swings the shin sideways, and the leg ran into its limits,
 * 14 cm off its footprint. Here knee, hip and turn come from the triangle of the leg, and the turn is searched.
 */
import { LIMITS, type Leg } from '../../src/body/joints.ts'
import { inverse, mul, rotate, rx, ry, rz, type Quat } from '../../src/body/quat.ts'
import { bone } from '../../src/body/skeleton.ts'
import { legChain, type FootGoal, type Rig } from '../../src/motion/solver.ts'
import { clamp } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { deg } from '../../src/motion/real/legs.ts'

const within = (v: number, [a, b]: readonly [number, number]) => clamp(v, a * deg, b * deg)
const over = (v: number, [a, b]: readonly [number, number]) => Math.max(0, a * deg - v, v - b * deg)

/** `before` is the turn of the thigh a moment ago: of two ways to stand the nearer one. */
export function squatLeg(rig: Rig, pelvisAt: Vec3, pelvis: Quat, side: 'l' | 'r', goal: FootGoal, before?: number): Leg {
  const sign = side === 'l' ? 1 : -1, r = rig.rest, L = LIMITS.leg, still: Quat = [0, 0, 0, 1], wanted = mul(ry(goal.yaw), rx(-goal.pitch))
  const thigh = r[bone(`thigh_${side}`)], hip = rotate(pelvis, thigh.map((v, k) => v - r[bone('pelvis')][k]) as Vec3), to = rotate(inverse(pelvis), goal.ankle.map((v, k) => v - pelvisAt[k] - hip[k]) as Vec3)
  // from hip to ankle in the frame of the thigh, for a bend of the knee
  const from = (knee: number) => { const zero = legChain(rig, r[bone('pelvis')], still, side, { knee }).ankle; return zero.map((v, k) => v - thigh[k]) as Vec3 }
  let lo = 0, hi = L.knee[1] * deg
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (Math.hypot(...from(mid)) > Math.hypot(...to)) lo = mid
    else hi = mid
  }
  const knee = (lo + hi) / 2, hang = from(knee)
  const legOf = (rot: number): { leg: Leg; cost: number } => {
    const v = rotate(ry(-sign * rot), hang), flat = Math.hypot(v[0], v[1]), a = Math.asin(clamp(to[0] / flat, -1, 1)) - Math.atan2(v[0], -v[1]), w = rotate(rz(a), v)
    const flex = Math.atan2(to[2], -to[1]) - Math.atan2(w[2], -w[1]), leg: Leg = { rot, abd: sign * a, flex: Math.atan2(Math.sin(flex), Math.cos(flex)), knee, toes: goal.toes ?? 0 }
    // the ankle bends and tilts; what heading is left over is the fault of the thigh
    const upper = mul(pelvis, rx(-leg.flex!), rz(a), ry(-sign * rot)), shin = mul(upper, rx(knee - rig.restKnee)), q = mul(inverse(shin), wanted), [x, y, z, k] = q
    const dorsi = -Math.atan2(-2 * (y * z - x * k), 1 - 2 * (x * x + y * y)), inversion = -sign * Math.atan2(-2 * (x * y - z * k), 1 - 2 * (y * y + z * z))
    leg.dorsi = within(dorsi, L.dorsi)
    leg.inversion = within(inversion, L.inversion)
    const e = mul(inverse(mul(rx(-dorsi), rz(-sign * inversion))), q), off = 2 * Math.asin(clamp(Math.hypot(e[0], e[1], e[2]), 0, 1))
    return { leg, cost: off + 3 * (over(leg.abd!, L.abd) + over(leg.flex!, L.flex) + over(inversion, L.inversion)) + (before === undefined ? 0 : 0.02 * Math.abs(rot - before)) }
  }
  let best = before ?? 0, least = Infinity
  for (let k = L.rot[0]; k <= L.rot[1]; k += 5) { const c = legOf(k * deg).cost; if (c < least) (least = c), (best = k * deg) }
  for (let step = 2.5 * deg; step > 0.01 * deg; step /= 2) for (const k of [best - step, best + step]) if (Math.abs(k) <= 45 * deg) { const c = legOf(k).cost; if (c < least) (least = c), (best = k) }
  const { leg } = legOf(best)
  return { ...leg, abd: within(leg.abd!, L.abd), flex: within(leg.flex!, L.flex) }
}
