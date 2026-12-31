import { expect, test } from 'vitest'
import { armholes, heights } from '../../tools/clothes/armhole.ts'

// A panel boundary can kink, split or disappear even with clean skin contact.
// Keep the frame from the close-up in addition to the four standard heights.
test('each sleeve keeps a single smooth seam as the arms rise', async () => {
  for (const row of await armholes(1, [...heights, 125.5])) {
    expect.soft(Math.max(...row.mm), `arm lift ${row.degrees}°`).toBeLessThanOrEqual(3)
    expect(row.buffers).toBeLessThanOrEqual(8)
    expect(row.attributes).toBeLessThanOrEqual(16)
  }
}, 60000)
