import { expect, test } from 'vitest'
import { bone } from '../../src/body/skeleton.ts'
import { inverse, rotate } from '../../src/body/quat.ts'
import { here } from '../../src/motion/analyse.ts'
import { createRig } from '../../src/motion/solver.ts'
import { move } from '../../src/motion/moves.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { measure } from '../../src/person/measure.ts'
import { sub } from '../../src/person/vec.ts'
import { sample, subject } from './check.ts'
import { conversation, response } from './response.ts'

test('lowered and unused arms follow the dressed rest pose throughout the reported intervals', () => {
  const [a, b] = conversation().map(person => person.rows)
  function rest(rows: typeof a, begin: number, end: number, side?: 'l' | 'r') {
    const sample = rows.slice(Math.round(begin * 60), Math.round(end * 60) + 1)
    const worst = Math.max(...sample.map(f => side ? f[side] : Math.max(f.l, f.r)))
    expect.soft(worst, begin + 's').toBeLessThan(1)
  }
  rest(a, 2.37, 3.37)
  rest(a, 17.4, 17.4)
  rest(b, 14.07, 14.07)
  rest(b, 29.07, 29.07)
  rest(a, 15.73, 16.57, 'r')
  rest(b, 19.07, 21.57, 'l')
  rest(b, 26.57, 28.23, 'l')
  for (const rows of [a, b]) for (const start of [0.5, 4.2]) {
    const turn = rows.slice(start * 60, (start + 3.2) * 60)
    expect.soft(Math.max(...turn.map(f => f.spine))).toBeGreaterThan(0.2)
    expect.soft(Math.max(...turn.map(f => f.head))).toBeGreaterThan(1)
  }
}, 30000)

test.each([false, true])('a new order interrupts a wave within one second, walking=%s', walking => {
  for (const tick of [78, 320]) {
    const { seconds } = response(walking, tick)
    for (const k of ['stop', 'wave', 'talk', 'point'] as const) expect.soft(seconds[k], k).toBeLessThanOrEqual(1)
    expect.soft(seconds.done).toBeLessThanOrEqual(Math.max(1, seconds.stand + 2 / 60))
  }
}, 30000)

// Compare two target azimuths at a fixed distance. Each person should keep the same residual.
// The trials do not measure the shoulder, so the installed data must not move it.
test.each(['l', 'r'] as const)('pointing with the %s arm turns the chest as in the recordings and adds no shoulder advance', side => {
  const sign = side === 'l' ? 1 : -1
  const turns = (angle: number) => sample.map(p => {
    const rig = createRig(measure(p)), one = move(rig, p, here), still = move(rig, p, here)
    one.command({ action: 'point', to: () => [sign * 5 * Math.sin(angle * deg), 1.6, 5 * Math.cos(angle * deg)] })
    let a = one.advance(1 / 60), b = still.advance(1 / 60)
    for (let i = 0; i < 90; i++) { a = one.advance(1 / 60); b = still.advance(1 / 60) }
    const forward = (f: typeof a) => rotate(inverse(f.world.rotation[bone('spine_03')]), sub(
      f.world.position[bone('upperarm_' + side)], f.world.position[bone('clavicle_' + side)]))[2]
    expect.soft(Math.abs(forward(a) - forward(b)), 'shoulder on seed ' + p.seed).toBeLessThan(0.001)
    return sign * (a.angles.spine!.twist! - b.angles.spine!.twist!) / deg
  })
  const near = turns(10), far = turns(60)
  const ordered = near.toSorted((a, b) => a - b)
  expect(ordered.at(-1)! - ordered[0]).toBeGreaterThan(2)
  expect(Math.abs((ordered[11] + ordered[12]) / 2 + 5.329)).toBeLessThan(1)
  near.forEach((v, i) => expect(far[i] - v).toBeCloseTo(5.255, 0))
}, 30000)

test.each([undefined, 1.31])('the chest and head follow a wave at speed %s', speed => {
  const rig = createRig(measure(subject)), one = move(rig, subject, here), control = move(rig, subject, here)
  one.command({ action: 'wave', speed })
  if (speed) control.command({ action: 'walk', speed })
  const peaks = { spine: 0, head: 0 }
  for (let i = 0; i < 150; i++) {
    const a = one.advance(1 / 60), b = control.advance(1 / 60)
    for (const k of ['spine', 'head'] as const) {
      for (const axis of ['side', 'flex', 'twist'] as const) peaks[k] = Math.max(peaks[k], Math.abs((a.angles[k]?.[axis] ?? 0) - (b.angles[k]?.[axis] ?? 0)) / deg)
    }
  }
  expect(peaks.spine).toBeGreaterThan(1)
  expect(peaks.head).toBeGreaterThan(1)
})
