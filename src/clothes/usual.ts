/** The poses that clothes learn from: somebody who walks off, walks and stands again. */
import type { Pose } from '../body/pose.ts'
import type { Command } from '../motion/mover.ts'
import { move, type Shared } from '../motion/moves.ts'
import { createRig } from '../motion/solver.ts'
import type { Person } from '../person/person.ts'
import type { Measures } from '../person/targets.ts'

const RATE = 30, EVERY = 5
const DAY: [seconds: number, command: Command][] = [[1, { action: 'stop' }], [5, { action: 'walk' }], [2, { action: 'stop' }]]

/** The curves of walking come first: `await from.bring('walk')`. */
export function usual(measures: Measures, person: Person, from: Shared, day = DAY): Pose[] {
  if (!from.known) throw new Error("The curves of walking are not here yet: await bring('walk') first.")
  const mover = move(createRig(measures), person, from), poses: Pose[] = []
  for (const [seconds, command] of day) {
    mover.command(command)
    for (let i = 0; i < seconds * RATE; i++) {
      const { pose } = mover.advance(1 / RATE)
      if (i % EVERY === 0) poses.push(pose)
    }
  }
  return poses
}
