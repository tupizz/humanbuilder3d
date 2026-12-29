/** What a leg gives, whoever moves it. */
import { rotate } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { clamp } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { Frame } from '../mover.ts'
import type { FootGoal } from '../solver.ts'

export const G = 9.81, deg = Math.PI / 180, TAU = Math.PI * 2
export type Side = 'l' | 'r'
export const SIDES = ['l', 'r'] as const
export const other = (s: Side): Side => (s === 'l' ? 'r' : 'l')
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const smooth = (t: number) => ((t = clamp(t, 0, 1)), t * t * (3 - 2 * t))
/** starts and ends without a push */
/** `v` as it is up to `from`, and never past `to` however large it grows */
export const within = (v: number, from: number, to: number) => (Math.abs(v) < from ? v : Math.sign(v) * (from + (to - from) * Math.tanh((Math.abs(v) - from) / (to - from))))
export const gentle = (t: number) => ((t = clamp(t, 0, 1)), t * t * t * (10 + t * (6 * t - 15)))

export interface Spring { x: number; v: number }
/** Critically damped, solved exactly: any size of tick is stable and the speed never jumps. */
export function follow(s: Spring, to: number, omega: number, dt: number): number {
  const e = s.x - to, k = s.v + omega * e, fade = Math.exp(-omega * dt)
  s.x = to + (e + k * dt) * fade
  s.v = (s.v - omega * k * dt) * fade
  return s.x
}

/** From where a leg gives, and how much is left of it then, shares of its length: one that stands, and one that swings through the air of a run and keeps a knee. */
const PLANTED = [0.992, 0.0072]
export const SWUNG = [0.95, 0.035]
/** How long a leg lets itself be pulled: it never comes quite straight, and gets there without a corner. */
export const stretch = (d: number, L: number, [from, over] = PLANTED) => {
  const soft = from * L, room = over * L
  return d < soft ? d : soft + room * (1 - Math.exp(-(d - soft) / room))
}

/** How far a hip has to come down for its ankle to be `far` away. */
export const lower = (ankle: Vec3, hip: Vec3, far: number) => {
  const flat = Math.hypot(ankle[0] - hip[0], ankle[2] - hip[2]), high = hip[1] - ankle[1]
  return Math.max(0, high - Math.sqrt(Math.max(0.2, far * far - flat * flat)))
}

/** How much further its toes point down than asked: a shin that leans more than the ankle bends lifts the heel. */
export const heelLift = (world: Frame['world'], side: 'l' | 'r', goal: FootGoal) => goal.pitch - Math.asin(clamp(rotate(world.rotation[bone(`foot_${side}`)], [0, 0, 1])[1], -1, 1))
