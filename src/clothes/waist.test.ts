/** The front hem can clear the last visible row of trousers even though no skin pokes through.
 * A squat with a load on the floor bends the thighs further up than the usual crouch. */
import { expect, test } from 'vitest'
import { openings, subjects } from '../../tools/clothes/waist.ts'

test.each(subjects)('the shirt overlaps the visible trousers while lifting and lowering a box, seed %i', async seed => {
  const rows = await openings(seed)
  for (const action of ['take', 'put', 'crouch', 'squat']) {
    const samples = rows.filter(v => v.action === action)
    const worst = Math.max(...samples.map(v => v.area))
    expect.soft(worst, action + ' exposed waistband in mm²').toBe(0)
  }
}, 180_000)
