/** What hands on bodies cost in every tick, beside the same people with loose arms: a page has a sixtieth of a second for the figures, the clothes and the picture too. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { unpack } from './kept.ts'
import { looks } from './testing-looks.ts'
import { Waiting } from './waiting.ts'

/** how many times as long a tick may take as with loose arms */
const DEARER = 5
/** arms put together in a tick to see what they are near to, for three people: on average and at most */
const MEAN = 75, MOST = 260
/** ticks that each of the two lives in turn, for both to meet the same load */
const TURN = 30

test('hands on bodies cost a few times what loose arms do, and no tick costs much more than the others', () => {
  const fits = unpack(readFileSync(new URL('data/fits-1.bin', import.meta.url))).kept.map((k) => k.fit), begin = () => new Waiting(cast(0), true, undefined, fits, here)
  const held = begin(), loose = begin(), spent = { held: 0, loose: 0 }, each: number[] = []
  for (const { life } of loose.people) life!.loose()
  const cost = (act: () => void) => { const from = process.cpuUsage().user; act(); return process.cpuUsage().user - from }
  for (const waiting of [held, loose]) waiting.pass(6)
  for (let i = 0; i < 40 * 60; i += TURN) {
    spent.held += cost(() => { for (let k = 0; k < TURN; k++) each.push(looks(() => held.step())) })
    spent.loose += cost(() => { for (let k = 0; k < TURN; k++) loose.step() })
  }
  const mean = each.reduce((a, b) => a + b) / each.length, most = Math.max(...each)
  console.log(`hands cost ${(spent.held / spent.loose).toFixed(1)} times loose arms; arms looked at in a tick: ${mean.toFixed(0)}, at most ${most}`)
  expect(spent.held / spent.loose).toBeLessThan(DEARER)
  expect(mean).toBeLessThan(MEAN)
  expect(most).toBeLessThan(MOST)
}, 480_000)
