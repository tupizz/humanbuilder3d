/** Arms on their way to and from a hold go there without a tremor and set off little by little, looked at in every tick: films of 24 pictures a second hide one. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { bone } from '../body/skeleton.ts'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { unpack } from './kept.ts'
import { Waiting } from './waiting.ts'

/** millimetres to either side that nobody sees from where the page looks */
const SEEN = 2
/** millimetres a tick below which a hand stands beside the arm it goes to, and the ticks that it then does so for at least */
const STANDS = 1.2, WHILE = 8
/** ticks in which a hand that stood may not get faster than that, millimetres a tick: it sets off little by little */
const AWAY = 5, LEAPS = 7
const JOINTS = ['hand_l', 'hand_r', 'lowerarm_l', 'lowerarm_r'] as const

test.each([['hands known from the start', false], ['hands known after eight seconds', true]])('%s: no hand and no elbow shakes, and no hand that stood leaps', (_, late) => {
  const fits = unpack(readFileSync(new URL('data/fits-1.bin', import.meta.url))).kept.map((k) => k.fit), waiting = new Waiting(cast(0), true, undefined, late ? undefined : fits, here)
  if (late) for (const p of waiting.people) p.life!.loose()
  const been: number[][][] = [], worst: Record<string, number> = {}, going: Record<string, number[]> = {}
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
    waiting.people.forEach(({ life }, k) => (['l', 'r'] as const).forEach((side, j) => {
      const beside = (t: number) => been[t][k * 4 + j].map((v, c) => v - been[t][k * 4 + 3 - j][c]), name = `${'abc'[k]} hand_${side}`, { cross } = life!['moment'].hold[side]
      if (cross > 0) (going[name] ??= []).push(Math.hypot(...beside(i).map((v, c) => v - beside(i - 1)[c])) * 1000)
      else going[name]?.push(NaN)
    }))
  }
  const leaps = Object.entries(going).map(([name, by]) => [name, Math.max(0, ...by.map((_, t) => (t >= WHILE && by.slice(t - WHILE, t).every((v) => v < STANDS) ? Math.max(0, ...by.slice(t, t + AWAY).filter((v) => v > 0)) : 0)))] as const)
  console.log('after standing, mm a tick', leaps.map(([name, mm]) => `${name} ${mm.toFixed(1)}`).join(', '))
  console.log('shakes, mm', JSON.stringify(worst, (_, v) => (typeof v === 'number' ? Number(v.toFixed(1)) : v)))
  expect(Object.entries(worst).filter(([, mm]) => mm > SEEN)).toEqual([])
  expect(leaps.length).toBeGreaterThan(0)
  expect(leaps.filter(([, mm]) => mm > LEAPS)).toEqual([])
}, 480_000)
