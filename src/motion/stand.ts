/** Small steps of somebody who stays where they are: on the spot while turning, or the free foot finding a new place. */
import { clamp } from '../person/person.ts'
import type { Ask } from './ask.ts'
import { planted, type FootShape } from './feet.ts'
import type { FootGoal } from './solver.ts'

const deg = Math.PI / 180
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** speed and acceleration are zero at both ends */
const ease = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

/** the free foot moves again when its place differs by this much */
export const FREE_STEP = { time: 0.42, apart: 0.03, turned: 8 * deg }

export interface Print { x: number; y: number; z: number; yaw: number }

/** The foot `u` of the way from one footprint to the next: the heel leaves first, the sole lands flat. */
export function smallStep(foot: FootShape, from: Print, to: Print, left: FootGoal, u: number): FootGoal {
  const go = ease((u - 0.1) / 0.85)
  const far = Math.hypot(to.x - from.x, to.z - from.z)
  const heel = -12 * deg * ease(u / 0.24) * (1 - ease((u - 0.3) / 0.5))
  const height = (0.03 + 0.01 * clamp(far / 0.2, 0, 1)) * ease((u - 0.08) / 0.4) * (1 - ease((u - 0.48) / 0.52))
  const goal = planted(foot, from.x + (to.x - from.x) * go, from.y + (to.y - from.y) * go, from.z + (to.z - from.z) * go, from.yaw + wrap(to.yaw - from.yaw) * go, heel)
  goal.ankle[1] += height
  // whatever the foot was doing when it left dies away early
  const flat = planted(foot, from.x, from.y, from.z, from.yaw, 0)
  const rest = 1 - ease(u / 0.5)
  for (const k of [0, 1, 2] as const) goal.ankle[k] += (left.ankle[k] - flat.ankle[k]) * rest
  goal.pitch += left.pitch * rest
  goal.toes = (goal.toes ?? 0) + (left.toes ?? 0) * rest
  return goal
}

/** Height of the chest over the breath: in for 40 % of it, out for 50 %, then a pause. From -1, where every breath ends, to 1 at depth 1. */
export function breathing({ phase, depth }: NonNullable<Ask['breath']>): number {
  const u = phase - Math.floor(phase)
  return depth * (u < 0.4 ? 1 - Math.cos((Math.PI * u) / 0.4) : u < 0.9 ? 1 + Math.cos((Math.PI * (u - 0.4)) / 0.5) : 0) - 1
}
