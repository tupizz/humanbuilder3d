/**
 * Somebody lifts a box, walks with it in both hands, stops and stands. Written before the movement was, from what could go wrong:
 * hands that leave the box or slide along it, a box in the thighs or the belly, one that jumps where one movement hands over to the
 * next, feet that slide under the weight, 2 and 15 kg that look alike, weights that are not over the feet, a box left behind in a bend,
 * and orders nobody with both hands full can follow.
 */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import { rotate } from '../../body/quat.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { known, slide, type Moment } from '../analyse.ts'
import type { Command, Frame } from '../mover.ts'
import { FIVE } from '../scenarios.ts'
import { createRig, type Rig } from '../solver.ts'
import type { Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { handFrame } from './hand.ts'
import { People } from './people.ts'

const FPS = 60, SIDES = ['l', 'r'] as const, deg = Math.PI / 180
const SMALL: Vec3 = [0.32, 0.24, 0.24], LARGE: Vec3 = [0.46, 0.34, 0.34]
interface Now { frame: Frame; box: Thing; soles: Moment['soles'] }
interface Film { rig: Rig; now: Now[]; /** when the walk was asked for, and the stop, ticks */ walk: number; stop: number; person: People }

const LIFTED = 6, WALKED = 6
const films = new Map<string, Film>()
/** lifts, walks for six seconds and stops */
function film(name: string, size: Vec3, mass: number, during: [number, Command][] = [], seed = 1): Film {
  const key = JSON.stringify([name, size, mass, during, seed]), had = films.get(key)
  if (had) return had
  const own = createPerson(seed, FIVE[name as keyof typeof FIVE] as PersonPatch), rig = createRig(measure(own)), person = new People(rig, own, known, drawOf(seed)), box: Thing = { size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }
  person.advance(1 / FPS)
  person.prepare('lift', box)
  person.act()
  const orders: [number, Command][] = [[LIFTED, { action: 'walk' }], ...during, [LIFTED + WALKED, { action: 'stop' }]], now: Now[] = []
  for (let i = 0; i < (LIFTED + WALKED + 5) * FPS; i++) {
    while (orders.length && orders[0][0] * FPS <= i) person.command(orders.shift()![1])
    const frame = person.advance(1 / FPS)
    now.push({ frame, box: { ...box, at: [...box.at] }, soles: person.soles() })
  }
  const out = { rig, now, walk: LIFTED * FPS, stop: (LIFTED + WALKED) * FPS, person }
  films.set(key, out)
  return out
}
/** a point seen from the middle of the box: to its left, up and ahead */
const into = (b: Thing, p: Vec3): Vec3 => { const [x, y, z] = p.map((v, k) => v - b.at[k]), c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [x * c - z * s, y, x * s + z * c] }
const palmOf = (rig: Rig, f: Frame, s: 'l' | 'r'): Vec3 => { const h = handFrame(rig, s), k = bone(`hand_${s}`), on = rotate(f.world.rotation[k], [0, 1, 2].map((c) => (h.d[c] * 0.62 - h.u[c] * 0.36) * h.palm) as Vec3); return f.world.position[k].map((v, c) => v + on[c]) as Vec3 }

/** how far each palm is from the side of the box, and how far it wanders on it, metres */
function hands({ rig, now, walk }: Film) {
  let off = 0, wander = 0
  for (const s of SIDES) {
    const first = into(now[walk].box, palmOf(rig, now[walk].frame, s))
    for (const m of now.slice(walk)) {
      const p = into(m.box, palmOf(rig, m.frame, s))
      off = Math.max(off, Math.abs(Math.abs(p[0]) - m.box.size[0] / 2))
      wander = Math.max(wander, Math.hypot(p[1] - first[1], p[2] - first[2]))
    }
  }
  return { off, wander }
}
/** the least air between the box and the thighs, and the box and the line from hips to chest, metres; the flesh is taken off by the girth of the leg and the depth of the trunk */
function room({ rig, now, walk }: Film) {
  const g = rig.measures.girth, m = rig.measures.depth
  let thigh = Infinity, trunk = Infinity
  const gap = (b: Thing, p: Vec3) => Math.hypot(...into(b, p).map((v, k) => Math.max(0, Math.abs(v) - b.size[k] / 2)))
  for (const { frame, box } of now.slice(walk)) {
    const at = (n: string) => frame.world.position[bone(n)]
    for (const s of SIDES) for (let i = 0; i <= 10; i++) {
      const u = i / 10, p = at(`thigh_${s}`).map((v, k) => v + (at(`calf_${s}`)[k] - v) * u) as Vec3
      thigh = Math.min(thigh, gap(box, p) - (g.thigh + (g.lowerThigh - g.thigh) * u) / (2 * Math.PI))
    }
    for (let i = 0; i <= 10; i++) { const p = at('spine_01').map((v, k) => v + (at('spine_03')[k] - v) * (i / 10)) as Vec3; trunk = Math.min(trunk, gap(box, p) - m.waist * 0.45) }
  }
  return { thigh, trunk }
}
/** the hardest push on the box, in g, and the hardest change of it from one tick to the next */
function jolts({ now, walk }: Film) {
  let push = 0, snap = 0, was = [0, 0, 0]
  for (let i = walk + 1; i < now.length - 1; i++) {
    const a = [0, 1, 2].map((k) => ((now[i + 1].box.at[k] - 2 * now[i].box.at[k] + now[i - 1].box.at[k]) * FPS * FPS) / 9.81)
    push = Math.max(push, Math.hypot(...a))
    if (i > walk + 1) snap = Math.max(snap, Math.hypot(...a.map((v, k) => v - was[k])))
    was = a
  }
  return { push, snap }
}
/** over whole strides of the walk: how far the trunk leans ahead, degrees, how much the chest turns on the hips, and the length and time of a step */
function gait({ now, walk, stop }: Film) {
  const lands = now.flatMap((m, i) => (i > walk + 2.5 * FPS && i < stop && m.frame.contact.l && !now[i - 1].frame.contact.l ? [i] : [])), [a, b] = [lands[0], lands.at(-1)!], some = now.slice(a, b), n = lands.length - 1
  const lean = (f: Frame) => { const p = f.world.position, d = p[bone('spine_03')].map((v, k) => v - p[bone('pelvis')][k]); return Math.atan2(d[0] * Math.sin(f.heading) + d[2] * Math.cos(f.heading), d[1]) / deg }
  const twist = some.map((m) => m.frame.angles.spine!.twist! / deg), far = Math.hypot(...[0, 2].map((k) => now[b].frame.com[k] - now[a].frame.com[k]))
  return { lean: some.reduce((s, m) => s + lean(m.frame), 0) / some.length, twist: Math.max(...twist) - Math.min(...twist), step: far / (2 * n), time: (b - a) / FPS / (2 * n), speed: far / ((b - a) / FPS) }
}

const WHO = Object.keys(FIVE), BOTH = [['small box of 2 kg', SMALL, 2], ['large box of 15 kg', LARGE, 15]] as const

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

describe.each(BOTH)('with a %s', (_, size, mass) => {
  test.each(WHO)('%s goes on and the box goes along, in both hands', (name) => {
    const f = film(name, size, mass), { off, wander } = hands(f), [a, b] = [f.now[f.walk], f.now.at(-1)!]
    expect(b.box.at[2] - a.box.at[2]).toBeGreaterThan(3)
    // thickness of a palm by the bones alone: the skin itself is held against the box by tools/base-movimento/checks-acts.ts
    expect(off).toBeLessThan(0.01)
    expect(wander).toBeLessThan(0.012)
  })
  test.each(WHO)('%s keeps it out of thighs and belly', (name) => {
    const { thigh, trunk } = room(film(name, size, mass))
    expect(thigh).toBeGreaterThan(0)
    expect(trunk).toBeGreaterThan(0)
  })
  test.each(WHO)('%s does not jolt it, on the way or where one movement goes over into the next', (name) => {
    const { push, snap } = jolts(film(name, size, mass))
    // the body itself is pushed by up to half its weight in a brisk walk
    expect(push).toBeLessThan(0.9)
    expect(snap).toBeLessThan(0.5)
  })
  test.each(WHO)('%s has feet that stay where they stand', (name) => {
    const f = film(name, size, mass)
    expect(slide(f.now.slice(f.walk) as unknown as Moment[])).toBeLessThan(0.005)
  })
  test.each(WHO)('%s stands with both weights over the feet afterwards', (name) => {
    const f = film(name, size, mass), { frame, box, soles } = f.now.at(-1)!, own = f.rig.measures.weight, z = (frame.com[2] * own + box.at[2] * mass) / (own + mass), all = SIDES.flatMap((s) => [soles[s].heel, soles[s].ball].map((p) => p[2]))
    expect(z).toBeGreaterThan(Math.min(...all))
    expect(z).toBeLessThan(Math.max(...all))
  })
})

// ten people with 13.6 kg, 19 % of their weight: strides 6 % quicker, the chest turned 3.8 of 8.7 degrees less (docs/carrying.md)
test.each(WHO)('%s walks otherwise with 15 kg than with 2', (name) => {
  const light = gait(film(name, SMALL, 2)), heavy = gait(film(name, SMALL, 15))
  expect(light.lean - heavy.lean).toBeGreaterThan(2)
  expect(light.lean - heavy.lean).toBeLessThan(9)
  expect(heavy.step / light.step).toBeLessThan(0.95)
  expect(heavy.time / light.time).toBeLessThan(0.98)
  expect(heavy.time / light.time).toBeGreaterThan(0.88)
  expect(heavy.speed / light.speed).toBeLessThan(0.99)
  expect(heavy.twist / light.twist).toBeLessThan(0.85)
})

test('the box goes round a bend with whoever carries it', () => {
  const f = film('man', SMALL, 2, [[LIFTED + 2.5, { action: 'turn', heading: Math.PI / 2 }]]), { off, wander } = hands(f), { frame, box } = f.now.at(-1)!
  expect(Math.abs(frame.heading - Math.PI / 2)).toBeLessThan(0.1)
  expect(Math.abs(box.yaw - frame.heading)).toBeLessThan(0.1)
  expect(box.at[0] - frame.com[0]).toBeGreaterThan(0.15)
  expect(off).toBeLessThan(0.01)
  expect(wander).toBeLessThan(0.012)
})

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
