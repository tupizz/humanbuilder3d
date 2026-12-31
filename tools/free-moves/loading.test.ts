import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { noticesPage } from '../library/notices.ts'
import { beside } from '../../src/motion/where.ts'
import point from '../../src/motion/real/data/point.json' with { type: 'json' }

const loaded = vi.hoisted(() => vi.fn())
vi.mock('../../src/motion/real/gesture.ts', async original => {
  loaded()
  return original()
})

test('walking on the page does not load the gesture player', async () => {
  const { curves } = await import('../../src/motion/moves.ts')
  const shared = curves(beside(), async url => JSON.parse(readFileSync(new URL(url), 'utf8')))
  await shared.bring('walk')
  expect(loaded).not.toHaveBeenCalled()
  await shared.bring('talk')
  expect(loaded).toHaveBeenCalledOnce()
})

test('the licence page names the source of the greeting and conversation', () => {
  expect(noticesPage().includes('>Microsoft Rocketbox</')).toBe(true)
})

test('the straight reaches retain the Bath median rounded once to tenths of a degree', () => {
  expect(point.point.index.up).toBe(7.5)
})
