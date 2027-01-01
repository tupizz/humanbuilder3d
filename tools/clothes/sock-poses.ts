/** Identical inputs for the eight-view inspection and the photographs. */
import { copied } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { moves } from '../../src/motion/analyse.ts'
import { createRig } from '../../src/motion/solver.ts'
import { createPerson, limits, type Person } from '../../src/person/person.ts'
import type { Measures } from '../../src/person/targets.ts'
import type { Sample } from './poses.ts'

const max = limits(30, 0)
export const wearers = [
  ...[7, 76, 498, 5, 23, 3, 13].map(seed => createPerson(seed)),
  createPerson(7, { sex: 1, age: 78, height: 1.70, fat: 0.24, muscle: 18 }),
  createPerson(78, { sex: 1, age: 35, height: 2, fat: 0.10, muscle: 18 }),
  createPerson(77, { sex: 0, age: 30, height: 1.40, fat: max.fat[1], muscle: max.muscle[1] }),
]

export function sockPoses(person: Person, measures: Measures, quick = false) {
  const result: Sample[] = []
  const start = () => moves(createRig(measures), person)
  const sample = (m: ReturnType<typeof start>, name: string, frame: number) => {
    const { pose, world } = m.current
    // Centre the stride and put the lower foot back on the studio floor.
    const foot = Math.min(...['foot_l', 'foot_r'].map(j => world.position[bone(j)][1]))
    result.push({ name, frame, pose: { ...copied(pose), translation: [0, pose.translation[1] - foot + measures.rest![bone('foot_l')][1], 0] } })
  }
  for (const name of ['stop', 'walk', 'run', 'up', 'down', 'half', 'full'] as const) {
    if (quick && name !== 'walk' && name !== 'full') continue
    const m = start(), squat = name === 'half' || name === 'full'
    m.command(name === 'up' || name === 'down' ? { action: 'stairs', direction: name, count: 10 }
      : squat ? { action: 'crouch', depth: name === 'full' ? 1 : 0.5 } : { action: name })
    for (let i = 1; i <= 180; i++) {
      m.advance(1 / 60)
      // In the regression, check opposite strides and both depths of the bend.
      const take = quick ? (squat ? i === 60 || i === 120 : i === 126 || i === 162)
        : name === 'stop' ? i === 180 : squat ? i <= 120 && i % 10 === 0 : i > 108 && i % 6 === 0
      if (take) sample(m, name, i)
    }
  }
  if (!quick) {
    const m = start()
    m.advance(1 / 60)
    for (const name of ['lift', 'put']) {
      const wish = name === 'lift' ? m.asks('lift', { size: [0.30, 0.24, 0.24], mass: 4, at: [0, 0, 0], yaw: 0, roll: 0 }) : m.putDown()
      for (let i = 1; i <= 600 && (wish.state === 'thinks' || wish.state === 'goes'); i++) {
        m.advance(1 / 60)
        if (i % 10 === 0) sample(m, name, i)
      }
      if (wish.state !== 'done') throw new Error(name + ': ' + (wish.error ?? wish.state))
    }
  }
  return result
}
