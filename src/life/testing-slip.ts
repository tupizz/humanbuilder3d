/** A hand that rests goes along with what it rests on: it never slides there, for as long as the hold lasts. */
import { expect, test } from 'vitest'
import { HOLDS, slips } from '../../tools/life-slip.ts'

/** millimetres that a resting hand may go within any second, as seen from the place it lies on */
const LIMIT = 5
/** the same on the hip: the shirt hangs free from the chest to the hip and turns with both, so it shears under the hand, and even the stiff hand that fits it best at every moment slides 4 to 8 mm over some part of it (measured in the page's own three people) */
const ON_THE_HIP = 9

export const stays = (...names: (keyof typeof HOLDS)[]) => test.each(names)('%s: no resting hand slides', (name) => {
  const seen = slips(name, 0, 30)
  console.log(seen.map(({ who, within, all }) => `${who} ${within.toFixed(1)} mm in a second, ${all.toFixed(1)} in all`).join('\n'))
  expect(seen.length).toBe(name === 'face' ? 3 : 6)
  expect(seen.filter(({ within }) => !(within <= (name === 'hip' ? ON_THE_HIP : LIMIT))).map(({ who, within }) => `${who} ${within.toFixed(1)}`)).toEqual([])
}, 480_000)
