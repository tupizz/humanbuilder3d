/**
 * Where the joints of the average person are in every tick of every scenario, as the page moves them, against a record of it. Places are compared
 * and not bytes: another Node, or the same sum added in another order, rounds the last digit otherwise, and that says nothing about the movement.
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { rotate } from '../body/quat.ts'
import { bone, BONES } from '../body/skeleton.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import type { Vec3 } from '../person/vec.ts'
import { moves } from './analyse.ts'
import type { Frame } from './mover.ts'
import { PEOPLE, SCENARIOS, type Scenario, type ScenarioName } from './scenarios.ts'
import { createRig } from './solver.ts'

/** Where the body is: the joints whose places show how it stands. */
export const POINTS = ['pelvis', 'spine_03', 'head', ...(['l', 'r'] as const).flatMap((s) => ['lowerarm', 'hand', 'middle_03', 'pinky_03', 'calf', 'foot', 'ball'].map((n) => `${n}_${s}`))]
/** How every bone is turned against the one it hangs on, as the ends of two arrows of `ARROW` metres fixed to it: no place tells the turn of a bone that nothing hangs on, such as a fingertip, the toes or the head. */
export const LABELS = [...POINTS, ...BONES.flatMap((n) => [`${n}, arrow along x`, `${n}, arrow along y`])]
const ARROW = 0.1
/** Metres: the record is as fine as `STEP`, and a place may be `NEAR` from it. Rounding moves no point of the eight scenes by more than 6e-13 m: Node 22 against 26, and the last digit of every sine, cosine, arc and exponential thrown up or down. */
export const STEP = 0.0002, NEAR = 0.0005

/** the places of `LABELS` in every tick, metres */
export function places(name: ScenarioName, advance: (mover: ReturnType<typeof moves>) => Frame): Float64Array[] {
  const { script, seconds }: Scenario = SCENARIOS[name], person = createPerson(1, PEOPLE.average), mover = moves(createRig(measure(person)), person), at = POINTS.map((n) => bone(n))
  let next = 0
  return Array.from({ length: seconds * 60 }, (_, i) => {
    while (next < script.length && script[next].at <= i / 60 + 1e-9) mover.command(script[next++].command)
    const { world: { position }, pose: { rotations } } = advance(mover)
    return Float64Array.from([...at.flatMap((k) => position[k]), ...rotations.flatMap((turn) => [...rotate(turn, [ARROW, 0, 0]), ...rotate(turn, [0, ARROW, 0])])])
  })
}

/** Steps of `STEP`, each less what the two before it lead to expect: small numbers, that pack well. */
export function pack(ticks: readonly Float64Array[]): string {
  const wide = ticks[0].length, steps = ticks.map((t) => Array.from(t, (v) => Math.round(v / STEP))), out = new Int32Array(ticks.length * wide)
  steps.forEach((t, i) => t.forEach((v, k) => (out[k * ticks.length + i] = v - 2 * (steps[i - 1]?.[k] ?? 0) + (steps[i - 2]?.[k] ?? 0))))
  return deflateRawSync(Buffer.from(out.buffer), { level: 9 }).toString('base64')
}
export function unpack(text: string): Float64Array[] {
  const raw = inflateRawSync(Buffer.from(text, 'base64')), all = new Int32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), wide = LABELS.length * 3, n = all.length / wide
  for (let k = 0; k < wide; k++) for (let i = 1; i < n; i++) all[k * n + i] += 2 * all[k * n + i - 1] - (i > 1 ? all[k * n + i - 2] : 0)
  return Array.from({ length: n }, (_, i) => Float64Array.from({ length: wide }, (_, k) => all[k * n + i] * STEP))
}

export interface Miss { point: string; second: number; off: number; from: Vec3; to: Vec3 }
/** The point that is furthest from the record, metres, and when; the first that is no number, if there is one. */
export function furthest(is: readonly Float64Array[], was: readonly Float64Array[]): Miss {
  if (is.length !== was.length) throw new RangeError(`the scene is ${is.length} ticks long, and was ${was.length}`)
  let most: Miss = { point: LABELS[0], second: 0, off: 0, from: [0, 0, 0], to: [0, 0, 0] }
  is.forEach((t, i) => LABELS.forEach((point, k) => {
    const to = [...t.subarray(3 * k, 3 * k + 3)] as Vec3, from = [...was[i].subarray(3 * k, 3 * k + 3)] as Vec3, off = Math.hypot(...to.map((v, c) => v - from[c]))
    // what is no number is further than anything, and stays
    if (!Number.isNaN(most.off) && !(off <= most.off)) most = { point, second: i / 60, off, from, to }
  }))
  return most
}
