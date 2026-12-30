/** Hands and arms of those in the crowd who stoop, measured on their bent skin: `CROWD=200` asks all of them, as in crowd.test.ts. */
import { describe, expect, test } from 'vitest'
import { figure } from '../../../tools/preview/subjects/learned.ts'
import { bareLap, elbowing, touching, type Touch } from '../../../tools/base-movimento/touch.ts'
import { bone } from '../../body/skeleton.ts'
import { createPerson } from '../../person/person.ts'
import { known } from '../analyse.ts'
import { createRig } from '../solver.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import type { Thing } from './acting.ts'
import { CROWD, everybody, LONG, TICK, title } from './testing-crowd.ts'

/** those whose palm came furthest off the leg or deepest into it */
const LEANS = [76, 14, 68, 110, 127, 118, 174, 28]
/** whose arm was deepest in the thigh as they took something light, on the skin 40 to 60 mm: a few of them, and the two who stand with their feet furthest apart */
const REACH = [34, 112, 29, 107, 24, 192]

describe(title, () => {
  // In a film the hand hung before the knee it seemed to lean on. Measured on the bent skin, from when the palm comes to the leg to when it leaves it: neither off it nor in it
  test('lean on the leg itself with the free hand when they stoop: the palm touches it, the fingers lie over it and nothing goes into it', () => {
    const wrong: string[] = [], most = { palm: -Infinity, finger: -Infinity, deep: -Infinity, elbow: -Infinity }
    for (const n of CROWD ? everybody : LEANS) {
      const own = createPerson(n), f = figure(own), touch = touching(f), m = new People(createRig(f.measures), own, known, drawOf(own.seed)), thing: Thing = { size: [0.08, 0.12, 0.08], mass: 1, at: [0, 0, 0], yaw: 0, roll: 0 }
      // a leg behind is for those who trust the other one, and their free arm goes back
      if (own.age < 60 && f.measures.bmi < 30) continue
      m.wear({ lap: bareLap(f) })
      m.advance(TICK)
      for (const act of ['takes', 'lays down'] as const) {
        if (act === 'takes') { m.prepare('pick', thing, 'r'); m.act() } else m.putDown()
        const seen: (Touch & { high: number })[] = [], stood = m.current.world.position[bone('upperarm_l')][1]
        for (let i = 0; i < 330; i++) {
          const { world: { position: p }, pose } = m.advance(TICK), high = p[bone('upperarm_l')][1]
          if (high > stood - 0.03) continue
          most.elbow = Math.max(most.elbow, p[bone('lowerarm_l')][1] - high)
          if (i % 6 === 0) seen.push({ ...touch(pose), high })
        }
        const on = (t: Touch) => t.palm < 0.016, first = seen.findIndex(on), last = seen.findLastIndex(on), leans = seen.slice(first, last + 1), low = seen.reduce((a, t, i) => (t.high < seen[a].high ? i : a), 0)
        const palm = Math.max(...leans.map((t) => t.palm)), deep = seen.reduce((a, t) => (t.deep > a.deep ? t : a)), rest = seen[low].fingers.toSorted((a, b) => a - b)
        most.palm = Math.max(most.palm, palm), most.deep = Math.max(most.deep, deep.deep), most.finger = Math.max(most.finger, rest[2])
        // it is there well before the lowest moment and well after it
        if (first < 0 || low - first < 3 || last - low < 3) wrong.push(`${n} ${act} without leaning on the leg`)
        else if (palm > 0.016) wrong.push(`${n} ${act}: the palm comes off by ${(1000 * palm).toFixed(1)} mm`)
        if (deep.deep > 0.01) wrong.push(`${n} ${act}: ${deep.bone} is ${(1000 * deep.deep).toFixed(1)} mm in the leg`)
        // three of four: beside a narrow knee there is nothing under one of them
        if (rest[2] > 0.025) wrong.push(`${n} ${act}: fingers in the air, ${seen[low].fingers.map((v) => (1000 * v).toFixed(0)).join(' ')} mm`)
      }
    }
    console.log(`the free hand of who stoops: palm off by ${(1000 * most.palm).toFixed(1)} mm at most, in by ${(1000 * most.deep).toFixed(1)}, third finger off by ${(1000 * most.finger).toFixed(1)}; the elbow ${(-100 * most.elbow).toFixed(1)} cm under its shoulder at least`)
    expect(wrong).toEqual([])
  }, LONG)

  test('take something light, and lay it down, with an arm that goes past the outside of the thigh and not through it', () => {
    const wrong: string[] = []
    let most = 0
    for (const n of CROWD ? everybody : REACH) {
      const own = createPerson(n), f = figure(own)
      if (own.age < 60 && f.measures.bmi < 30) continue
      const inside = elbowing(f, 'r'), m = new People(createRig(f.measures), own, known, drawOf(own.seed)), thing: Thing = { size: [0.08, 0.12, 0.08], mass: 1, at: [0, 0, 0], yaw: 0, roll: 0 }, high = () => m.current.world.position[bone('upperarm_r')][1]
      m.wear({ lap: bareLap(f) })
      m.advance(TICK)
      const stood = high()
      let deep = 0
      for (let i = 0; i < 660; i++) {
        if (!i) { m.prepare('pick', thing, 'r'); m.act() }
        if (i === 330) m.putDown()
        const { pose } = m.advance(TICK)
        if (high() < 0.93 * stood && i % 6 === 0) deep = Math.max(deep, inside(pose).legs)
      }
      most = Math.max(most, deep)
      if (deep > 0.01) wrong.push(`${n}: ${(1000 * deep).toFixed(0)} mm`)
    }
    console.log(`the arm that takes something light is ${(1000 * most).toFixed(0)} mm in a leg at most`)
    expect(wrong).toEqual([])
  }, LONG)
})
