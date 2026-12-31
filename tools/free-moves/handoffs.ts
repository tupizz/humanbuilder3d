/** node tools/free-moves/handoffs.ts [--matrix [seed]]
 * Interruptions through Mind at 60 Hz. Angles in degrees, distances in metres. */
import { copied, forward } from '../../src/body/pose.ts'
import { bone, BONES } from '../../src/body/skeleton.ts'
import type { Job } from '../../src/human/act.ts'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { deg, wrap } from '../../src/motion/real/legs.ts'
import { measure } from '../../src/person/measure.ts'
import { createPerson, type Person } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { angle, box, digits } from './transitions.ts'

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

const origins = ['crouch', 'squat', 'lift', 'take', 'put', 'one', 'both', 'wave', 'talk', 'point', 'walk', 'run'] as const
const destinations = ['stop', 'walk', 'run', 'turn', 'crouch', 'wave', 'talk', 'point'] as const
type Origin = typeof origins[number]
const tin = { size: [0.08, 0.12, 0.08], mass: 1 } as const

function wait(mind: Mind, ticks: number) {
  for (let i = 0; i < ticks; i++) mind.tick()
}

function duration(mind: Mind, job: Job) {
  let ticks = 0
  while (job.status === 'running' && ticks < 900) { mind.tick(); ticks++ }
  if (job.status !== 'done') throw job.error ?? new Error(`${job.action} did not finish for seed ${mind.person.seed}`)
  return ticks
}

// Mind has no separate squat or lift command. Interrupt a full squat on
// the way back up, and use the two-handed take for the engine's lift.
function begin(mind: Mind, from: Origin) {
  const pick = () => mind.do('take', { thing: tin, to: 'hand' })
  const lift = () => mind.do('take', { thing: box, to: 'belly' })
  switch (from) {
    case 'squat':
      mind.do('crouch', { depth: 1 })
      wait(mind, 130)
      return mind.do('stop', {})
    case 'lift': return lift()
    case 'take': return pick()
    case 'put':
    case 'one':
    case 'both':
      duration(mind, from === 'one' ? pick() : lift())
      if (!mind.has) throw new Error('Missing load before ' + from)
      return from === 'put' ? mind.do('put', {}) : mind.do('walk', {})
    case 'point': return mind.do('point', { to: [-0.6, 1.5, 3] })
    default: return mind.do(from, {})
  }
}

/** Use the actual duration for finite actions. Continuous orders have a
 * three-second window, except for the two reported crouches and the first wave. */
function changes(mind: Mind, from: Origin) {
  if (from === 'crouch') return [60, 130]
  if (from === 'wave') return [84, 156]
  if (from === 'lift' || from === 'take' || from === 'put' || from === 'squat') {
    const ticks = duration(mind, begin(mind, from))
    return [Math.floor(ticks / 2), Math.floor(ticks * 0.9)]
  }
  return [90, 165]
}

export function* matrix(seed: number) {
  const p = createPerson(seed), m = measure(p), start = () => new Mind(p, m, {}, here)
  for (const from of origins) {
    const times = changes(start(), from)
    for (const to of destinations) for (const [i, change] of times.entries()) {
      const mind = start(), first = begin(mind, from)
      wait(mind, change)
      if (first.status !== 'running') throw first.error ?? new Error(`${from} ended before tick ${change}`)
      const row = { from, to, seed, phase: i ? 'late' : 'middle', change, state: mind.doing, loaded: !!mind.has }
      const job = to === 'turn' ? mind.do('turn', { to: Math.PI / 2 }) :
        to === 'point' ? mind.do('point', { to: [0.5, 1.4, mind.at[2] + 3] }) : mind.do(to, {})
      // A refusal leaves the old order running. It cannot count as a smooth switch.
      if (job.error) yield { ...row, refused: job.error.message }
      else {
        const peak = fingerPeak(mind)
        if (job.error) throw job.error
        yield { ...row, ...peak }
      }
    }
  }
}

if (import.meta.main && process.argv[2] === '--matrix') {
  const seeds = process.argv[3] ? [Number(process.argv[3])] : [2, 3, 8, 13, 34]
  for (const seed of seeds) for (const row of matrix(seed)) console.log(JSON.stringify(row))
} else if (import.meta.main) {
  for (const p of people) {
    console.log(JSON.stringify([fingers(p, 'point', 110), fingers(p, 'crouch', 94), fingers(p, 'crouch', 150), ...turns(p)]))
  }
}
