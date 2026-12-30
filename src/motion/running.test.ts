/**
 * Whoever is told to run comes to the speed they were told, whatever they did before, and keeps to it. Until December 2026 a man of 85 was 773 km away six seconds after the
 * word: his own run is a little slower than the slowest one of his legs, so he took a step of walking after every step of running, and one of those was never lifted again.
 *
 * Every person here gets one of the orders; `RUNS=all npx vitest run src/motion/running.test.ts` gives all of them to everybody, for a change to the plan of the steps.
 */
import { describe, expect, test } from 'vitest'
import { measure } from '../person/measure.ts'
import { createPerson, type Person } from '../person/person.ts'
import { moves, record, slide, type Script } from './analyse.ts'
import type { Command } from './mover.ts'
import { createRig } from './solver.ts'
import { traits } from './traits.ts'

const RUN = 'run' as const, WALK = 'walk' as const
/** the slowest run of these legs, near a Froude number of 0.5 (Alexander 1989), and the run of this person when nobody says a speed, metres a second */
const slowest = (p: Person) => Math.sqrt(0.5 * 9.81 * measure(p).joints.hip[1])
const own = (p: Person) => { const t = traits(p, measure(p)); return 2.9 * Math.sqrt(t.leg / 0.87) * t.agility }
const walk = (p: Person, share: number): Command => ({ action: WALK, speed: traits(p, measure(p)).comfortable * share })
type Order = [at: number, command: Command]
/** what somebody is told; the last word is about a run */
const ORDERS: Record<string, (p: Person) => Order[]> = {
  'from standing': () => [[0.5, { action: RUN }]],
  'after a slow walk': (p) => [[0.3, walk(p, 0.72)], [2.8, { action: RUN }]],
  'after a walk': () => [[0.3, { action: WALK }], [2.8, { action: RUN }]],
  'after a quick walk': (p) => [[0.3, walk(p, 1.28)], [2.8, { action: RUN }]],
  'at 0.2 m/s': () => [[0.5, { action: RUN, speed: 0.2 }]],
  'at 0.8 of the slowest run': (p) => [[0.5, { action: RUN, speed: 0.8 * slowest(p) }]],
  'at 2.5 m/s': () => [[0.5, { action: RUN, speed: 2.5 }]],
  'at 7 m/s': () => [[0.5, { action: RUN, speed: 7 }]],
  'slower than before': (p) => [[0.3, { action: RUN, speed: 2.9 }], [4, { action: RUN, speed: 0.8 * slowest(p) }]],
  'as slowly as nobody runs': () => [[0.3, { action: RUN, speed: 2.9 }], [4, { action: RUN, speed: 0.2 }]],
  'round a corner': () => [[0.3, { action: RUN }], [4, { action: 'turn', heading: Math.PI / 2 }]],
  'again after a second of walking': () => [[0.3, { action: RUN }], [4, { action: WALK }], [5, { action: RUN }]],
  'again while they stop': () => [[0.3, { action: RUN }], [4, { action: 'stop' }], [4.8, { action: RUN }]],
}
const PEOPLE = [18, 40, 60, 70, 80, 90].flatMap((age) => [0, 1].flatMap((sex) => [0.12, 0.48].flatMap((fat) => [1.45, 1.7, 2].map((height) => ({ age, sex, fat, height })))))

/** how fast the mass goes over the last two seconds, and at its fastest over a tenth of a second. The tallest need six seconds from standing to 3 m/s, and it takes as long to come down
 *  from there to a stroll; whoever is on the way already needs far less. */
