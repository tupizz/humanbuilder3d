/** Arms on their way to and from a hold go there without a tremor, looked at in every tick: films of 24 pictures a second hide one. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { bone } from '../body/skeleton.ts'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { unpack } from './kept.ts'
import { Waiting } from './waiting.ts'

/** millimetres to either side that nobody sees from where the page looks */
const SEEN = 2
const JOINTS = ['hand_l', 'hand_r', 'lowerarm_l', 'lowerarm_r'] as const

test.each([['hands known from the start', false], ['hands known after eight seconds', true]])('%s: no hand and no elbow shakes', (_, late) => {
  const fits = unpack(readFileSync(new URL('data/fits-1.bin', import.meta.url))).kept.map((k) => k.fit), waiting = new Waiting(cast(0), true, undefined, late ? undefined : fits, here)
  if (late) for (const p of waiting.people) p.life!.loose()
  const been: number[][][] = [], worst: Record<string, number> = {}
  for (let i = 0; i < 30 * 60; i++) {
    if (late && i === 480) waiting.people.forEach((p, k) => p.life!.hands(fits[k]))
    waiting.step()
    been.push(waiting.people.flatMap(({ frame }) => JOINTS.map((j) => [...frame.world.position[bone(j)]])))
    if (i < 32) continue
    waiting.people.forEach((_, k) => JOINTS.forEach((joint, j) => {
      // a change of speed that turns round in the next tick, and half of how far it takes the joint there and back
      const [now, then] = [i, i - 1].map((t) => [0, 1, 2].map((c) => (been[t][k * 4 + j][c] - 2 * been[t - 1][k * 4 + j][c] + been[t - 2][k * 4 + j][c]) * 1000))
      const shake = now[0] * then[0] + now[1] * then[1] + now[2] * then[2] < 0 ? Math.min(Math.hypot(...now), Math.hypot(...then)) / 4 : 0
      worst[`${'abc'[k]} ${joint}`] = Math.max(worst[`${'abc'[k]} ${joint}`] ?? 0, shake)
    }))
  }
  console.log('shakes, mm', JSON.stringify(worst, (_, v) => (typeof v === 'number' ? Number(v.toFixed(1)) : v)))
  expect(Object.entries(worst).filter(([, mm]) => mm > SEEN)).toEqual([])
}, 240_000)
