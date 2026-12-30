/** A box in both hands, for three of the five; carry-heavy-old.test.ts has the others. */
import { describe, expect, test } from 'vitest'
import type { Vec3 } from '../../person/vec.ts'
import type { Thing } from './acting.ts'
import { FPS, SIDES, SMALL, LARGE, LIFTED, film, into, palmOf, hands, room, jolts, tips, over, bears, presses, trunk, held, type Film } from './testing-carry.ts'

held(['man', 'small', 'tall'])

describe('the measures see what is wrong', () => {
  const good = () => film('man', SMALL, 2)
  const bent = (f: Film, by: (b: Thing, i: number) => void): Film => ({ ...f, now: f.now.map((m, i) => { const box = { ...m.box, at: [...m.box.at] as Vec3 }; by(box, i); return { ...m, box } }) })
  test('a box that slips, comes too near or jumps', () => {
    const f = good()
    expect(hands(bent(f, (b, i) => { if (i > f.walk + 100) b.at[1] += 0.02 })).wander).toBeGreaterThan(0.015)
    expect(hands(bent(f, (b, i) => { if (i > f.walk + 100) b.size = [b.size[0] + 0.04, b.size[1], b.size[2]] })).off).toBeGreaterThan(0.015)
    const near = room(bent(f, (b) => { b.at[2] -= 0.12 }))
    expect(Math.min(near.thigh, near.trunk)).toBeLessThan(-0.02)
    expect(jolts(bent(f, (b, i) => { if (i === f.walk + 200) b.at[1] += 0.01 })).snap).toBeGreaterThan(1.5)
  })
})

test('a box in the air between two hands that let go is seen', () => {
  const f = film('man', LARGE, 15), m = f.now.find((n) => over(n.box) > 0.3)!
  expect(bears(m, 'l')).toBe(true)
  const none = { ...m, box: { ...m.box, at: [m.box.at[0], m.box.at[1], m.box.at[2] + 0.4] as Vec3, size: [0.3, 0.34, 0.34] as Vec3 } }
  expect(bears(none, 'l') || bears(none, 'r') || (presses(f, none, 'l') && presses(f, none, 'r'))).toBe(false)
})

// what is taken too far back goes nearer to the middle once it lies against the belly: one hand moves while the other one and the belly have the box
test('somebody short moves one hand at a time below a box that is up', () => {
  const f = film('small', LARGE, 15), { now } = f, walk = f.walk + 20, up = now.slice(0, walk).filter((m) => over(m.box) > 0.045 && m.box.roll === 0), z = SIDES.map((s) => up.map((m) => into(m.box, palmOf(f.rig, m.frame, s))[2])), fast = z.map((v) => v.map((x, i) => (i ? Math.abs(x - v[i - 1]) * FPS : 0)))
  const moves = up.map((_, i) => fast.map((v) => v[i] > 0.05))
  expect(moves.some(([l]) => l)).toBe(true)
  expect(moves.some(([, r]) => r)).toBe(true)
  for (const [i, [l, r]] of moves.entries()) {
    expect(l && r).toBe(false)
    if (l || r) { expect(bears(up[i], l ? 'r' : 'l')).toBe(true); expect(trunk(up[i])).toBeLessThan(15) }
  }
  // nor does the box: it lies where it was, and comes to rest with the body
  const first = moves.findIndex(([l, r]) => l || r), held = up.slice(first, -20).map((m) => m.box.at[1])
  expect(Math.max(...held) - Math.min(...held)).toBeLessThan(0.02)
  const last = now[walk - 1]
  expect(-Math.min(...SIDES.map((s) => Math.max(...tips(last, s).map((p) => p[2])))) / LARGE[2]).toBeLessThan(0.1)
  // whoever has it well from the floor on leaves their hands there: that is asked above
})
test('the box goes round a bend with whoever carries it', () => {
  const f = film('man', SMALL, 2, [[LIFTED + 2.5, { action: 'turn', heading: Math.PI / 2 }]]), { off, wander } = hands(f), { frame, box } = f.now.at(-1)!
  expect(Math.abs(frame.heading - Math.PI / 2)).toBeLessThan(0.1)
  expect(Math.abs(box.yaw - frame.heading)).toBeLessThan(0.1)
  expect(box.at[0] - frame.com[0]).toBeGreaterThan(0.15)
  expect(off).toBeLessThan(0.012)
  expect(wander).toBeLessThan(0.012)
})
