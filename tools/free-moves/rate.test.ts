import { test, expect } from 'vitest'
import { channels, type Request } from '../../src/motion/real/gesture.ts'
import { SIDES, deg } from '../../src/motion/real/legs.ts'
import { here } from '../../src/motion/analyse.ts'
import { move } from '../../src/motion/moves.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'
import { sample } from './check.ts'

const orders: Request[] = [{ action: 'wave', width: 0 }, { action: 'wave', width: 1 }, { action: 'point', to: () => [2.4, 1.8, 4] }, { action: 'talk' }]
for (const order of orders) test('entry and exit respect the measured joint speeds of ' + order.action + ('width' in order ? ' ' + order.width : ''), () => {
  const limit = channels.map((_, j) => {
    let high = 0
    for (const take of here.known!.gestures[order.action]!.pieces) if (take.kind === order.action) {
      for (let i = 1; i < take.rows.length; i++) for (const k of [j, j + channels.length]) high = Math.max(high, Math.abs(take.rows[i][k] - take.rows[i - 1][k]) * take.fps / 10)
    }
    return high
  })
  const p = sample[10], m = move(createRig(measure(p)), p, here)
  const stop = order.action === 'talk' ? 1800 : order.action === 'wave' ? 414 : 103
  let last = m.advance(1 / 60), worst = { joint: '', ratio: 0, i: 0 }
  m.command(order)
  for (let i = 0; i < stop + 80; i++) {
    if (i === stop) m.command({ action: 'stop' })
    const frame = m.advance(1 / 60)
    for (const s of SIDES) channels.forEach((key, j) => {
      const ratio = Math.abs((last.angles[s]!.arm![key] ?? 0) - (frame.angles[s]!.arm![key] ?? 0)) * 60 / (deg * limit[j])
      if (ratio > worst.ratio) worst = { joint: s + '.' + key, ratio, i }
    })
    last = frame
  }
  expect(worst.ratio, JSON.stringify(worst)).toBeLessThanOrEqual(1.50001)
}, 30000)
