/**
 * Somebody who has a box before the belly already is asked to take it to a shoulder: standing, or walking, which they stop for. Written before
 * it was possible, from what could go wrong: a box that jumps as it begins, hands that are not on it, feet that slide or step, somebody who
 * walks on, or waits for long, a box in the face, one that ends up elsewhere than after a lift that went all the way; a walk that is asked
 * for meanwhile and lost; a shoulder it does not fit on, which must leave them with the box where it was; and one that cannot be put down after.
 */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { known, slide, type Moment } from '../analyse.ts'
import type { Frame } from '../mover.ts'
import { FIVE } from '../scenarios.ts'
import { createRig } from '../solver.ts'
import type { Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'

const FPS = 60, SMALL: Vec3 = [0.32, 0.24, 0.24]
type Side = 'l' | 'r'
interface Now { frame: Frame; at: Vec3; soles: Moment['soles'] }
const at = (f: Frame, n: string) => f.world.position[bone(n)]
const seen = (f: Frame, p: Vec3, from: Vec3): Vec3 => { const x = p[0] - from[0], z = p[2] - from[2], c = Math.cos(f.heading), s = Math.sin(f.heading); return [x * c - z * s, p[1] - from[1], x * s + z * c] }
function start(name: string, mass: number, size = SMALL) {
  const own = createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch), rig = createRig(measure(own)), m = new People(rig, own, known, drawOf(1)), box: Thing = { size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }, now: Now[] = []
  const go = (s: number) => { for (let i = 0; i < s * FPS; i++) { const frame = m.advance(1 / FPS); now.push({ frame, at: [...box.at], soles: m.soles() }) } return now.length }
  m.advance(1 / FPS)
  m.prepare('lift', box)
  m.act()
  go(8)
  return { rig, m, box, now, go }
}
interface Film { rig: ReturnType<typeof createRig>; now: Now[]; size: Vec3; /** ticks: it is asked for, four walking steps with it up there, the stop, the word to put it down */ asked: number; walk: number; down: number }
const films = new Map<string, Film>()
/** `from` is what they do as they are asked: stand after the lift, stand after a walk, or walk */
function film(name: string, mass: number, side: Side, from: 'stand' | 'stopped' | 'walk'): Film {
  const key = [name, mass, side, from].join(), had = films.get(key)
  if (had) return had
  const { rig, m, box, now, go } = start(name, mass)
  if (from !== 'stand') (m.command({ action: 'walk' }), go(4))
  if (from === 'stopped') (m.command({ action: 'stop' }), go(4))
  const asked = now.length, wish = m.asks('lift', box, side)
  const walk = go(10)
  expect(wish.state).toBe('done')
  m.command({ action: 'walk' })
  go(4)
  m.command({ action: 'stop' })
  const down = go(4)
  m.putDown()
  go(12)
  const out = { rig, now, size: box.size, asked, walk, down }
  films.set(key, out)
  return out
}
const CASES = Object.keys(FIVE).flatMap((name) => [[name, 2, 'r', 'stand'], [name, 15, 'l', 'walk'], ...(name === 'man' || name === 'small' ? [[name, 15, 'r', 'stopped'], [name, 2, 'l', 'walk']] : [])]) as [string, number, Side, 'stand' | 'stopped' | 'walk'][]

