/** The poses that clothes learn from: somebody who walks off, walks and stands again. */
import type { Pose } from '../body/pose.ts'
import { Mover, type Command } from '../motion/mover.ts'
import { createRig } from '../motion/solver.ts'
import type { Person } from '../person/person.ts'
import type { Measures } from '../person/targets.ts'

const RATE = 30, EVERY = 5
const DAY: [seconds: number, command: Command][] = [[1, { action: 'stop' }], [5, { action: 'walk' }], [2, { action: 'stop' }]]

export function usual(measures: Measures, person: Person, day = DAY): Pose[] {
  const mover = new Mover(createRig(measures), person), poses: Pose[] = []
  for (const [seconds, command] of day) {
    mover.command(command)
    for (let i = 0; i < seconds * RATE; i++) {
      const { pose } = mover.advance(1 / RATE)
      if (i % EVERY === 0) poses.push(pose)
    }
  }
  return poses
}
