/**
 * Orders that send somebody over stairs in another way than straight to their end. What went wrong, and is tried here: somebody told to go back
 * over the stairs they had climbed did not see them from the other side and was lifted or dropped by as much as 70 cm in a sixtieth of a second;
 * told to run to one side in the middle of a flight they walked through its edges; and told to walk on as the stairs ended, their hips fell by 6 cm;
 * and on the way back they left the stairs by the side, 3 m from the middle.
 * Nobody may change the speed of any bone much more than the same person does who climbs, comes down and walks without another order,
 * no sole that stands slides, and none stands in a tread.
 */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import { Mind } from '../../human/mind.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import { here, intrusion } from '../analyse.ts'
import type { Frame } from '../mover.ts'
import { createRig } from '../solver.ts'
import type { People } from './people.ts'

type Job = ReturnType<Mind['do']>
type Go = (mind: Mind, wait: (seconds: number) => void, end: (job: Job) => void) => void
const BONES = ['pelvis', 'spine_03', 'head', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'].map((name) => bone(name as Parameters<typeof bone>[0]))
const TICK = 1 / 60

/** The most that any bone changes its way from one tick to the next, how far a sole slides that stands, and how deep one stands in a tread, all in millimetres;
 *  how far a foot in the air goes into a step and one leg into the other, and how suddenly the hips fall, in millimetres too; how many risers a foot is from the other one; and how far from the middle of the stairs they get while on them, metres. */
function measured([seed, patch]: Who, go: Go) {
  const person = createPerson(seed, patch), rig = createRig(measure(person)), mind = new Mind(person, measure(person), {}, here), inner = mind as unknown as { now: Frame; mover: { people: People } }
  const worst = { jerk: 0, slide: 0, sinks: 0, through: 0, legs: 0, falls: 0, risers: 0, aside: 0 }, rests = new Map<string, number[]>()
  let was: number[][] | undefined, way: number[][] | undefined
  const tick = () => {
    mind.tick()
    const { now, mover: { people } } = inner, at = BONES.map((b) => now.world.position[b].map((v) => v * 1000)), goes = was && at.map((p, i) => p.map((v, k) => v - was![i][k]))
    goes?.forEach((v, i) => { if (way) worst.jerk = Math.max(worst.jerk, Math.hypot(...v.map((c, k) => c - way![i][k]))) })
    if (way && goes) worst.falls = Math.max(worst.falls, way[0][1] - goes[0][1])
    ;[was, way] = [at, goes]
    const legs = intrusion(rig, now)
    if (!/hand|arm/.test(legs.where)) worst.legs = Math.max(worst.legs, legs.depth * 1000)
    if (people.flights.length && now.contact.l && now.contact.r) worst.risers = Math.max(worst.risers, Math.abs(now.step.l.y - now.step.r.y) / Math.abs(people.flights[0].riser))
    for (const f of people.flights) {
      const x = now.com[0] - f.x, z = now.com[2] - f.z, along = x * Math.sin(f.heading) + z * Math.cos(f.heading)
      if (along > 0 && along < f.tread * (f.count - 1)) worst.aside = Math.max(worst.aside, Math.abs(x * Math.cos(f.heading) - z * Math.sin(f.heading)))
    }
    for (const [side, sole] of Object.entries(people.soles(now)) as ['l' | 'r', Record<'heel' | 'ball' | 'toe', number[]>][]) for (const part of ['heel', 'ball', 'toe'] as const) {
      const [x, y, z] = sole[part], floor = people.ground(x, z), key = side + part, rest = rests.get(key)
      // a point on the very edge of a tread is over both of its levels
      const under = (by: number) => (Math.min(floor, ...[-by, by].flatMap((d) => [people.ground(x + d, z), people.ground(x, z + d)])) - y) * 1000
      if (!now.contact[side]) worst.through = Math.max(worst.through, under(0.01))
      if (!now.contact[side] || y - floor > 0.004) { rests.delete(key); continue }
      worst.sinks = Math.max(worst.sinks, under(0.004))
      if (rest) worst.slide = Math.max(worst.slide, Math.hypot(x - rest[0], z - rest[1]) * 1000)
      else rests.set(key, [x, z])
    }
  }
  const wait = (seconds: number) => { for (let i = 0; i < seconds / TICK; i++) tick() }
  wait(0.5)
  go(mind, wait, (job) => { for (let i = 0; i < 30 / TICK && job.status === 'running'; i++) tick(); expect(job.status).toBe('done') })
  return { ...worst, far: Math.hypot(mind.at[0], mind.at[2]) }
}

type Who = [seed: number, patch: PersonPatch]
/** the same person with nothing in their way, who sets off, walks and climbs or comes down to the end */
const plain = new Map<string, number>()
const own = (who: Who, riser?: number) => {
  const key = JSON.stringify([who, riser])
  if (!plain.has(key)) plain.set(key, Math.max(...(['up', 'down'] as const).map((direction) => measured(who, (m, wait, end) => { m.do('walk', {}); wait(3); end(m.do('stairs', { direction, count: 6, riser })) }).jerk)))
  return plain.get(key)!
}
const MORE = 1.5
/** the most that a joint of anybody changes its speed by on a plain climb or on the way down, mm a tick: 43, of 17 people */
const ANYBODY = 43

const one: Who = [1, {}], three: Who = [3, {}], seven: Who = [7, {}], small: Who = [3016, { sex: 0, age: 52, height: 1.58 }]
const back = (count: number): Go => (m, _, end) => (end(m.do('stairs', { direction: 'up', count })), end(m.do('walk', { to: [0, 0, 0] }))), home = back(4)
const cases: [string, Who, Go][] = [
  ['climbs four steps and is sent back to where they began', one, home],
  ['climbs four steps and is sent back to where they began, another person', three, home],
  ['climbs four steps and is sent back to where they began, a third', seven, home],
  ['goes down four steps and is sent back up', three, (m, _, end) => (end(m.do('stairs', { direction: 'down', count: 4 })), end(m.do('walk', { to: [0, 0, 0] })))],
  ['is sent to run to one side and the other in the middle of a climb, and stops', small, (m, wait) => { m.do('stairs', { direction: 'up', count: 4 }); wait(2.6); m.do('run', { heading: Math.PI / 2 }); wait(1.5); m.do('run', { heading: -Math.PI / 2 }); wait(2); m.do('stop', {}); wait(2) }],
  ['turns round in the middle of a climb', three, (m, wait) => { m.do('stairs', { direction: 'up', count: 6 }); wait(4.1); m.do('walk', { heading: Math.PI }); wait(6); m.do('stop', {}); wait(1) }],
  ['walks on as the last step is climbed', [3, { age: 67 }], (m, wait, end) => { end(m.do('stairs', { direction: 'up', count: 2 })); m.do('walk', {}); wait(2) }],
  ['stands after coming down', [4, { age: 40 }], (m, wait, end) => { end(m.do('stairs', { direction: 'down', count: 2 })); wait(2) }],
]

describe('on stairs, whatever comes next', () => {
  test.each(cases)('somebody who %s moves as evenly as in a climb, and stands on the treads', (_, who, go) => {
    const { jerk, slide, sinks } = measured(who, go)
    expect(jerk).toBeLessThan(MORE * own(who))
    expect(slide).toBeLessThan(5)
    expect(sinks).toBeLessThan(3)
  })

  // a step in a turn on the treads once counted as way made, and they left the stairs by the side; so did whoever set off at the top in a bend
  test.each([4, 12])('somebody sent back over %i steps comes down the middle of the stairs, to where they began', (count) => {
    const { far, aside } = measured(one, back(count))
    expect(far).toBeLessThan(0.3)
    expect(aside).toBeLessThan(0.2)
  })

  const quarter = Math.PI / 2, climbs = (count: number, riser?: number): Go => (m, _, end) => end(m.do('stairs', { direction: 'up', count, riser })), y = (m: Mind) => m.at[1]
  test('an order given on the stairs comes to its end, whichever way it sends them', () => {
    // two shoes side by side across a tread once had no room, and they stepped from one tread to the other for ever
    measured(one, (m, wait, end) => (climbs(4)(m, wait, end), end(m.do('turn', { to: quarter })), end(m.do('stop', {}))))
    measured(one, (m, wait, end) => { m.do('stairs', { direction: 'up', count: 6 }); wait(3.2); end(m.do('turn', { to: quarter })) })
    measured([14, { sex: 1, age: 45, height: 1.7 }], (m, wait, end) => (climbs(6)(m, wait, end), end(m.do('walk', { to: [1, 0, 2.6] }))))
    measured(small, (m, wait, end) => { m.do('stairs', { direction: 'up', count: 4 }); wait(2.6); m.do('run', { heading: quarter }); wait(1.5); m.do('run', { heading: -quarter }); wait(2); end(m.do('stop', {})) })
  })

  test.each([[one, Math.PI], [three, Math.PI], [seven, -quarter]] as [Who, number][])('somebody of seed %j who turns by %f on the stairs stays on their tread', (who, to) => {
    let most = 0
    const turn = (m: Mind, end: (job: Job) => void) => { const from = y(m); end(m.do('turn', { to })); most = Math.max(most, Math.abs(y(m) - from)) }
    measured(who, (m, wait, end) => { climbs(4)(m, wait, end); wait(1); turn(m, end) })
    expect(most).toBeLessThan(0.01)
    measured(who, (m, wait, end) => { end(m.do('stairs', { direction: 'down', count: 4 })); wait(1); turn(m, end) })
    expect(most).toBeLessThan(0.01)
    // in the middle of a flight they may give way by one
    measured(who, (m, wait, end) => { m.do('stairs', { direction: 'up', count: 8 }); wait(4); end(m.do('stop', {})); wait(1); turn(m, end) })
    expect(most).toBeLessThan(0.18)
  })

  test.each([0.2, 0.45])('somebody sent to a place %f m along the stairs behind them gets there', (along) => {
    for (const direction of ['up', 'down'] as const) measured(one, (m, wait, end) => {
      end(m.do('stairs', { direction, count: 4 })); wait(1)
      const [{ at: [x, , z], facing }] = m.stairs, to = [x + Math.sin(facing) * along, 0, z + Math.cos(facing) * along] as [number, number, number]
      end(m.do('walk', { to }))
      expect(Math.hypot(m.at[0] - to[0], m.at[2] - to[2])).toBeLessThan(0.5)
    })
  })

  test.each([[[3, {}], 0.22], [[24, { sex: 1, age: 70, height: 1.85 }], 0.22], [[86203, { sex: 0, age: 57, height: 1.8 }], 0.19], [[11654, { sex: 1, age: 80, height: 1.86 }], 0.2]] as [Who, number][])('somebody of seed %j comes back over steps of %f m as evenly as they climb them', (who, riser) => {
    const { jerk, risers } = measured(who, (m, wait, end) => (climbs(4, riser)(m, wait, end), end(m.do('walk', { to: [0, 0, 0] }))))
    expect(jerk).toBeLessThan(MORE * own(who, riser))
    expect(risers).toBeLessThan(1.1)
  })

  test('somebody who stops while they walk across the treads puts no foot through a riser', () => {
    const { jerk, through } = measured(three, (m, wait, end) => { m.do('stairs', { direction: 'down', count: 6 }); wait(3.6); m.do('walk', { heading: quarter }); wait(3); end(m.do('stop', {})) })
    expect(jerk).toBeLessThan(MORE * own(three))
    expect(through).toBeLessThan(20)
  })

  test.each([[87280, { sex: 1, age: 74, height: 1.96 }], [28377, { sex: 0, age: 52, height: 1.64 }]] as Who[])('somebody of seed %j who walks across the treads and stops has room for both legs', (...who) => {
    expect(measured(who, (m, wait, end) => { m.do('stairs', { direction: 'up', count: 6 }); wait(3.6); m.do('walk', { heading: quarter }); wait(3); end(m.do('stop', {})) }).legs).toBeLessThan(10)
  })

  test('the foot of somebody who goes down high steps aslant comes over the edge and down without a jump', () => {
    const who: Who = [88552, { sex: 1, age: 53, height: 1.52 }]
    expect(measured(who, (m, wait) => { m.do('stairs', { direction: 'down', count: 2, riser: 0.208 }); wait(2.01); const [x, , z] = m.at; m.do('walk', { to: [x + 1.343, 0, z + 1.441] }); wait(2) }).jerk).toBeLessThan(MORE * own(who, 0.208))
  })

  test.each([[11654, { sex: 1, age: 80, height: 1.86 }], [75399, { sex: 1, age: 48, height: 2.04 }]] as Who[])('somebody of seed %j who runs off aslant before low stairs keeps one leg out of the other', (...who) => {
    expect(measured(who, (m, wait) => { m.do('stairs', { direction: 'down', count: 8, riser: 0.1 }); wait(1.35); m.do('run', { heading: -0.85 }); wait(5) }).legs).toBeLessThan(10)
  })

  test.each([[0.8, 11, { sex: 0, age: 25, height: 1.6 }], [0.8, 3, {}], [2.6, 2, { sex: 1, age: 30, height: 1.78 }]] as [number, ...Who][])('after %d s of a climb somebody of seed %i walks off aslant, and a long stride up is without a jump and out of the riser', (after, ...who) => {
    const { jerk, through } = measured(who, (m, wait) => { m.do('stairs', { direction: 'up', count: 6 }); wait(after); m.do('walk', { heading: -0.85 }); wait(4.5) })
    expect(jerk).toBeLessThan(MORE * ANYBODY)
    expect(through).toBeLessThan(20)
  })

  test.each([[508052, { sex: 0, age: 84, height: 1.532, fat: 0.458 }, 0.157, -0.9]] as [...Who, number, number][])('somebody of seed %i %j who runs aslant over a step of %f m, %f rad off, slows down before it', (seed, patch, riser, way) => {
    const { jerk, through } = measured([seed, patch], (m, wait, end) => {
      end(m.do('stairs', { direction: 'down', count: 1, riser }))
      end(m.do('walk', { to: [0, 0, m.stairs[0].at[2] - 2.8] }))
      end(m.do('turn', { to: way })); wait(0.5); m.do('run', { heading: way }); wait(5)
    })
    expect(jerk).toBeLessThan(MORE * ANYBODY)
    expect(through).toBeLessThan(20)
  })

  // they turned by up to 34 degrees to the way they had been sent, which nobody on stairs walks
  test.each([[one, 0.6], [three, -0.6], [seven, 0.45], [small, -0.75]] as [Who, number][])('somebody of seed %j sent %f rad aslant up the stairs who is told to stop does so as they stand, within a tread', (who, heading) => {
    measured(who, (m, wait, end) => {
      m.do('stairs', { direction: 'up', count: 12 }); wait(4); m.do('walk', { heading }); wait(1.5)
      const from = m.facing, high = y(m)
      end(m.do('stop', {})); wait(1)
      expect(Math.abs(m.facing - from)).toBeLessThan(0.05)
      expect(Math.abs(y(m) - high)).toBeLessThan(0.2)
    })
  })

  test.each([[49915, { sex: 0, age: 82, height: 1.66 }], [11654, { sex: 1, age: 80, height: 1.86 }]] as Who[])('somebody of seed %j who turns at the foot of the stairs keeps the foot in the air out of the last step', (...who) => {
    const { through, legs } = measured(who, (m, _, end) => (end(m.do('stairs', { direction: 'down', count: 4 })), end(m.do('turn', { to: -quarter }))))
    expect(through).toBeLessThan(20)
    expect(legs).toBeLessThan(10)
  })
})

test.each([1, 3, 7])('somebody of seed %i who turns a little further than their steps add up to still gets there', (seed) => {
  measured([seed, {}], (m, _, end) => end(m.do('turn', { to: 1.6045 })))
})

// the first order had already lifted a foot, and they walked round in a circle for ever
test.each([[21, false, 0], [22, false, 0], [21, true, 3], [23, true, 3]] as const)('somebody of seed %i (on stairs: %s) who is told to walk, and %i ticks later to go back, gets there', (seed, stairs, ticks) => {
  measured([seed, {}], (m, wait, end) => {
    if (stairs) end(m.do('stairs', { direction: 'up', count: 4 })), wait(0.5)
    m.do('walk', {}); wait(ticks * TICK)
    end(m.do('walk', { to: stairs ? [0, 0, 0] : [0.3, 0, -3] }))
  })
})

// somebody told to face the way they already almost faced stood still, and the turn never ended
test.each([[1, 0.055], [3, -0.055], [7, 0.066]])('somebody of seed %i who stands and is told to turn by %f does it', (seed, to) => {
  measured([seed, {}], (m, _, end) => (end(m.do('turn', { to })), expect(Math.abs(m.facing - to)).toBeLessThan(0.05)))
})

test('the hips of somebody who stops a run they have only just begun do not drop', () => {
  // the heel left behind was held at 75 degrees, and the hips fell by 3 cm in one tick to reach it
  expect(measured([128, {}], (m, wait) => { m.do('run', {}); wait(2.5); m.do('stop', {}); wait(2) }).falls).toBeLessThan(10)
})