describe.each(CASES)('%s with %d kg, to the %s, who had it and did this: %s', (name, mass, side, from) => {
  const the = () => film(name, mass, side, from)
  test('it comes to that shoulder and stays while they walk', () => {
    const { now, walk, down, size, asked } = the(), g = side === 'l' ? 1 : -1
    for (const { frame, at: p } of now.slice(walk, down)) {
      expect(seen(frame, p, at(frame, 'neck_01'))[0] * g).toBeGreaterThan(0.1)
      const over = p[1] - size[1] / 2 - at(frame, `upperarm_${side}`)[1]
      expect(over).toBeGreaterThan(0)
      expect(over).toBeLessThan(0.1)
    }
    // on its way within a second and a half of having stopped: working it out, the hands, and no more
    const up = now.findIndex((n, i) => i > asked && n.at[1] > now[asked].at[1] + 0.1), stood = from === 'walk' ? now.findIndex((n, i) => i > asked && n.frame.contact.l && n.frame.contact.r && n.frame.speed < 0.15) : asked
    expect((up - stood) / FPS).toBeLessThan(2.2)
  })
  test('nothing jumps: box, hands, head, hips', () => {
    const { now, asked } = the(), all = now.slice(asked - FPS)
    // a hand is quicker: the free one in the middle of any way to a shoulder has 6.4 g, and both 8 as a small person comes up from a box that was put down
    for (const [of, limit] of [[({ at: p }: Now) => p, 6], ...['hand_l', 'hand_r', 'head', 'pelvis'].map((n) => [({ frame }: Now) => at(frame, n), n.startsWith('hand') ? 10 : 6])] as [(n: Now) => Vec3, number][]) {
      let most = 0
      for (let i = 1; i < all.length - 1; i++) most = Math.max(most, Math.hypot(...[0, 1, 2].map((k) => (of(all[i + 1])[k] - 2 * of(all[i])[k] + of(all[i - 1])[k]) * FPS * FPS)) / 9.81)
      expect(most).toBeLessThan(limit)
    }
  })
  test('both hands are on it until it lies there, and the face is free', () => {
    const { now, asked, walk, size } = the(), high = now[walk - 1].at[1]
    const rises = now.slice(asked, walk).filter((n) => n.at[1] < high - 0.04), diagonal = Math.hypot(...size) / 2
    for (const { frame, at: p } of rises) for (const h of ['hand_l', 'hand_r']) expect(Math.hypot(...at(frame, h).map((v, k) => v - p[k]))).toBeLessThan(diagonal + 0.12)
  })
  test('feet stay where they stand, and whoever stands does not step', () => {
    const { now, asked, walk } = the()
    expect(slide(now as unknown as Moment[])).toBeLessThan(0.005)
    if (from !== 'walk') for (const { frame } of now.slice(asked, walk)) expect(frame.contact).toEqual({ l: true, r: true })
  })
  test('it is put down after that', () => {
    const { now, size, rig } = the(), end = now.at(-1)!
    expect(end.at[1]).toBeCloseTo(size[1] / 2, 2)
    expect(at(end.frame, 'pelvis')[1]).toBeGreaterThan(0.95 * rig.measures.joints.hip[1])
  })
})
test('it ends where a lift that goes all the way ends', () => {
  const { now, walk } = film('man', 15, 'r', 'stopped'), own = createPerson(1, FIVE.man as PersonPatch), rig = createRig(measure(own)), m = new People(rig, own, known, drawOf(1)), box: Thing = { size: SMALL, mass: 15, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box, 'r')
  m.act()
  let f = m.advance(1 / FPS)
  for (let i = 0; i < 11 * FPS; i++) f = m.advance(1 / FPS)
  const a = seen(f, box.at, at(f, 'neck_01')), b = seen(now[walk - 1].frame, now[walk - 1].at, at(now[walk - 1].frame, 'neck_01'))
  expect(Math.hypot(...a.map((v, k) => v - b[k]))).toBeLessThan(0.02)
})
test('asked to walk before it has set off for the shoulder, they walk on with it before the belly', () => {
  const { m, box, go, now } = start('man', 15)
  m.command({ action: 'walk' })
  go(4)
  const wish = m.asks('lift', box, 'r')
  go(0.3)
  m.command({ action: 'walk' })
  const from = now.length
  go(4)
  expect(wish.state).toBe('dropped')
  const { frame, at: p } = now.at(-1)!
  expect(p[1]).toBeLessThan(at(frame, 'upperarm_r')[1] - 0.15)
  expect(Math.hypot(p[0] - now[from].at[0], p[2] - now[from].at[2])).toBeGreaterThan(2)
})
test('one that is too long for a shoulder is refused, and they still have it and walk', () => {
  const { m, box, go, now } = start('small', 5, [0.46, 0.3, 0.3])
  const wish = m.asks('lift', box, 'r')
  go(1)
  expect(wish.state).toBe('refused')
  expect(String(wish.error)).toMatch(/too long for this shoulder: up to \d+ cm/)
  const was = now.at(-1)!.at
  m.command({ action: 'walk' })
  go(3)
  expect(Math.hypot(...now.at(-1)!.at.map((v, k) => v - was[k]))).toBeGreaterThan(1)
  expect(Math.abs(now.at(-1)!.at[1] - was[1])).toBeLessThan(0.1)
})
test('another box is refused, and so is the one that is on a shoulder already', () => {
  const { m, box, go } = start('man', 2)
  expect(String(m.asks('lift', { ...box }, 'r').error)).toMatch(/put it down first/)
  m.asks('lift', box, 'r')
  go(8)
  expect(String(m.asks('lift', box, 'l').error)).toMatch(/put it down first/)
})
