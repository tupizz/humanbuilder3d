/** Hands on the thighs of dressed people, measured on the skin and the cloth of the page. The tubes the movement goes by said they were clear
 *  while hand and forearm were 5 cm inside the trousers. */
import { describe, expect, test } from 'vitest'
import { lap } from '../../../tools/base-movimento/lap.ts'
import { moves } from '../analyse.ts'
import { createRig } from '../solver.ts'

describe.each(['lean', 'average', 'heavy', 'heavywoman'])('%s', (who) => {
  test('hands lie on the trousers, and neither they nor the forearms go into them, down, there and up again', () => {
    const body = lap(who), m = moves(createRig(body.f.measures), body.f.person), deep: number[] = []
    void m.command({ action: 'crouch', depth: 1 })
    for (let i = 0; i < 6 * 60; i++) {
      if (i === 150) void m.command({ action: 'stop' })
      const { world } = m.advance(1 / 60)
      if (i % 12) continue
      const { l, r } = body.at(world)
      // cloth and flesh give by a centimetre under a hand; at rest the arms hang beside the trousers, which is not looked at here
      if (i < 24 || i > 190) continue
      deep.push(Math.min(l.hand, r.hand, l.arm, r.arm))
      if (i === 144) for (const q of [l, r]) expect(q.hand).toBeLessThan(0.015)
    }
    expect(Math.min(...deep)).toBeGreaterThan(-0.012)
  }, 120000)
})
