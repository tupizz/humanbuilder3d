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
import { here } from '../analyse.ts'
import type { Frame } from '../mover.ts'
import type { People } from './people.ts'

type Job = ReturnType<Mind['do']>
type Go = (mind: Mind, wait: (seconds: number) => void, end: (job: Job) => void) => void
const BONES = ['pelvis', 'spine_03', 'head', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'].map((name) => bone(name as Parameters<typeof bone>[0]))
const TICK = 1 / 60

/** The most that any bone changes its way from one tick to the next, how far a sole slides that stands, and how deep one stands in a tread, all in millimetres; and how far from the middle of the stairs they get while on them, metres. */
function measured([seed, patch]: Who, go: Go) {
  const person = createPerson(seed, patch), mind = new Mind(person, measure(person), {}, here), inner = mind as unknown as { now: Frame; mover: { people: People } }
  const worst = { jerk: 0, slide: 0, sinks: 0, aside: 0 }, rests = new Map<string, number[]>()
  let was: number[][] | undefined, way: number[][] | undefined
  const tick = () => {
    mind.tick()
    const { now, mover: { people } } = inner, at = BONES.map((b) => now.world.position[b].map((v) => v * 1000)), goes = was && at.map((p, i) => p.map((v, k) => v - was![i][k]))
    goes?.forEach((v, i) => { if (way) worst.jerk = Math.max(worst.jerk, Math.hypot(...v.map((c, k) => c - way![i][k]))) })
    ;[was, way] = [at, goes]
    for (const f of people.flights) {
      const x = now.com[0] - f.x, z = now.com[2] - f.z, along = x * Math.sin(f.heading) + z * Math.cos(f.heading)
      if (along > 0 && along < f.tread * (f.count - 1)) worst.aside = Math.max(worst.aside, Math.abs(x * Math.cos(f.heading) - z * Math.sin(f.heading)))
    }
    for (const [side, sole] of Object.entries(people.soles(now)) as ['l' | 'r', Record<'heel' | 'ball' | 'toe', number[]>][]) for (const part of ['heel', 'ball', 'toe'] as const) {
      const [x, y, z] = sole[part], floor = people.ground(x, z), key = side + part, rest = rests.get(key)
      if (!now.contact[side] || y - floor > 0.004) { rests.delete(key); continue }
      // a point on the very edge of a tread is over both of its levels
      worst.sinks = Math.max(worst.sinks, (Math.min(floor, ...[-0.004, 0.004].flatMap((d) => [people.ground(x + d, z), people.ground(x, z + d)])) - y) * 1000)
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
const plain = new Map<Who, number>()
const own = (who: Who) => {
  if (!plain.has(who)) plain.set(who, Math.max(...(['up', 'down'] as const).map((direction) => measured(who, (m, wait, end) => { m.do('walk', {}); wait(3); end(m.do('stairs', { direction, count: 6 })) }).jerk)))
  return plain.get(who)!
}
const MORE = 1.5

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
})
