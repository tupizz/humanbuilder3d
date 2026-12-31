import { grounded, POSES } from '../../src/body/poses.ts'
import type { Pose } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { record } from '../../src/motion/analyse.ts'
import { createRig } from '../../src/motion/solver.ts'
import type { Person } from '../../src/person/person.ts'
import type { Measures } from '../../src/person/targets.ts'

export interface Sample { name: string; frame: number; pose: Pose }
export const fps = 12
/** One second in steady motion, plus the descent and bottom of a full squat and a controlled arm lift. */
export function poses(person: Person, measures: Measures, rate = fps): Sample[] {
  const result: Sample[] = []
  for (const action of ['stop', 'walk', 'run', 'crouch', 'stairs'] as const) {
    const command = action === 'stairs' ? { action, direction: 'up' as const } : action === 'crouch' ? { action, depth: 1 } : { action }
    const film = record(createRig(measures), person, [{ at: 0, command }], 4, rate)
    const hip = (i: number) => film[i].frame.world.position[bone('pelvis')][1]
    const end = action === 'crouch' ? film.reduce((a, _, i) => hip(i) < hip(a) ? i : a, 0) : 3 * rate
    const start = action === 'stop' ? end : action === 'crouch' ? 0 : end - rate + 1
    for (let i = start; i <= end; i++) {
      const { pose } = film[i].frame
      result.push({ name: action, frame: i, pose: { ...pose, translation: [0, pose.translation[1], 0] } })
    }
  }
  for (let i = 1; i <= rate; i++) {
    const arm = { abd: Math.PI * (7 + 158 * i / rate) / 180, rot: -Math.PI * i / (4 * rate), elbow: 0.15 }
    result.push({ name: 'raise', frame: i, pose: grounded(measures, { l: { arm }, r: { arm } }) })
  }
  return result
}

/** A turn and a 34 degree nod, identical to the close views in the studio. */
export function collarPoses(measures: Measures): Sample[] {
  return Array.from({ length: fps + 1 }, (_, frame) => {
    const lean = frame / fps
    const pose = grounded(measures, { ...POSES.stand, neck: { flex: 0.35 * lean, twist: 0.28 }, head: { flex: 0.25 * lean, twist: 0.31 } })
    return { name: 'nod', frame, pose }
  })
}
