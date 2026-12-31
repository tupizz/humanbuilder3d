import { expect, test } from 'vitest'
import { bone } from '../../src/body/skeleton.ts'
import { forward } from '../../src/body/pose.ts'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { measure } from '../../src/person/measure.ts'
import { distance, type Vec3 } from '../../src/person/vec.ts'
import type { Quat } from '../../src/body/quat.ts'
import { deg } from '../../src/motion/real/legs.ts'
import { viewer } from './sight.ts'
import { bodies, target } from './boundaries.ts'

test('small depth errors near a vertical point do not keep swapping the feet or the arm', () => {
  const p = bodies[0], m = measure(p), a = new Mind(p, m, {}, here)
  const to = { at: [0, 3, 0] as Vec3 }
  a.do('point', { to })
  let turn = 0, low = Infinity, step = 0, last: Vec3[] | undefined
  for (let i = 0; i < 450; i++) {
    if (i >= 120) to.at[2] = a.at[2] - (i % 2 ? 0.24 : 0.26)
    a.tick()
    turn = Math.max(turn, Math.abs(a.facing))
    const { position } = forward(m.rest as Vec3[], a.pose(1).pose)
    const hands = [position[bone('hand_l')], position[bone('hand_r')]]
    if (i >= 120) {
      low = Math.min(low, Math.max(...hands.map(h => h[1])))
      for (const j of [0,1]) step = Math.max(step, distance(hands[j], last![j]))
    }
    last = hands
  }
  expect(turn).toBeLessThan(0.15)
  expect(low).toBeGreaterThan(p.height * 0.85)
  expect(step).toBeLessThan(0.06)
})

test('the head eases across the near-target boundary on either side', () => {
  const jumps = []
  for (const p of bodies.slice(0, 4)) for (const angle of [60, -60, 75, -75]) {
    const m = measure(p), a = new Mind(p, m, {}, here)
    const rest = m.rest as Vec3[], head = bone('head'), see = viewer({ rest, person: p })
    const to = { at: target(angle, 0.22) }
    a.do('point', { to })
    const change = (q: Quat, r: Quat) => 2 * Math.acos(Math.min(1, Math.abs(q.reduce((s, x, i) => s + x * r[i], 0)))) / deg
    let raw = 0, shown = 0, last: Quat | undefined, visible: Quat | undefined
    for (let i = 0; i < 540; i++) {
      to.at = target(angle, 0.27 - 0.05 * Math.cos(Math.max(0, i - 120) * Math.PI / 180))
      a.tick()
      const { pose } = a.pose(1), q = forward(rest, pose).rotation[head]
      const r = forward(rest, see(pose, a.inside(to.at))).rotation[head]
      if (i >= 120) {
        raw = Math.max(raw, change(q, last!))
        shown = Math.max(shown, change(r, visible!))
      }
      last = q
      visible = r
    }
    jumps.push({ seed: p.seed, angle, raw, shown })
  }
  expect(jumps.filter(j => j.raw > 2 || j.shown > 2)).toEqual([])
}, 90000)
