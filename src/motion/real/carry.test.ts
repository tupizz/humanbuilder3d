/**
 * Somebody lifts a box, walks with it in both hands, stops and stands. Written before the movement was, from what could go wrong:
 * hands that leave the box or slide along it, a box in the thighs or the belly, one that jumps where one movement hands over to the
 * next, feet that slide under the weight, 2 and 15 kg that look alike, weights that are not over the feet, a box left behind in a bend,
 * and orders nobody with both hands full can follow.
 */
import { describe, expect, test, vi } from 'vitest'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { known } from '../analyse.ts'
import type { Command } from '../mover.ts'
import { FIVE } from '../scenarios.ts'
import { createRig } from '../solver.ts'
import { Room, type Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import { FPS, deg, SMALL, LARGE, LIFTED, SKIN, WHO, BOTH, over } from './testing-carry.ts'

/** how much is worked out in each tick until somebody has made up their mind about a box, counted in bodies posed for it: about 0.03 ms each */
function asked(name: string, size: Vec3, mass: number, up = false) {
  const own = createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch), rig = createRig(measure(own)), m = new People(rig, own, known, drawOf(1)), box: Thing = { size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  const posed = vi.spyOn(Room.prototype, 'joints'), each: number[] = []
  try {
    const count = () => { each.push(posed.mock.calls.length); posed.mockClear() }, wish = m.asks('lift', box, up)
    count()
    while (wish.state === 'thinks' && each.length < 5 * FPS) m.advance(1 / FPS), count()
    return { m, box, wish, each }
  } finally { posed.mockRestore() }
}
describe('whoever is asked to take a box makes up their mind while the page goes on', () => {
  test.each(WHO)('%s: in pieces, and lifts it then', (name) => {
    for (const [, size, mass] of BOTH) {
      const { m, box, wish, each } = asked(name, size, mass)
      expect(wish.state).toBe('goes')
      expect(Math.max(...each)).toBeLessThan(150)
      expect(each.length).toBeLessThan(0.6 * FPS)
      m.advance(8)
      expect(box.at[1]).toBeGreaterThan(0.6)
    }
  })
  test.each(WHO)('%s: in pieces too when it is too wide, and says how wide one may be', (name) => {
    for (const w of [0.95, 1.6]) for (const mass of [2, 14]) {
      const size: Vec3 = [w, 0.34, 0.34], { m, box, wish, each } = asked(name, size, mass)
      expect(Math.max(...each)).toBeLessThan(150)
      expect(each.length).toBeLessThan(FPS)
      if (w === 0.95 && wish.state === 'goes') continue
      expect(wish.state).toBe('refused')
      const said = Number(/too wide for these arms: up to (\d+) cm/.exec(wish.error!.message)?.[1]) / 100
      expect(said).toBeGreaterThan(0.45)
      expect(said).toBeLessThan(w)
      expect(asked(name, [said - 0.01, 0.34, 0.34], mass).wish.state).toBe('goes')
      expect(box.at).toEqual([0, 0, 0])
      m.command({ action: 'walk' })
      m.advance(4)
      expect(m.current.speed).toBeGreaterThan(0.6)
    }
  })
  test('what is too heavy is refused at once, with the weight that would do', () => {
    const said = (name: string) => {
      const { wish, each } = asked(name, SMALL, 60)
      expect(wish.state).toBe('refused')
      expect(each).toEqual([0])
      return Number(/too heavy for this person: up to (\d+) kg/.exec(wish.error!.message)?.[1])
    }
    // no more than what is recommended for anybody at work, less for whoever weighs less, and what the page has can be lifted by all five
    for (const name of WHO) { expect(said(name)).toBeLessThanOrEqual(23); expect(said(name)).toBeGreaterThanOrEqual(15); expect(asked(name, SMALL, said(name)).wish.state).toBe('goes') }
    expect(said('small')).toBeLessThan(said('man'))
  })
  test('whoever uses the library says how much somebody lifts', () => {
    const own = createPerson(1, FIVE.man as PersonPatch), m = new People(createRig(measure(own)), own, known, drawOf(1)), box: Thing = { size: SMALL, mass: 26, at: [0, 0, 0], yaw: 0, roll: 0 }
    m.advance(1 / FPS)
    expect(m.asks('lift', box).error?.message).toMatch(/too heavy/)
    m.lifts = { mass: 30, share: 0.6 }
    m.asks('lift', box)
    m.advance(8)
    expect(box.at[1]).toBeGreaterThan(0.6)
  })
  // four recordings bend in four ways: whichever comes next, the same body gives the same answer
  test.each(WHO)('%s: the same every time they are asked', (name) => {
    const own = createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch), rig = createRig(measure(own)), m = new People(rig, own, known, drawOf(1))
    m.advance(1 / FPS)
    const answer = (w: number, mass: number) => { try { m.prepare('lift', { size: [w, 0.34, 0.34], mass, at: [0, 0, 0], yaw: 0, roll: 0 }); return 'yes' } catch (e) { return (e as Error).message } }
    for (const mass of [2, 14]) for (const w of [0.46, 0.7, 1.1]) expect(new Set([1, 2, 3, 4].map(() => answer(w, mass))).size).toBe(1)
  })
  // the head stayed level for more than a second after somebody had been asked, as if they had not heard
  test.each(WHO)('%s: their eyes on the box, from when they are asked until the hands are at it', (name) => {
    for (const [, size, mass] of BOTH) {
      const own = createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch), m = new People(createRig(measure(own)), own, known, drawOf(1)), down: number[] = []
      m.advance(1)
      const box: Thing = { size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }, wish = m.asks('lift', box), first = () => ['pelvis', 'spine', 'neck', 'head'].reduce((sum, n) => sum + ((n === 'pelvis' ? m.current.angles.pelvis?.tilt : m.current.angles[n as 'spine']?.flex) ?? 0), 0) / deg
      const lifts = () => wish.state === 'goes' && over(box) > 0.02
      while (!lifts() && down.length < 6 * FPS) down.push(first()), m.advance(1 / FPS)
      expect(down[0.5 * FPS] - down[0]).toBeGreaterThan(12)
      expect(down[FPS] - down[0]).toBeGreaterThan(20)
      let most = -90
      for (const v of down) { most = Math.max(most, v); expect(most - v).toBeLessThan(5) }
      const speed = down.slice(1).map((v, i) => (v - down[i]) * FPS)
      // heads turn towards what they are to see at up to some 150 degrees a second
      expect(Math.max(...speed)).toBeLessThan(150)
      expect(Math.max(...speed.slice(1).map((v, i) => Math.abs(v - speed[i])))).toBeLessThan(40)
    }
  })
  test('another order meanwhile takes its place, and the eyes come up again', () => {
    const own = createPerson(1, FIVE.man as PersonPatch), m = new People(createRig(measure(own)), own, known, drawOf(1)), box: Thing = { size: LARGE, mass: 15, at: [0, 0, 0], yaw: 0, roll: 0 }
    m.advance(1 / FPS)
    const wish = m.asks('lift', box)
    m.advance(1 / FPS)
    expect(wish.state).toBe('thinks')
    m.command({ action: 'walk' })
    m.advance(4)
    expect(wish.state).toBe('dropped')
    expect(Math.abs(((m.current.angles.neck?.flex ?? 0) + (m.current.angles.head?.flex ?? 0)) / deg)).toBeLessThan(20)
    expect(m.current.speed).toBeGreaterThan(0.6)
    expect(box.at[1]).toBeLessThan(0.3)
  })
})

