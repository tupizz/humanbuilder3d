import { bone } from '../../body/skeleton.ts'
import { clamp, mix } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { Frame } from '../mover.ts'
import type { ArmGoal, Rig } from '../solver.ts'
import { SIDES, TAU, type Side } from './legs.ts'

/** Keeps forearms and hands out of the trunk and the thighs of bodies unlike the measured ones, without a jerk. */
export class Clearance {
  private readonly rig: Rig
  readonly out: Record<Side, number> = { l: 0, r: 0 }
  constructor(rig: Rig) {
    this.rig = rig
  }
  free(arm: ArmGoal, side: Side): ArmGoal {
    const by = this.out[side]
    return { ...arm, abd: (arm.abd ?? 0) + by, rot: (arm.rot ?? 0) - by * 1.2 }
  }
  /** Lifts an arm that went in by as much as it takes; true if the pose has to be solved again. */
  lift(posed: { world: Frame['world'] }, sides: readonly Side[] = SIDES): boolean {
    const m = this.rig.measures, at = (n: string) => posed.world.position[bone(n)]
    const r = (girth: number) => girth / TAU
    let again = false
    for (const side of sides) {
      const shoulder = at(`upperarm_${side}`), elbow = at(`lowerarm_${side}`), wrist = at(`hand_${side}`), tip = at(`middle_01_${side}`)
      let by = 0
      const limbs: [Vec3, Vec3, number][] = [[at('pelvis'), at('spine_03'), Math.min(m.depth.waist, m.breadth.waist) / 2], ...SIDES.map((s): [Vec3, Vec3, number] => [at(`thigh_${s}`), at(`calf_${s}`), r(m.girth.lowerThigh)])]
      for (const [a, b, thick] of limbs)
        for (let i = 0; i <= 8; i++) {
          const u = i / 4, p = [0, 1, 2].map((k) => (u <= 1 ? mix(elbow[k], wrist[k], u) : mix(wrist[k], tip[k], u - 1)))
          const d = [0, 1, 2].map((k) => b[k] - a[k]), t = clamp(d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / d.reduce((s, v) => s + v * v, 0), 0, 1)
          const deep = thick + r(m.girth.wrist) + 0.004 - Math.hypot(...p.map((v, k) => v - a[k] - d[k] * t))
          if (deep > 0.001) by = Math.max(by, deep / Math.max(0.2, shoulder[1] - p[1]))
        }
      if (by > 0 && this.out[side] < 0.7) (this.out[side] = Math.min(0.7, this.out[side] + by)), (again = true)
    }
    return again
  }
  /** back slowly, so that the arm does not flap once a stride */
  rest(dt: number) {
    for (const side of SIDES) this.out[side] *= Math.exp(-0.5 * dt)
  }
}
