/** One whole person of the life tab, posed between two ticks of the engine. */
import type { Pose } from '../../body/pose.ts'
import type { Sight } from '../../head/gaze.ts'
import type { Frame } from '../../motion/mover.ts'
import type { Built } from '../person/builder.ts'
import { figure as whole, type Figure as Whole } from '../person/figure.ts'
import { createPresence } from '../person/presence.ts'

export interface Figure extends Pick<Whole, 'object' | 'learn' | 'wear' | 'dispose'> {
  /** the pose between two ticks, `share` of the way from the first to the second; `sight` is in the frame the person moves in */
  pose(before: Frame, now: Frame, share: number, delta: number, sight: Sight): void
}

export function figure(built: Built): Figure {
  const between: Pose = { rotations: [], translation: [0, 0, 0] }, shown = whole(built), presence = createPresence()
  presence.meet(built.person, built.whole, shown)
  return {
    object: shown.object, learn: shown.learn, wear: shown.wear, dispose: shown.dispose,
    pose(before, now, share, delta, sight) {
      const a = before.pose, b = now.pose
      b.rotations.forEach((q, i) => {
        const p = a.rotations[i], out = (between.rotations[i] ??= [0, 0, 0, 1])
        const same = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0 ? -1 : 1
        let size = 0
        for (let k = 0; k < 4; k++) size += (out[k] = p[k] * same * (1 - share) + q[k] * share) ** 2
        for (let k = 0; k < 4; k++) out[k] /= Math.sqrt(size)
      })
      for (let k = 0; k < 3; k++) between.translation[k] = a.translation[k] * (1 - share) + b.translation[k] * share
      // each shape is a whole breath in, and the person was made half way
      const breath = (before.breath * (1 - share) + now.breath * share) / 2
      presence.show(between, delta, sight, { belly: breath, ribs: breath })
    },
  }
}
