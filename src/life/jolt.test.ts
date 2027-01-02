/** The people of the page turn for a ball with their hands on them: neither a head nor a hand is somewhere else from one tick to the next, and no chest stops in one. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { bone } from '../body/skeleton.ts'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { deg, wrap } from './chance.ts'
import { unpack } from './kept.ts'
import { Wait } from './wait.ts'
import { Waiting } from './waiting.ts'

/** Millimetres a tick that a speed may change by from one tick to the next. On these taps a hand does 8.9 and a head 2.5, and 4.0 and 1.9 as the engine alone hands them over, before the learned wait is added; a jump shows with its whole length. */
const JOLT = { head: 5, hand: 10 }
/** seconds watched after a tap: the way round, and the arms on their way back to where they rest */
const AFTER = 12
/** what is looked at, and what carries it: a step carries the whole body, and a hand swings with its shoulder */
const PAIRS = { head: 'pelvis', hand_l: 'upperarm_l', hand_r: 'upperarm_r' } as const
/** seconds on the page and where the ball goes then, beside and behind, for different holds to be left at different moments */
const TAPS = [[1.07, 0.73, 0.21], [2.05, 1.83, 0.21], [3, 0.9, -1.6], [4, 1.6, -0.9], [4, -1.2, -1.4], [6.18, 0.59, -1.14], [7.08, 0.25, -1.8], [8, -1.5, -0.6]] as const

test('turning for a ball beside or behind, no head and no hand jumps', () => {
  const fits = unpack(readFileSync(new URL('data/fits-1.bin', import.meta.url))).kept.map((k) => k.fit), names = Object.keys(PAIRS) as (keyof typeof PAIRS)[]
  let turns = 0
  const jolts = TAPS.flatMap(([at, x, z]) => {
    const waiting = new Waiting(cast(0), true, undefined, fits, here), past: number[][][] = [], worst = new Map<string, { mm: number; when: number }>(), tapped = Math.round(at * 60), went = new Set<string>()
    waiting.pass(6)
    for (let i = 0; i < tapped + AFTER * 60; i++) {
      if (i === tapped) waiting.roll(x, z)
      waiting.step()
      for (const { id, frame } of waiting.people) if (i > tapped && frame.state !== 'stand') went.add(id)
      past.push(waiting.people.flatMap(({ frame: { world: { position } } }) => names.map((n) => position[bone(n)].map((v, c) => v - position[bone(PAIRS[n])][c]))))
      if (past.length > 3) past.shift()
      if (past.length === 3) past[2].forEach((now, k) => {
        const mm = Math.hypot(...now.map((v, c) => v - 2 * past[1][k][c] + past[0][k][c])) * 1000, name = `${'abc'[Math.floor(k / 3)]} ${names[k % 3]}`
        if (mm > (worst.get(name)?.mm ?? 0)) worst.set(name, { mm, when: i / 60 })
      })
    }
    turns += went.size
    return [...worst].map(([name, { mm, when }]) => ({ part: name.includes('head') ? 'head' as const : 'hand' as const, mm, what: `${name} ${mm.toFixed(1)} mm at ${when.toFixed(2)} s, the ball to ${x}, ${z} at ${at} s` }))
  })
  for (const part of ['head', 'hand'] as const) console.log(part, Math.max(...jolts.filter((j) => j.part === part).map(({ mm }) => mm)).toFixed(1), 'mm a tick at most, in', turns, 'turns')
  expect(turns).toBeGreaterThan(8)
  expect(jolts.filter(({ part, mm }) => mm > JOLT[part]).map(({ what }) => what)).toEqual([])
}, 480_000)

/** Degrees a tick that the turn of a chest over the hips may change by from one tick to the next. It does 0.8 here, and did 3.4 when it ran after the hips and stopped as it got there. */
const STOPS = 1.5

test('no chest that a hand on the hip held back stops in one tick once it is let go', () => {
  const fits = unpack(readFileSync(new URL('data/fits-1.bin', import.meta.url))).kept.map((k) => k.fit), own = Wait.prototype as unknown as { way(side: 'l' | 'r', ahead: number): string }, { way } = own
  const waiting = new Waiting(cast(0), true, undefined, fits, here), past: number[][] = [], went = new Set<string>()
  let worst = 0, what = ''
  // both hands stay on the hips until the feet go
  own.way = function () { return waiting.people.find(({ life }) => life!['wait'] === (this as unknown as Wait))?.life!['attend'].turning ? '' : 'hip' }
  try {
    for (let i = 0; i < 600; i++) {
      if (i === 150) waiting.roll(1.2, -1.3)
      if (i === 240) waiting.roll(-1.4, -0.9)
      waiting.step()
      past.push(waiting.people.map(({ frame: { world: { rotation } } }) => {
        const [chest, hips] = (['spine_03', 'pelvis'] as const).map((n) => { const [x, y, z, w] = rotation[bone(n)]; return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) })
        return wrap(chest - hips) / deg
      }))
      for (const { id, frame } of waiting.people) if (frame.state !== 'stand') went.add(id)
      if (i > 60) past[i].forEach((now, k) => {
        const by = Math.abs(now - 2 * past[i - 1][k] + past[i - 2][k])
        if (by > worst) (worst = by), (what = `${'abc'[k]} ${by.toFixed(1)} degrees at ${(i / 60).toFixed(2)} s`)
      })
    }
  } finally {
    own.way = way
  }
  console.log('chest', what)
  expect(went.size).toBe(3)
  expect(worst, what).toBeLessThan(STOPS)
}, 120_000)
