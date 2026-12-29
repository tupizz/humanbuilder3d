/**
 * Somebody lifts a box, walks with it in both hands, stops and stands. Written before the movement was, from what could go wrong:
 * hands that leave the box or slide along it, a box in the thighs or the belly, one that jumps where one movement hands over to the
 * next, feet that slide under the weight, 2 and 15 kg that look alike, weights that are not over the feet, a box left behind in a bend,
 * and orders nobody with both hands full can follow.
 */
import { describe, expect, test, vi } from 'vitest'
import { bone, BONES } from '../../body/skeleton.ts'
import { rotate } from '../../body/quat.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { figure } from '../../../tools/preview/subjects/learned.ts'
import { known, slide, type Moment } from '../analyse.ts'
import type { Command, Frame } from '../mover.ts'
import { FIVE } from '../scenarios.ts'
import { createRig, type Rig } from '../solver.ts'
import { Room, type Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { handFrame } from './hand.ts'
import { People } from './people.ts'

const FPS = 60, SIDES = ['l', 'r'] as const, deg = Math.PI / 180
const SMALL: Vec3 = [0.32, 0.24, 0.24], LARGE: Vec3 = [0.46, 0.34, 0.34]
interface Now { frame: Frame; box: Thing; soles: Moment['soles'] }
interface Film { rig: Rig; now: Now[]; /** when the walk was asked for, and the stop, ticks */ walk: number; stop: number; person: People }

const LIFTED = 7.5, WALKED = 6
/** milliseconds for what looks at the whole skin many times over, on a machine that has other things to do */
const SKIN = 240_000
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
const into = (b: Thing, p: Vec3): Vec3 => { const [x, y, z] = p.map((v, k) => v - b.at[k]), c = Math.cos(b.yaw), s = Math.sin(b.yaw), u = x * c - z * s, r = Math.cos(b.roll), t = Math.sin(b.roll); return [u * r + y * t, y * r - u * t, x * s + z * c] }
const palmOf = (rig: Rig, f: Frame, s: 'l' | 'r'): Vec3 => { const h = handFrame(rig, s), k = bone(`hand_${s}`), on = rotate(f.world.rotation[k], [0, 1, 2].map((c) => (h.d[c] * 0.62 - h.u[c] * 0.36) * h.palm) as Vec3); return f.world.position[k].map((v, c) => v + on[c]) as Vec3 }

/** how far each palm is from the box, and how far it wanders on it, metres */
function hands({ rig, now, walk }: Film) {
  let off = 0, wander = 0
  for (const s of SIDES) {
    const first = into(now[walk].box, palmOf(rig, now[walk].frame, s))
    for (const m of now.slice(walk)) {
      const p = into(m.box, palmOf(rig, m.frame, s))
      const out = p.map((v, k) => Math.abs(v) - m.box.size[k] / 2)
      off = Math.max(off, Math.abs(Math.hypot(...out.map((v) => Math.max(0, v))) + Math.min(0, Math.max(...out))))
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
    expect(off).toBeLessThan(0.012)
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
    expect(snap).toBeLessThan(0.4)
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

const FINGERS = ['index', 'middle', 'ring', 'pinky']
/** from the frame of the box: the ends of the fingers, which go on a little beyond their last joint */
const tips = ({ frame, box }: Now, s: 'l' | 'r') => FINGERS.map((d) => { const p = frame.world.position, [a, b] = [p[bone(`${d}_02_${s}`)], p[bone(`${d}_03_${s}`)]]; return into(box, b.map((v, k) => v + 0.8 * (v - a[k])) as Vec3) })
/** degrees between the forearm and a plumb line */
const steep = ({ frame }: Now, s: 'l' | 'r') => { const p = frame.world.position, d = p[bone(`hand_${s}`)].map((v, k) => v - p[bone(`lowerarm_${s}`)][k]); return Math.acos(-d[1] / Math.hypot(...d)) / deg }

// what tells 15 kg from 2 at a glance: the hands bear it from below, on arms that hang more, with the box at the body
test.each(WHO)('%s bears 15 kg from below, and holds 2 kg by its sides', (name) => {
  for (const size of [SMALL, LARGE]) {
    const heavy = film(name, size, 15), light = film(name, size, 2), h = size[1] / 2, w = size[0] / 2
    for (const s of SIDES) {
      const some = (f: Film) => f.now.slice(f.walk).filter((_, i) => i % 6 === 0), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
      for (const m of some(heavy)) {
        expect(into(m.box, palmOf(heavy.rig, m.frame, s))[1]).toBeLessThan(-h + 0.03)
        for (const [x, y] of tips(m, s)) { expect(y).toBeLessThan(-h); expect(Math.abs(x)).toBeLessThan(w) }
      }
      for (const m of some(light)) expect(into(m.box, palmOf(light.rig, m.frame, s))[1]).toBeGreaterThan(-h + 0.08)
      expect(mean(some(light).map((m) => steep(m, s))) - mean(some(heavy).map((m) => steep(m, s)))).toBeGreaterThan(4)
    }
    // against the belly, not before it
    expect(room(heavy).trunk).toBeLessThan(0.085)
  }
})

/** how far over the floor the lowest corner of a box is */
const over = (b: Thing) => b.at[1] - (b.size[1] / 2) * Math.cos(b.roll) - (b.size[0] / 2) * Math.abs(Math.sin(b.roll))
/** what a hand does for the box: fingers under it, or the palm on its side with the fingers along it */
const bears = (m: Now, s: 'l' | 'r') => tips(m, s).filter(([x, y]) => y < -m.box.size[1] / 2 && Math.abs(x) < m.box.size[0] / 2).length >= 2
const presses = (f: Film, m: Now, s: 'l' | 'r') => { const p = into(m.box, palmOf(f.rig, m.frame, s)); return Math.abs(Math.abs(p[0]) - m.box.size[0] / 2) < 0.012 && Math.abs(p[1]) < m.box.size[1] / 2 && Math.abs(p[2]) < m.box.size[2] / 2 }

test.each(WHO)('%s never has a box in the air that nobody holds', (name) => {
  for (const size of [SMALL, LARGE]) for (const mass of [2, 15]) {
    const f = film(name, size, mass), up = f.now.filter((m) => over(m.box) > 0.002)
    expect(up.length).toBeGreaterThan(8 * FPS)
    for (const m of up) expect(bears(m, 'l') || bears(m, 'r') || (presses(f, m, 'l') && presses(f, m, 'r'))).toBe(true)
    // a heavy one leaves the floor on both
    if (mass > 10) for (const m of up.filter((m) => over(m.box) > 0.05)) for (const s of SIDES) expect(bears(m, s)).toBe(true)
    // it is tipped on the floor, not through it
    expect(Math.min(...f.now.map((m) => over(m.box)))).toBeGreaterThan(-0.0005)
  }
})
test('a box in the air between two hands that let go is seen', () => {
  const f = film('man', LARGE, 15), m = f.now.find((n) => over(n.box) > 0.3)!
  expect(bears(m, 'l')).toBe(true)
  const none = { ...m, box: { ...m.box, at: [m.box.at[0], m.box.at[1], m.box.at[2] + 0.4] as Vec3, size: [0.3, 0.34, 0.34] as Vec3 } }
  expect(bears(none, 'l') || bears(none, 'r') || (presses(f, none, 'l') && presses(f, none, 'r'))).toBe(false)
})

test.each(WHO)('%s has no finger in the air', (name) => {
  for (const [, size, mass] of BOTH) {
    const f = film(name, size, mass)
    for (const m of f.now.slice(f.walk).filter((_, i) => i % 6 === 0)) for (const s of SIDES) for (const p of tips(m, s)) expect(Math.hypot(...p.map((v, k) => Math.max(0, Math.abs(v) - size[k] / 2)))).toBeLessThan(0.025)
  }
}, SKIN)

// it comes up with the body, in the hands that took it: whoever goes off has it where it stays
test.each(WHO)('%s has the box up before they go, no faster than its weight allows', (name) => {
  for (const [, size, mass] of BOTH) {
    const { now, walk } = film(name, size, mass), hips = (m: Now) => m.box.at[1] - (m.frame.world.position[bone('thigh_l')][1] + m.frame.world.position[bone('thigh_r')][1]) / 2
    expect(Math.max(...now.slice(walk).map(hips)) - hips(now[walk])).toBeLessThan(0.05)
    expect(Math.max(...now.slice(1).map((m, i) => (m.box.at[1] - now[i].box.at[1]) * FPS))).toBeLessThan(mass > 10 ? 0.8 : 1.5)
  }
})

/** on the skin, from the moment the hands are at the box until it is up, metres: the least air between it and face, head and neck, and how deep anything is in it */
const HEAD = ['head', 'neck_01', 'neck_02']
function skin(name: string, { now, walk }: Film, seed = 1) {
  const f = figure(createPerson(seed, FIVE[name as keyof typeof FIVE] as PersonPatch)), { skinIndex, skinWeight } = f.joined, own: number[] = []
  for (let v = 0; v < skinWeight.length / 4; v++) { let k = 0; for (let i = 1; i < 4; i++) if (skinWeight[4 * v + i] > skinWeight[4 * v + k]) k = i; if (HEAD.includes(BONES[skinIndex[4 * v + k]])) own.push(3 * v) }
  const out = (b: Thing, p: Float32Array, v: number) => into(b, [p[v], p[v + 1], p[v + 2]]).map((x, k) => Math.abs(x) - b.size[k] / 2), taken = now.findIndex((m) => over(m.box) > 0.002) - 20
  let face = Infinity, inside = 0
  for (const { frame, box } of now.slice(taken, walk).filter((_, i) => i % 8 === 0)) {
    const p = f.pose(frame.pose).positions
    for (const v of own) face = Math.min(face, Math.hypot(...out(box, p, v).map((x) => Math.max(0, x))))
    for (let v = 0; v < p.length; v += 3) inside = Math.max(inside, -Math.max(...out(box, p, v)))
  }
  return { face, inside }
}
/** how near the rear of a box comes to the skin of the thighs on its way from the knees to the hips, metres */
function rests(name: string, { now, walk }: Film) {
  const f = figure(createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch)), { skinIndex, skinWeight } = f.joined, own: number[] = []
  for (let v = 0; v < skinWeight.length / 4; v++) { let k = 0; for (let i = 1; i < 4; i++) if (skinWeight[4 * v + i] > skinWeight[4 * v + k]) k = i; if (BONES[skinIndex[4 * v + k]].startsWith('thigh')) own.push(3 * v) }
  let near = Infinity
  for (const { frame, box } of now.slice(0, walk).filter((m, i) => i % 4 === 0 && over(m.box) > 0.15 && over(m.box) < 0.5)) {
    const p = f.pose(frame.pose).positions
    for (const v of own) near = Math.min(near, Math.hypot(...into(box, [p[v], p[v + 1], p[v + 2]]).map((x, k) => Math.max(0, Math.abs(x) - box.size[k] / 2))))
  }
  return near
}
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

/** degrees the line from hips to shoulders leans, and the elbows are bent */
const trunk = ({ frame }: Now) => { const p = frame.world.position, v = [0, 1, 2].map((k) => p[bone('upperarm_l')][k] + p[bone('upperarm_r')][k] - p[bone('thigh_l')][k] - p[bone('thigh_r')][k]); return Math.acos(v[1] / Math.hypot(...v)) / deg }
const elbows = ({ frame }: Now) => SIDES.reduce((sum, s) => { const p = frame.world.position, [a, b, c] = ['upperarm', 'lowerarm', 'hand'].map((n) => p[bone(`${n}_${s}`)]), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - b[k]); return sum + Math.acos(u.reduce((t, v, k) => t + v * w[k], 0) / Math.hypot(...u) / Math.hypot(...w)) / deg / 2 }, 0)

// a box that was up before the trunk came to the chin of a short woman and of somebody of 75
test.each(WHO)('%s keeps face and neck off a box that comes up, and arms and body out of it', (name) => {
  for (const [, size, mass] of BOTH) {
    const { face, inside } = skin(name, film(name, size, mass))
    // the two whose arms are shortest for the large one bend so low that it passes 3 to 4 cm before the chin
    expect(face).toBeGreaterThan(size === LARGE && (name === 'small' || name === 'old') ? 0.029 : 0.05)
    expect(inside).toBeLessThan(0.01)
  }
}, SKIN)
/** while a box is in the air: how far its middle is ahead of the fingertips below it, of its depth, and how far a palm goes along it, metres */
function bearing({ rig, now }: Film) {
  const up = now.filter((m) => over(m.box) > 0.045 && m.box.roll === 0), along = SIDES.map((s) => up.map((m) => into(m.box, palmOf(rig, m.frame, s))[2]))
  return { past: Math.max(...up.map((m) => -Math.min(...SIDES.map((s) => Math.max(...tips(m, s).map((p) => p[2])))))) / up[0].box.size[2], slides: Math.max(...along.map((z) => Math.max(...z) - Math.min(...z))) }
}
// hands at the rear corners cannot hold what lies ahead of them: the middle of the box is over the hands, or no further ahead of the fingertips than a tenth of its depth, which
// fingers below and the ball of the hand on the side can hold. The arms of somebody of 1.50 m do not get so far round 46 cm: her fingertips end up to a quarter of the depth behind the middle, with the box close to the thighs,
// and those of the woman of 75, whose thighs are in the way, up to an eighth
test.each(WHO)('%s has a heavy box from below its middle, and both hands stay where they took it', (name) => {
  for (const size of [SMALL, LARGE]) {
    const f = film(name, size, 15), { past, slides } = bearing(f), short = (name === 'small' || name === 'old') && size === LARGE
    expect(past).toBeLessThan(short ? (name === 'small' ? 0.32 : 0.13) : 0.1)
    if (short) expect(rests(name, f)).toBeLessThan(0.025)
    else expect(slides).toBeLessThan(0.015)
  }
}, SKIN)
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
// those of the recorded people who hung a load on their arms had them bent by 5 to 28 degrees there (docs/carrying.md); ten more for a hand below the box
test.each(WHO)('%s hangs 15 kg on long arms until the trunk is up', (name) => {
  const { now, walk } = film(name, LARGE, 15), up = now.slice(0, walk).filter((m) => over(m.box) > 0.06 && m.box.roll === 0), bent = up.filter((m) => trunk(m) > 45)
  expect(bent.length).toBeGreaterThan(5)
  expect(Math.max(...bent.map(elbows))).toBeLessThan(38)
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
  expect(off).toBeLessThan(0.012)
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
