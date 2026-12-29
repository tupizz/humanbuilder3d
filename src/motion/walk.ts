/**
 * Steady walking as a function of time, for views that only want somebody walking: somebody kept
 * walking for that rig, started from a settled gait.
 */
import type { Angles } from '../body/joints.ts'
import { clamp, type Person } from '../person/person.ts'
import { shared } from './files.ts'
import type { Frame as MoverFrame } from './mover.ts'
import { move, type Moving, type Shared } from './moves.ts'
import type { Rig } from './solver.ts'
import { traits } from './traits.ts'

export const SPEED_RANGE = [0.5, 1.9] as const

export interface Gait {
  speed: number
  /** two steps: metres and seconds */
  stride: number
  period: number
}

/** Step length and rhythm follow leg length and speed, then age and build. */
export function gait(person: Person, rig: Rig, speed: number): Gait {
  const t = traits(person, rig.measures)
  const froude = Math.max(speed, 0.45) / Math.sqrt(9.81 * t.leg)
  const step = 1.26 * t.leg * froude ** 0.6 * t.stepScale
  const period = 2 * clamp(step / Math.max(speed, 0.45), 0.34, 0.85)
  return { speed, stride: speed * period, period }
}

export interface Frame extends MoverFrame {
  /** how far the person has gone */
  travelled: number
}

const running = new WeakMap<Rig, { mover: Moving; phase: number }>()

/** The curves of walking come first: `await from.bring('walk')`. */
export function walk(rig: Rig, person: Person, speed: number, time: number, previous?: Angles, from: Shared = shared()): Frame {
  if (!from.known) throw new Error("The curves of walking are not here yet: await bring('walk') first.")
  const g = gait(person, rig, speed)
  const phase = time / g.period
  let kept = running.get(rig)
  if (!previous || !kept) {
    const mover = move(rig, person, from)
    mover.command({ action: 'walk', speed })
    for (let i = 0; i < 240; i++) mover.advance(1 / 60)
    // on to the asked moment of the stride
    const wanted = ((phase % 1) + 1) % 1
    for (let i = 0; i < 400; i++) {
      const before = mover.current.phase.l
      const frame = mover.advance(g.period / 200)
      const passed = (((wanted - before) % 1) + 1) % 1
      if (passed <= (((frame.phase.l - before) % 1) + 1) % 1) break
    }
    kept = { mover, phase }
    running.set(rig, kept)
  }
  const step = clamp((phase - kept.phase) * g.period, 0, 0.1)
  kept.phase = phase
  kept.mover.command({ action: 'walk', speed })
  const frame = step > 0 ? kept.mover.advance(step) : kept.mover.current
  return { ...frame, travelled: frame.pose.translation[2] }
}
