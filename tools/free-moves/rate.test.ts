import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import { channels, type Request } from '../../src/motion/real/gesture.ts'
import { readGesture, type GestureFile } from '../../src/motion/real/gestureFile.ts'
import { planPoint } from '../../src/motion/real/point.ts'
import { bone } from '../../src/body/skeleton.ts'
import { distance } from '../../src/person/vec.ts'
import { SIDES, deg } from '../../src/motion/real/legs.ts'
import { here } from '../../src/motion/analyse.ts'
import { CURVE_FILES, curves, move, type CurveFile } from '../../src/motion/moves.ts'
import { createRig } from '../../src/motion/solver.ts'
import { measure } from '../../src/person/measure.ts'
import { headFollows } from '../../src/head/gaze.ts'
import { sample } from './check.ts'

// Without actor tracks we have speed along a normalised hand path, not
// seven independent angular velocities. Compare each phase in that unit.
function peak(steps: number[]) {
  const path = steps.reduce((a, x) => a + x, 0)
  return Math.max(...steps) * 60 / path
}

async function checkReach(file: GestureFile) {
  const p = sample[10], data = file.point!, plan = planPoint(data, p.seed)
  const steps = data.curve === 'gentle' ? 0 : data.curve.length - 1
  // The largest slope of the quintic is 1.875, halfway through its domain.
  let slope = steps ? 0 : 1.875
  for (let i = 0; i < steps; i++) {
    const rate = steps * (plan.progress((i + 1) / steps) - plan.progress(i / steps))
    slope = Math.max(slope, rate)
  }
  const rig = createRig(measure(p))
  const files = Object.fromEntries(CURVE_FILES.map(n => [n, n])) as Record<CurveFile, string>
  const from = curves(files, async n => n === 'point.json' ? file :
    JSON.parse(readFileSync(new URL('../../src/motion/real/data/' + n, import.meta.url), 'utf8')))
  await from.bring('walk')
  const m = move(rig, p, from), hand = bone('hand_l')
  let last = m.advance(1 / 60).world.position[hand]
  await m.command({ action: 'point', to: () => [2.4, 1.8, 4] })
  const stop = Math.ceil((headFollows(p.seed, Math.max(0, p.age - 40) / 40) + plan.headLead + plan.rise + 0.2) * 60), up: number[] = [], down: number[] = []
  for (let i = 0; i < stop + Math.ceil(plan.fall * 60); i++) {
    if (i === stop) m.command({ action: 'stop' })
    const at = m.advance(1 / 60).world.position[hand]
    const part = i < stop ? up : down
    part.push(distance(at, last))
    last = at
  }
  expect(peak(up)).toBeLessThanOrEqual(1.5 * slope / plan.rise)
  expect(peak(down)).toBeLessThanOrEqual(1.5 * 1.875 / plan.fall)
}

test('the documented aggregate example respects the peak speed of its hand path', () => {
  const doc = readFileSync(new URL('../../docs/movement.md', import.meta.url), 'utf8')
  const text = doc.split('#### Pointing from group measurements')[1].split('```json')[1].split('```')[0]
  return checkReach(readGesture('point', JSON.parse(text)))
})

const orders: Request[] = [{ action: 'wave', width: 0 }, { action: 'wave', width: 1 }, { action: 'point', to: () => [2.4, 1.8, 4] }, { action: 'talk' }]
for (const order of orders) test('entry and exit respect the measured joint speeds of ' + order.action + ('width' in order ? ' ' + order.width : ''), () => {
  const source = here.known!.gestures[order.action]!
  if (order.action === 'point' && !source.pieces.length) return checkReach(source)
  const limit = channels.map((_, j) => {
    let high = 0
    for (const take of source.pieces) if (take.kind === order.action) {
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
