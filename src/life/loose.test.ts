/** Waiting people are not stiff: what trunk, look, turn and hands do together, read from the finished poses. */
import { describe, expect, test } from 'vitest'
import { bone } from '../body/skeleton.ts'
import { groundForce, here, moves, type Moment } from '../motion/analyse.ts'
import type { Frame } from '../motion/mover.ts'
import type { Ask } from '../motion/ask.ts'
import { createRig } from '../motion/solver.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { cast } from './cast.ts'
import { deg, wrap } from './chance.ts'
import { TICK } from './tick.ts'
import { Waiting } from './waiting.ts'

const turned = (f: Frame, name: string) => {
  const q = f.world.rotation[bone(name)]
  return Math.atan2(2 * (q[0] * q[2] + q[3] * q[1]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])) / deg
}
/** How much higher the left end of a bone's own sideways axis is than its right end, degrees. */
const raised = (f: Frame, name: string) => {
  const [x, y, z, w] = f.world.rotation[bone(name)]
  return Math.asin(2 * (x * y + z * w)) / deg
}
const settle = (age: number, ask: Ask, seconds = 6) => {
  const person = createPerson(3, { age })
  const mover = moves(createRig(measure(person)), person)
  for (let i = 0; i < seconds * 60; i++) mover.advance(TICK, ask)
  return mover.current
}

describe.each([['l', 0.87], ['r', 0.13]] as const)('resting on the %s leg', (side, left) => {
  test('the shoulders tilt against the hips and the head stays level', () => {
    const f = settle(30, { stand: { left } })
    const up = side === 'l' ? 1 : -1
    expect(up * raised(f, 'pelvis')).toBeGreaterThan(3)
    expect(up * raised(f, 'spine_03')).toBeLessThan(-2)
    expect(up * raised(f, 'spine_03')).toBeGreaterThan(-5)
    expect(Math.abs(raised(f, 'head'))).toBeLessThan(1.5)
  })
})

test('a look far to the side goes through the back, feet still', () => {
  const waiting = new Waiting(cast(0), true, undefined, undefined, here)
  const shares: number[] = []
  for (let i = 0; i < 40 * 60; i++) {
    if (i === 600) waiting.roll(1.6, 0.2)
    if (i === 1500) waiting.roll(-1.7, 0.3)
    waiting.step()
    for (const { frame, life } of waiting.people) {
      // where a head goes that looks at nothing is recorded
      if (life!.now.looking === 'far') continue
      const { l, r } = frame.step
      const feet = l.heading + wrap(r.heading - l.heading) / 2
      const head = wrap(turned(frame, 'head') * deg - feet), chest = wrap(turned(frame, 'spine_03') * deg - feet)
      if (frame.state === 'stand' && Math.abs(head) > 50 * deg) shares.push(chest / head)
    }
  }
  expect(shares.length).toBeGreaterThan(60)
  const middle = shares.sort((a, b) => a - b)[Math.floor(shares.length / 2)]
  // the back takes 0.36 of what goes beyond 8 degrees: 0.3 of a look of 50, a little late
  expect(middle).toBeGreaterThan(0.25)
  expect(middle).toBeLessThan(0.6)
}, 30_000)

test('a look at the floor bends the upper back a little', () => {
  const bend = (pitch: number) => settle(30, { look: { yaw: 0, pitch: pitch * deg } }).angles.spine!.flex! / deg
  expect(bend(-30) - bend(0)).toBeGreaterThan(3)
  expect(bend(-30) - bend(0)).toBeLessThan(10)
})

describe('three people turning round for the same ball', () => {
  const waiting = new Waiting(cast(0), true, undefined, undefined, here)
  const turns = waiting.people.map(() => ({ lifts: [] as ('l' | 'r')[], start: 0, end: 0, arms: 0 }))
  const moments: Moment[][] = waiting.people.map(() => [])
  let alike = 1
  for (let i = 0; i < 30 * 60; i++) {
    if (i === 600) waiting.roll(-1.2, -1.5)
    const was = waiting.people.map((p) => p.frame.contact)
    waiting.step()
    waiting.people.forEach((p, k) => {
      moments[k].push({ frame: p.frame, soles: p.mover.soles(), clearance: { l: 0, r: 0 }, leg: {} as Moment['leg'] })
      const [a, b] = [p.frame.angles.l!.arm!, p.frame.angles.r!.arm!]
      if (i > 120) alike = Math.min(alike, Math.abs(a.fist! - b.fist!) + Math.abs(a.wrist! - b.wrist!) + Math.abs(a.pronation! - b.pronation!))
      const t = turns[k]
      if (i <= 600 || t.end) return
      for (const s of ['l', 'r'] as const) if (was[k][s] && !p.frame.contact[s] && p.frame.state !== 'stand') t.lifts.push(s), (t.start ||= i)
      if (t.start) t.arms = Math.max(t.arms, Math.abs(a.flex! - b.flex!) / deg)
      if (t.start && p.frame.state === 'stand') t.end = i
    })
  }

  test('no two of them turn alike', () => {
    const seen = turns.map((t) => ({ first: t.lifts[0], steps: t.lifts.length, seconds: (t.end - t.start) * TICK, arms: t.arms }))
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) {
      const [p, q] = [seen[a], seen[b]]
      const apart = Number(p.first !== q.first) + Number(p.steps !== q.steps) + Number(Math.abs(p.seconds - q.seconds) > 0.25) + Number(Math.abs(p.arms - q.arms) > 4)
      expect(apart, JSON.stringify([p, q])).toBeGreaterThanOrEqual(2)
    }
  })
  test('no planted foot points more than 40 degrees away from the hips', () => {
    const most = moments.map((all) => Math.max(...all.flatMap(({ frame }) => (['l', 'r'] as const).filter((s) => frame.contact[s]).map((s) => Math.abs(wrap(frame.feet[s].yaw - frame.angles.pelvis!.turn!)) / deg))))
    expect(Math.max(...most)).toBeLessThan(40)
  })
  test('the two hands are never alike', () => {
    expect(alike).toBeGreaterThan(0.08)
  })
  test('the force of the floor stays under the feet', () => {
    waiting.people.forEach((p, k) => expect(Math.max(...groundForce(p.rig, moments[k]).map((f) => f.outside))).toBeLessThan(0.05))
  })
})

test('neighbours in seed turn in their own way', () => {
  const ways = new Set<string>()
  for (let number = 0; number < 6; number++) {
    const waiting = new Waiting(cast(number), true, undefined, undefined, here)
    for (let i = 0; i < 2; i++) waiting.step()
    for (const p of waiting.people) ways.add(JSON.stringify(p.life!.manner))
  }
  expect(ways.size).toBe(18)
})

test('the resting hands also hold while walking, left unlike right', () => {
  const person = createPerson(3, { age: 30 })
  const mover = moves(createRig(measure(person)), person)
  mover.command({ action: 'walk' })
  const hand = (curl: number) => ({ kind: 'side' as const, loose: 0.5, hand: { curl, wrist: 0, deviation: 0, turn: 0 } })
  for (let i = 0; i < 360; i++) mover.advance(TICK, { rest: { l: hand(0.15), r: hand(0.45) } })
  expect(mover.current.speed).toBeGreaterThan(1)
  expect(mover.current.angles.l!.arm!.fist).toBeCloseTo(0.15, 1)
  expect(mover.current.angles.r!.arm!.fist).toBeCloseTo(0.45, 1)
})
