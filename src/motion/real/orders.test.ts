/**
 * Orders that come while something is on its way to the hands, to a shoulder or to the floor. Four people who read the code found what is tried here: the thing is gone from
 * `has` for as long as it goes up to a shoulder, and the turn it is drawn with stands still; a second word to put it down never ends, and the next box is put down unasked; a box
 * that is asked for on the shoulder while it goes to the floor comes up again without hands; a stop is not heard while a walk waits for the box to be up; somebody asked to walk
 * faster than people walk runs with a box; a plank on its edge turns everybody who takes it into no number; something tall jumps up through the hand that lays it down; what is laid
 * down on the stairs lies in them; and somebody who stoops is worked out in one go, which holds a page up for a quarter of a second.
 */
import { describe, expect, test, vi } from 'vitest'
import type { Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { known } from '../analyse.ts'
import { FIVE } from '../scenarios.ts'
import { createRig } from '../solver.ts'
import { Room, type Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { People, type Wish } from './people.ts'

const FPS = 60, deg = Math.PI / 180, WHO = Object.keys(FIVE) as (keyof typeof FIVE)[]
const someone = (patch: PersonPatch = FIVE.man as PersonPatch) => { const own = createPerson(1, patch), m = new People(createRig(measure(own)), own, known, drawOf(1)); m.advance(1 / FPS); return m }
const thing = (size: Vec3, mass: number): Thing => ({ size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }), box = () => thing([0.34, 0.28, 0.28], 8), tin = () => thing([0.08, 0.12, 0.08], 1)
const go = (m: People, seconds: number, each?: () => void) => { for (let i = 0; i < seconds * FPS; i++) { m.advance(1 / FPS); each?.() } }
const until = (m: People, wish: Wish, each?: () => void) => { for (let i = 0; i < 20 * FPS && (wish.state === 'thinks' || wish.state === 'goes'); i++) { m.advance(1 / FPS); each?.() } }
const turned = (a: Quat, b: Quat) => (2 * Math.acos(Math.min(1, Math.abs(a.reduce((sum, v, k) => sum + v * b[k], 0))))) / deg

test.each(['from the floor', 'from the belly'])('a box that goes up to the shoulder %s is there all the way, and turns with the hands', (way) => {
  const m = someone(), b = box()
  if (way === 'from the belly') until(m, m.asks('lift', b))
  const up = m.asks('lift', b, 'r')
  let was: { at: Vec3; turn: Quat } | undefined, far = 0, turn = 0
  until(m, up, () => {
    if (was) expect(m.has).toBe(b)
    if (!m.has) return
    const now = { at: [...b.at] as Vec3, turn: [...(b.turn ?? [0, 0, 0, 1])] as unknown as Quat }
    if (was) (far = Math.max(far, Math.hypot(...now.at.map((v, k) => v - was!.at[k])))), (turn = Math.max(turn, turned(now.turn, was.turn)))
    was = now
  })
  expect(up.state).toBe('done')
  expect(far).toBeLessThan(0.04)
  // a quarter of a turn in about a second
  expect(turn).toBeLessThan(5)
})

test.each([['a box', box, 'lift'], ['a tin in one hand', tin, 'pick']] as const)('a second word to put %s down while it goes down ends when it is there, and the next one stays in the hands', (_, make, kind) => {
  const m = someone()
  until(m, m.asks(kind, make()))
  const first = m.putDown()
  go(m, 2)
  expect(m.has).toBeDefined()
  const second = m.putDown()
  until(m, second)
  expect(second.state).toBe('done')
  expect(first.state).toBe('done')
  const next = make()
  until(m, m.asks(kind, next))
  go(m, 5)
  expect(m.has).toBe(next)
  expect(next.at[1]).toBeGreaterThan(0.5)
})

test('a box on its way to the floor is not to be had for the shoulder: the answer says so, and it stays on the floor', () => {
  const m = someone(), b = box()
  until(m, m.asks('lift', b))
  const down = m.putDown()
  go(m, 2)
  const up = m.asks('lift', b, 'r')
  expect(up.state).toBe('refused')
  expect(up.error?.message).toMatch(/down/)
  until(m, down)
  expect(down.state).toBe('done')
  go(m, 5)
  expect(m.has).toBeUndefined()
  expect(b.at[1]).toBeCloseTo(0.14, 2)
})

test.each([['a lift', 'lift', box, 2], ['a pick', 'pick', tin, 1]] as const)('a stop takes back the walk that waits for the end of %s', (_, kind, make, after) => {
  const m = someone()
  m.asks(kind, make())
  go(m, after)
  m.command({ action: 'walk' })
  go(m, 0.3)
  m.command({ action: 'stop' })
  const { com: [x, , z] } = m.current
  go(m, 8)
  expect(m.current.state).toBe('stand')
  expect(Math.hypot(m.current.com[0] - x, m.current.com[2] - z)).toBeLessThan(0.4)
  expect(m.has).toBeDefined()
})

test.each([[undefined, 2.2], [undefined, 2.5], ['r', 2.5]] as const)('with a box (shoulder: %s) nobody runs, however fast they are told to walk: %f m/s', (side, speed) => {
  const m = someone()
  until(m, m.asks('lift', box(), side))
  m.command({ action: 'walk', speed })
  const states = new Set<string>(), speeds: number[] = []
  go(m, 3)
  go(m, 8, () => { states.add(m.current.state); speeds.push(m.current.speed) })
  expect([...states]).toEqual(['walk'])
  expect(Math.max(...speeds)).toBeLessThan(2.4)
  expect(Math.min(...speeds)).toBeGreaterThan(1)
})

test.each([0.01, 0.03, 0.05, 0.08, 0.12])('a heavy plank %f m wide on its edge is taken and put down again, and tips no further than a box does', (wide) => {
  const m = someone(), b = thing([wide, 0.3, 0.3], 9), all = () => { const { com, world } = m.current; return [...com, ...b.at, b.roll, ...world.position.flat()] }
  let most = 0
  const sees = () => { expect(all().every(Number.isFinite)).toBe(true); most = Math.max(most, Math.abs(b.roll) / deg) }
  const up = m.asks('lift', b)
  until(m, up, sees)
  // whoever says no says it before anything moves
  if (up.state === 'refused') return expect(up.error?.message).toMatch(/cm/)
  expect(up.state).toBe('done')
  expect(most).toBeLessThan(26)
  const down = m.putDown()
  until(m, down, sees)
  expect(down.state).toBe('done')
})

// hands on the knees were written down as they lay there, with the room they keep from the body, and got that room a second time
test.each([['walk', { action: 'walk' }], ['turn', { action: 'turn', heading: 2 }], ['run', { action: 'run' }]] as const)('told to %s out of a crouch nobody has a hand that jumps', (_, order) => {
  const wrong: string[] = []
  for (const seed of [5, 12, 20, 25, 34, 35, 1, 2, 3, 4]) for (const down of [0.9, 2.6]) {
    const own = createPerson(seed), m = new People(createRig(measure(own)), own, known, drawOf(seed)), at = () => ['hand_l', 'hand_r', 'pelvis'].map((n) => [...m.current.world.position[bone(n)]])
    m.advance(1)
    m.command({ action: 'crouch' })
    go(m, down)
    m.command(order)
    let was = at(), before: number[][] | undefined, far = 0
    go(m, 5, () => {
      // how each hand goes past the hips in this tick, against the tick before: one that falls from the knee is quick, and quick for many ticks. In the walk that follows it is up to 3 cm for people whose hands never jumped
      const now = at(), goes = [0, 1].map((i) => now[i].map((v, k) => v - was[i][k] - (now[2][k] - was[2][k])))
      if (before) far = Math.max(far, ...goes.map((v, i) => Math.hypot(...v.map((c, k) => c - before![i][k]))))
      before = goes
      was = now
    })
    if (far > 0.032) wrong.push(`person ${seed} after ${down} s: ${(100 * far).toFixed(1)} cm`)
  }
  expect(wrong).toEqual([])
}, 120_000)

// told to go in the very tick in which the thing is theirs, as `await do('take').done` does: the arm is still on its way down then, and it went there at once
const ODD = (n: number) => ({ who: `person ${n}`, seed: n, patch: {} as PersonPatch }), AGED = (n: number) => ({ who: `somebody of ${60 + (n % 24)}`, seed: n, patch: { age: 60 + (n % 24) } as PersonPatch })
// how far it goes in a tick further than the hips, metres: an arm that swings in a walk takes it along by up to 4 cm
describe.each([['walk', { action: 'walk' }, 0.045], ['turn', { action: 'turn', heading: 2 }, 0.02], ['run', { action: 'run' }, 0.025]] as const)('told to %s as soon as they have something in one hand', (_, order, swings) => {
  test.each([Array.from({ length: 20 }, (_, i) => ODD(i + 1)), Array.from({ length: 20 }, (_, i) => AGED(i + 1)), Array.from({ length: 20 }, (_, i) => AGED(i + 21))].map((some) => [`${some[0].who} (${some[0].seed}) and nineteen more`, some] as const))('%s take it along without a jump', (_, some) => {
    const wrong: string[] = []
    for (const { who, seed, patch } of some) for (const b of [tin(), { ...thing([0.07, 0.07, 0.07], 0.15), round: true }]) {
      const own = createPerson(seed, patch), m = new People(createRig(measure(own)), own, known, drawOf(seed))
      m.advance(1 / FPS)
      const up = m.asks('pick', b)
      until(m, up)
      if (up.state !== 'done') { wrong.push(`${seed}: ${up.state}`); continue }
      m.command(order)
      const hips = () => m.current.world.position[bone('pelvis')]
      let at = [...b.at], turn = [...b.turn!] as unknown as Quat, body = [...hips()], far = 0, round = 0
      go(m, 2, () => {
        far = Math.max(far, Math.hypot(...b.at.map((v, k) => v - at[k])) - Math.hypot(...hips().map((v, k) => v - body[k])))
        round = Math.max(round, turned(b.turn!, turn))
        at = [...b.at]
        turn = [...b.turn!] as unknown as Quat
        body = [...hips()]
      })
      if (far > swings || round > 8) wrong.push(`${who} (${seed}), ${b.round ? 'ball' : 'tin'}: ${(100 * far).toFixed(1)} cm, ${round.toFixed(0)} degrees`)
    }
    expect(wrong).toEqual([])
  }, 120_000)
})

test.each([1.5, 1.65, 1.78, 1.9, 2])('a plank on a shoulder does not spring in the hand below it, or is refused with how long it has to be: somebody of %f m', (height) => {
  const patch = { sex: height < 1.7 ? 0 : 1, age: 30, height }, no = someone(patch).asks('lift', thing([0.03, 0.3, 0.3], 5), 'r')
  expect(no.state).toBe('refused')
  const least = Number(/too short for this shoulder: from (\d+) cm/.exec(no.error?.message ?? '')?.[1])
  expect(least).toBe(25)
  for (const wide of [least, least + 2]) {
    const m = someone(patch), b = thing([wide / 100, 0.3, 0.3], 5), hand = () => [...m.current.world.position[bone('hand_r')]]
    let was = hand(), most = 0
    const sees = () => { const now = hand(); most = Math.max(most, Math.hypot(...now.map((v, k) => v - was[k]))); was = now }
    const up = m.asks('lift', b, 'r')
    until(m, up, sees)
    expect(up.state).toBe('done')
    until(m, m.putDown(), sees)
    expect(most).toBeLessThan(0.075)
  }
})

test.each([['old', [0.05, 0.3, 0.05], 1], ['old', [0.06, 0.34, 0.06], 1], ['heavy', [0.05, 0.3, 0.05], 1], ['man', [0.05, 0.3, 0.05], 1], ['man', [0.05, 0.3, 0.05], 0.5], ['small', [0.05, 0.3, 0.05], 0.5], ['old', [0.05, 0.3, 0.05], 0.5], ['old', [0.08, 0.12, 0.08], 1], ['heavy', [0.08, 0.12, 0.08], 1]] as const)('what %s lays down only goes down, with the hand, and never springs: %j m, %f kg', (who, size, mass) => {
  const m = someone(FIVE[who] as PersonPatch), b = thing([...size] as Vec3, mass)
  until(m, m.asks('pick', b))
  go(m, 1)
  const hand = () => m.current.world.position[bone('hand_r')]
  let low = Infinity, up = 0, was = [...b.at], held = [...hand()], palm = [...m.current.world.rotation[bone('hand_r')]] as unknown as Quat, turn = [...b.turn!] as unknown as Quat, step = 0, slide = 0, round = 0
  const down = m.putDown()
  until(m, down, () => {
    low = Math.min(low, b.at[1])
    up = Math.max(up, b.at[1] - low)
    step = Math.max(step, Math.abs(b.at[1] - was[1]))
    // what it goes further than the hand that has it
    slide = Math.max(slide, Math.hypot(b.at[0] - was[0], b.at[2] - was[2]) - Math.hypot(...hand().map((v, k) => v - held[k])))
    // and what it turns more than that
    round = Math.max(round, turned(b.turn!, turn) - turned(m.current.world.rotation[bone('hand_r')], palm))
    was = [...b.at]
    held = [...hand()]
    palm = [...m.current.world.rotation[bone('hand_r')]] as unknown as Quat
    turn = [...b.turn!] as unknown as Quat
  })
  expect(down.state).toBe('done')
  expect(b.at[1]).toBeCloseTo(size[1] / 2, 2)
  expect(up).toBeLessThan(0.06)
  expect(step).toBeLessThan(0.035)
  expect(slide).toBeLessThan(0.012)
  expect(round).toBeLessThan(6)
  expect(turned(b.turn!, [0, Math.sin(b.yaw / 2), 0, Math.cos(b.yaw / 2)])).toBeLessThan(0.5)
})

test.each(['put', 'take'] as const)('on the stairs nothing is %s: the answer says so, and they go on up', (what) => {
  const m = someone(), t = tin()
  if (what === 'put') until(m, m.asks('pick', t))
  m.command({ action: 'stairs', direction: 'up', riser: 0.17, count: 8 })
  go(m, 3.5)
  expect(m.current.state).toBe('up')
  const is = what === 'put' ? m.putDown() : m.asks('pick', t)
  expect(is.state).toBe('refused')
  expect(is.error?.message).toMatch(/stairs/)
  const y = m.current.step.l.y
  go(m, 1.5)
  expect(m.current.step.l.y).toBeGreaterThan(y)
})

describe('something light is worked out a little in each tick', () => {
  test.each(WHO)('by %s, to take it and to lay it down, standing and out of a walk', (who) => {
    const m = someone(FIVE[who] as PersonPatch), posed = vi.spyOn(Room.prototype, 'joints'), each: number[] = []
    try {
      const counts = () => { each.push(posed.mock.calls.length); posed.mockClear() }
      for (const walks of [false, true]) {
        const up = m.asks('pick', tin())
        counts()
        until(m, up, counts)
        expect(up.state).toBe('done')
        if (walks) { m.command({ action: 'walk' }); go(m, 3, counts) }
        const down = m.putDown()
        counts()
        until(m, down, counts)
        expect(down.state).toBe('done')
      }
      expect(Math.max(...each)).toBeLessThan(150)
    } finally { posed.mockRestore() }
  })
  test.each(WHO)('and %s sets about it within 0.6 s', (who) => {
    const m = someone(FIVE[who] as PersonPatch), up = m.asks('pick', tin())
    let ticks = 0
    for (; ticks < 5 * FPS && up.state === 'thinks'; ticks++) m.advance(1 / FPS)
    expect(up.state).toBe('goes')
    expect(ticks / FPS).toBeLessThan(0.6)
  })
})
