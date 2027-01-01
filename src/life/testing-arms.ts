/** What the arms of people who wait do in a minute, counted as in the recordings: for wait.test.ts and tools/life-check.ts. */
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { WAYS } from './touch.ts'
import { Waiting } from './waiting.ts'

/** What both hands do, one word for the two, and from which second on. */
export interface Pose { hands: string[]; from: number; to: number }

/** The arms of each person of a group, in the minute after the first six seconds. */
export function lived(group: number): Pose[][] {
  const waiting = new Waiting(cast(group), true, undefined, undefined, here), out: Pose[][] = waiting.people.map(() => [])
  for (let i = 0; i < 66 * 60; i++) {
    waiting.step()
    if (i >= 360) waiting.people.forEach((p, k) => {
      const hold = p.life!['moment'].hold, t = i / 60 - 6, last = out[k].at(-1)
      const hands = (['l', 'r'] as const).map((s) => WAYS.find((w) => hold[s][w] > 0.5) ?? '')
      if (last?.hands.join() === hands.join()) last.to = t
      else out[k].push({ hands, from: t, to: t })
    })
  }
  return out
}

/** The seconds at which the arms of one person change. What lasts less than 0.7 s belongs to the pose before, as in the recordings. */
export function changesOf(poses: Pose[]): number[] {
  const kept: Pose[] = []
  for (const p of poses) {
    const last = kept.at(-1)
    if (last && (p.to - p.from < 0.7 || last.hands.join() === p.hands.join())) last.to = p.to
    else kept.push({ ...p })
  }
  return kept.slice(1).map((p) => p.from)
}

/** How many changes there are in every stretch of so many seconds of that minute. */
export const windows = (changes: number[][], seconds: number): number[] => changes.flatMap((at) => Array.from({ length: 60 - seconds }, (_, a) => at.filter((t) => t >= a && t < a + seconds).length))
