/** A hand that rests goes along with what it rests on: it never slides there, for as long as the hold lasts. */
import { expect, test } from 'vitest'
import { HOLDS, slips } from '../../tools/life-slip.ts'

/** millimetres that a resting hand may go within any second, as seen from the place it lies on */
const LIMIT = 5
/** the same behind the back: the hand stays on its place there, and the shirt under it stretches as the trunk sways */
const STRETCHING = 5.5

test.each(Object.keys(HOLDS))('%s: no resting hand slides', (name) => {
  const seen = slips(name, 0, 30)
  console.log(seen.map(({ who, within, all }) => `${who} ${within.toFixed(1)} mm in a second, ${all.toFixed(1)} in all`).join('\n'))
  expect(seen.length).toBe(name === 'face' ? 3 : 6)
  expect(seen.filter(({ within }) => !(within <= (name === 'behind' ? STRETCHING : LIMIT))).map(({ who, within }) => `${who} ${within.toFixed(1)}`)).toEqual([])
}, 480_000)