function speeds(p: Person, orders: Order[]) {
  const mover = moves(createRig(measure(p)), p), at: [number, number][] = [], long = orders.length < 2 || orders.some(([, c]) => c.action === 'stop' || ('speed' in c && c.speed! < 0.45)), end = Math.round((orders.at(-1)![0] + (long ? 9 : 5)) * 60)
  let next = 0, top = 0
  for (let i = 0; i < end; i++) {
    while (next < orders.length && orders[next][0] <= i / 60 + 1e-9) mover.command(orders[next++][1])
    const { com } = mover.advance(1 / 60)
    at.push([com[0], com[2]])
    if (i >= 6) top = Math.max(top, Math.hypot(at[i][0] - at[i - 6][0], at[i][1] - at[i - 6][1]) * 10)
  }
  const [a, b] = [at[end - 121], at[end - 1]]
  return { top, ends: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 }
}
function holds(p: Person, orders: Order[]) {
  const said = orders.map(([, c]) => ('speed' in c && c.speed !== undefined ? c.speed : c.action === RUN ? own(p) : 0)), { top, ends } = speeds(p, orders), told = said.at(-1) || own(p)
  // nobody runs slower than their legs let them, and whoever is told less than 0.72 of that walks, at 0.45 m/s at least
  const runs = told > 0.72 * slowest(p), goal = runs ? Math.max(told, slowest(p)) : Math.max(told, 0.45)
  // the plan is kept within a tenth; at a stroll one short step more or less in the two seconds is already a quarter
  expect(ends).toBeGreaterThan(goal * (runs ? 0.9 : 0.75))
  expect(ends).toBeLessThan(goal * (runs ? 1.1 : 1.35))
  // within a step the mass goes a little faster than on the whole, never faster than the fastest that was asked for and a sixth
  expect(top).toBeLessThan(Math.max(goal, slowest(p) * (told < 0.72 * slowest(p) && orders.length < 2 ? 0.45 : 1), ...said) * 1.17)
}

const names = Object.keys(ORDERS), all = process.env.RUNS === 'all'
describe.each(PEOPLE.map((patch, i) => [`${patch.sex ? 'man' : 'woman'} of ${patch.age}, ${patch.height} m, fat ${patch.fat}`, patch, i] as const))('%s runs', (_, patch, i) => {
  test.each(all ? names : [names[i % names.length]])('%s', (name) => { const p = createPerson(i + 1, patch); holds(p, ORDERS[name](p)) })
})

// a year earlier their own run is just fast enough; what is lost with the year is a hundredth of it
test.each([[5, 1, 81], [5, 1, 82], [9, 0, 83], [9, 0, 84], [117, 1, 84], [117, 1, 85]])('seed %i, sex %i, runs at %i as in the year before', (seed, sex, age) => {
  const p = createPerson(seed, { sex, age })
  holds(p, ORDERS['after a walk'](p))
})

// the foot of the walk that is still in the air as they are told to run: any moment of a step can be the one
test.each([0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4])('told to walk and %f s later to run again', (after) => {
  const p = createPerson(1, { sex: 1, age: 30, fat: 0.2, height: 1.75 })
  holds(p, [[0.3, { action: RUN }], [4, { action: WALK }], [4 + after, { action: RUN }]])
})

describe('the man of 85 of the street', () => {
  const p = createPerson(117, { sex: 1, age: 85, height: 1.61, fat: 0.22 }), rig = createRig(measure(p)), pace = 1.146
  const script: Script[] = [[1, { action: WALK }], [5.5, { action: WALK, speed: pace * 0.72 }], [8, { action: WALK, speed: pace * 1.28 }], [10.5, { action: RUN }]].map(([at, command]) => ({ at: at as number, command: command as Command }))
  const film = record(rig, p, script, 16.5), run = film.slice(12.5 * 60)
  test('runs 9 to 14 m in the six seconds after the word', () => {
    const far = film.at(-1)!.frame.com[2] - film[10.5 * 60].frame.com[2]
    // six seconds at the 1.47 m/s of his quick walk, and at the 2.01 m/s of his run with a sixth more
    expect(far).toBeGreaterThan(6 * 1.47)
    expect(far).toBeLessThan(6 * 2.01 * 1.17)
  })
  test('leaves the floor with every step', () => expect(run.filter(({ frame }) => !frame.contact.l && !frame.contact.r).length / run.length).toBeGreaterThan(0.1))
  test('on feet that stay where they landed, and on the floor', () => {
    expect(slide(film)).toBeLessThan(0.005)
    expect(Math.min(...film.flatMap((m) => [m.clearance.l, m.clearance.r]))).toBeGreaterThan(-0.003)
  })
})
