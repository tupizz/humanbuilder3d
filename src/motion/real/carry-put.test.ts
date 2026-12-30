/** A heavy box is put down again: from wherever the walk ended, without standing about, and into empty hands. */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import { known, slide, type Moment } from '../analyse.ts'
import { FIVE } from '../scenarios.ts'
import { createRig } from '../solver.ts'
import type { Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import { FPS, SIDES, LARGE, LIFTED, into, palmOf, hands, jolts, WHO, BOTH, over, bears, presses, type Now, type Film } from './testing-carry.ts'

// feet stand closer after a walk than they did for the lift: somebody of 75 lacked 4 cm then, and stood there with the box as if nobody had asked
test.each([['small', 1.5], ['old', 2.2], ['old', 3], ['old', 3.7], ['man', 2.2], ['heavy', 3.7], ['tall', 2.2]] as const)('%s who has walked with a heavy box for %s s can always put it down', (name, walks) => {
  const own = createPerson(1, FIVE[name] as PersonPatch), m = new People(createRig(measure(own)), own, known, drawOf(1)), box: Thing = { size: LARGE, mass: 15, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box)
  m.act()
  m.advance(LIFTED)
  m.command({ action: 'walk' })
  m.advance(walks)
  m.putDown()
  m.advance(11)
  expect(box.at[1]).toBeCloseTo(LARGE[1] / 2, 3)
})

// Whoever had a heavy box stood there with it: while it was slow to rise and was up already, while hands went to its middle, and while they made up their mind how to set it down.
test.each([...WHO, 'small', 'small', 'man', 'old'].map((name, i) => [name, i < WHO.length ? 1 : i - 3] as const))('%s, %s, stands no longer than a second with a heavy box before the first step and after the last, and one hand has it all the time', (name, seed) => {
  const own = createPerson(seed, FIVE[name as keyof typeof FIVE] as PersonPatch), m = new People(createRig(measure(own)), own, known, drawOf(seed)), box: Thing = { size: LARGE, mass: 15, at: [0, 0, 0], yaw: 0, roll: 0 }, now: Now[] = []
  m.advance(1 / FPS)
  m.prepare('lift', box)
  m.act()
  const tick = () => { now.push({ frame: m.advance(1 / FPS), box: { ...box, at: [...box.at] }, soles: m.soles() }); return now.at(-1)! }
  while (now.length < 10 * FPS && !(box.at[1] > 0.7)) tick()
  const asked = now.length, aloft = (n: Now) => SIDES.some((s) => !n.frame.contact[s])
  m.command({ action: 'walk' })
  for (let steps = 0; steps < 2 && now.length < 20 * FPS; ) { const was = now.at(-1)!, n = tick(); steps += SIDES.filter((s) => n.frame.contact[s] && !was.frame.contact[s]).length }
  m.putDown()
  while (now.length < 30 * FPS && box.at[1] > LARGE[1] / 2 + 0.01) tick()
  const high = (n: Now) => n.box.at[1], off = now.findIndex((n, i) => i > asked && aloft(n)), last = now.findLastIndex(aloft), top = Math.max(...now.slice(last).map(high))
  expect((off - now.findIndex((n, i) => i >= asked && high(n) > high(now[off]) - 0.05)) / FPS).toBeLessThan(1.1)
  expect((now.findIndex((n, i) => i > last && high(n) < top - 0.05) - last) / FPS).toBeLessThan(1.25)
  for (const n of now.slice(asked, last + 1)) expect(SIDES.some((s) => bears(n, s))).toBe(true)
})

describe.each(BOTH)('put down, a %s', (_, size, mass) => {
  test.each(WHO)('%s stops, sets it on the floor and stands up again with free hands', (name) => {
    const own = createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch), rig = createRig(measure(own)), m = new People(rig, own, known, drawOf(1)), box: Thing = { size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }, now: Now[] = []
    m.advance(1 / FPS)
    m.prepare('lift', box)
    m.act()
    m.advance(LIFTED)
    m.command({ action: 'walk' })
    m.advance(3)
    const tall = m.current.world.position[bone('head')][1], had = box.place?.[1]
    m.putDown()
    for (let i = 0; i < 11 * FPS; i++) now.push({ frame: m.advance(1 / FPS), box: { ...box, at: [...box.at] }, soles: m.soles() })
    const lies = now.findIndex((n) => n.box.at[1] < size[1] / 2 + 0.0005), { frame } = now.at(-1)!
    expect(lies).toBeGreaterThan(FPS)
    // nobody stands there looking at it: it is on its way down soon after they begin, and hands that have to move below it did so before
    const begins = now.findIndex((n) => n.frame.state === 'crouch'), goes = now.findIndex((n, i) => i > begins && n.box.at[1] < now[begins].box.at[1] - 0.05)
    expect((goes - begins) / FPS).toBeLessThan(2)
    // it never goes into the floor, and once it lies there nothing moves it
    expect(Math.min(...now.map((n) => n.box.at[1]))).toBeGreaterThan(size[1] / 2 - 0.0005)
    expect(Math.max(...now.slice(lies).map((n) => Math.hypot(...n.box.at.map((v, k) => v - now[lies].box.at[k]))))).toBeLessThan(0.001)
    // before the toes, not on them
    const toes = Math.max(...SIDES.map((s) => m.soles()[s].toe[2]))
    expect(box.at[2] - size[2] / 2).toBeGreaterThan(toes)
    expect(frame.world.position[bone('head')][1]).toBeGreaterThan(tall - 0.05)
    for (const s of SIDES) expect(Math.hypot(...frame.world.position[bone(`hand_${s}`)].map((v, k) => v - box.at[k]))).toBeGreaterThan(0.4)
    // in both hands until it lies there, and neither thrown nor dropped
    const f: Film = { rig, now: now.slice(0, lies), walk: 0, stop: 0, person: m }, { off, wander } = hands(f), { push, snap } = jolts({ ...f, now })
    if (mass < 10) { expect(off).toBeLessThan(0.012); expect(wander).toBeLessThan(0.02) }
    // below a heavy one the palms turn on its edge as the arms get long: they bear it all the way, and do not go along it but for hands that go back to where they took it, one at a time
    else {
      const down = f.now.filter((n) => n.box.roll === 0 && over(n.box) > 0.045), along = SIDES.map((s) => down.map((n) => into(n.box, palmOf(rig, n.frame, s))[2])), moves = along.map((z) => z.map((v, i) => i > 0 && Math.abs(v - z[i - 1]) * FPS > 0.05))
      for (const [i, n] of down.entries()) {
        expect(SIDES.some((s) => bears(n, s))).toBe(true)
        for (const [k, s] of SIDES.entries()) if (!moves[k][i]) expect(bears(n, s) || presses(f, n, s)).toBe(true)
        expect(moves[0][i] && moves[1][i]).toBe(false)
      }
      if (box.place![0] === had) for (const z of along) expect(Math.max(...z) - Math.min(...z)).toBeLessThan(0.015)
    }
    expect(push).toBeLessThan(0.9)
    expect(snap).toBeLessThan(0.5)
    expect(slide(now as unknown as Moment[])).toBeLessThan(0.005)
    expect(() => m.command({ action: 'run' })).not.toThrow()
  })
})