// arms differ by several centimetres among people of one height: one woman of 1.50 m and 47 kg refused what another one took
test('nobody of 1.50 m refuses 15 kg for the width of the box, whatever arms they have', () => {
  const refused: string[] = []
  for (let seed = 1; seed <= 16; seed++) {
    const own = createPerson(seed, { sex: 0, age: 25, fat: 0.24, height: 1.5 }), m = new People(createRig(measure(own)), own, known, drawOf(seed))
    m.advance(1 / FPS)
    try { m.prepare('lift', { size: LARGE, mass: 15, at: [0, 0, 0], yaw: 0, roll: 0 }) } catch (e) { refused.push(`${seed}: ${(e as Error).message}`) }
  }
  expect(refused).toEqual([])
}, SKIN)
test.each([[{ action: 'run' }], [{ action: 'stairs', direction: 'up' }], [{ action: 'crouch' }]] as [Command][])('with both hands full nobody follows %o: the order is refused and the box stays', (order) => {
  const own = createPerson(1, FIVE.man), rig = createRig(measure(own)), m = new People(rig, own, known, drawOf(1)), box: Thing = { size: SMALL, mass: 2, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box)
  m.act()
  m.advance(LIFTED)
  m.command({ action: 'walk' })
  m.advance(3)
  expect(() => m.command(order)).toThrow(/hands/)
  const z = box.at[2]
  m.advance(2)
  expect(box.at[2] - z).toBeGreaterThan(1)
  expect(box.at[1]).toBeGreaterThan(0.7)
})

test('whoever is told to walk while the box is on its way up goes once it is up', () => {
  const own = createPerson(1, FIVE.man), rig = createRig(measure(own)), m = new People(rig, own, known, drawOf(1)), box: Thing = { size: SMALL, mass: 2, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box)
  m.act()
  m.advance(1.5)
  const from = m.current.com[2]
  m.command({ action: 'walk' })
  m.advance(8)
  expect(box.at[1]).toBeGreaterThan(0.7)
  expect(m.current.com[2] - from).toBeGreaterThan(3)
})
