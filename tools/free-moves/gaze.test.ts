import { onsets, tracking } from './tracking.ts'
import { expect, test } from 'vitest'

test('the gaze controller has time to move the eyes and then the head before the pointing arm', () => {
  for (const { seed, eye, head, arm } of onsets()) {
    expect(eye, 'eyes on seed ' + seed).toBeLessThan(head)
    expect(head, 'head on seed ' + seed).toBeLessThan(arm)
    expect(arm).toBeLessThan(42)
  }
})

test('the eyes still face the world target when the torso, shoulder and head are turned', () => {
  const results = tracking()
  const worst = results.reduce((a, b) => a.error > b.error ? a : b)
  expect(worst.error, JSON.stringify(worst)).toBeLessThan(5)
}, 30000)
