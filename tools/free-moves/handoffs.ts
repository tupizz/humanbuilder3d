/** node tools/free-moves/handoffs.ts
 * Interruptions through Mind at 60 Hz. Angles in degrees, distances in metres. */
import { copied, forward } from '../../src/body/pose.ts'
import { bone, BONES } from '../../src/body/skeleton.ts'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { deg, wrap } from '../../src/motion/real/legs.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson, type Person } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { angle, digits } from './transitions.ts'

export const people = [
  ...Array.from({ length: 16 }, (_, i) => createPerson(i + 1)), createPerson(104),
  createPerson(17, { sex: 0, age: 26, height: 1.50 }), createPerson(18, { sex: 1, age: 26, height: 2.05 }),
]
export const front: Vec3 = [0.5, 1.4, 3]
export type Order = 'point' | 'crouch' | 'turn' | 'walk'
export function handoff(person: Person, order: Order, change: number) {
  const m = measure(person), mind = new Mind(person, m, {}, here), rest = m.rest as Vec3[]
  switch (order) {
    case 'point': mind.do('point', { to: [-0.6, 1.5, 3] }); break
    case 'crouch': mind.do('crouch', {}); break
    case 'turn': mind.do('turn', { to: Math.PI }); break
    case 'walk': mind.do('walk', { to: [0, 0, -3] }); break
  }
  function tick(i: number) {
    if (i === change) {
      if (order === 'point') mind.do('talk', {})
      else if (order === 'crouch') mind.do('walk', {})
      else mind.do('point', { to: front })
    }
    mind.tick()
  }
  return { mind, rest, tick }
}

/** Frame zero is the first tick of the new order. Include the step into it. */
export function fingerPeak(mind: Mind, advance = () => mind.tick()) {
  // Mind reuses its interpolation buffer.
  let last = copied(mind.pose(1).pose), jump = 0, finger = '', frame = 0
  for (let i = 0; i < 180; i++) {
    advance()
    const now = copied(mind.pose(1).pose)
    for (const k of digits) {
      const by = angle(last.rotations[k], now.rotations[k])
      if (!Number.isFinite(by)) throw new Error(`Invalid rotation of ${BONES[k]} at tick ${i}`)
      if (by > jump) { jump = by; finger = BONES[k]; frame = i }
    }
    last = now
  }
  return { jump, finger, frame }
}

export function fingers(p: Person, order: 'point' | 'crouch', change: number) {
  const { mind, tick, rest } = handoff(p, order, change)
  let i = 0
  while (i < change) tick(i++)
  const start = forward(rest, mind.pose(1).pose).position
  const { jump, finger, frame } = fingerPeak(mind, () => tick(i++))
  return { seed: p.seed, order, change, jump, finger, frame: change + frame, speed: mind.speed,
    wrist: start[bone('hand_r')][1] / p.height, pelvis: start[bone('pelvis')][1] / p.height }
}

export function diversion(p: Person, order: 'turn' | 'walk', change: number) {
  const { mind, tick, rest } = handoff(p, order, change)
  for (let i = 0; i < change; i++) tick(i)
  const error = () => Math.abs(wrap(mind.facing - Math.atan2(front[0] - mind.at[0], front[2] - mind.at[2]))) / deg
  const start = error()
  let peak = start, frame = change
  for (let i = change; i < change + 240; i++) {
    tick(i)
    const by = error()
    if (by > peak) { peak = by; frame = i }
  }
  const { position } = forward(rest, mind.pose(1).pose)
  return { seed: p.seed, order, change, start, extra: peak - start, frame,
    wrist: Math.max(position[bone('hand_l')][1], position[bone('hand_r')][1]) / p.height }
}

export function turns(p: Person) {
  return (['turn', 'walk'] as const).flatMap(order => [24, 36, 45].map(change => diversion(p, order, change)))
}

if (import.meta.main) {
  for (const p of people) {
    console.log(JSON.stringify([fingers(p, 'point', 110), fingers(p, 'crouch', 94), fingers(p, 'crouch', 150), ...turns(p)]))
  }
}
