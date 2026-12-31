/** A hand on the hip stays there as people really wait. The shirt hangs free from the chest to the hip and turns with both, so it shears under the hand: even the stiff hand that fits it best at every moment slides 4 to 8 mm over some part of it. */
import { expect, test } from 'vitest'
import { lived } from '../../tools/life-slip.ts'

/** millimetres within any second */
const LIMIT = 9

// long enough for the third of them to raise one hand to the chin with the other on the hip, and to look round with both there
test('hip: no resting hand slides while people live', () => {
  const seen = lived(0, 150, LIMIT)
  console.log(seen.map((h) => `${h.who} ${h.rests} rests, ${h.lies.toFixed(0)} s, ${h.within.toFixed(1)} mm in a second at ${h.when.toFixed(1)} s`).join('\n'))
  expect(seen.reduce((s, h) => s + h.lies, 0)).toBeGreaterThan(120)
  expect(seen.filter((h) => h.within > LIMIT).map((h) => `${h.who} ${h.within.toFixed(1)}`)).toEqual([])
}, 1_200_000)
