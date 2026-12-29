/** What waiting people must and must not do, with a stub in place of the engine where time is long. */
import { describe, expect, test } from 'vitest'
import { here, slip, type Moment } from '../motion/analyse.ts'
import { Mover } from '../motion/mover.ts'
import { createRig } from '../motion/solver.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { stopAt, way } from './ball.ts'
import { cast } from './cast.ts'
import { createChance } from './chance.ts'
import { Life, type Seen } from './life.ts'
import { TICK, Waiting } from './waiting.ts'

const stub = (seed: number, age: number, attention = 0.7, id = 'stub') => {
  const person = createPerson(seed, { age })
  const measures = measure(person)
  return { still: new Mover(createRig(measures), person).current, life: new Life(person, measures, { id, attention }) }
}
const ball = (moving: boolean, since: number): Seen => ({ id: 'ball', at: [0.6, 0.11, 1.2], velocity: [moving ? 1 : 0, 0, 0], since })

test('neighbours in seed and name draw different lives', () => {
  const first = new Set<number>()
  for (let seed = 0; seed < 32; seed++) for (const id of 'abcdefgh') first.add(createChance(seed, `${id}/stance`).next())
  expect(first.size).toBe(32 * 8)
})

describe.each([[30, 0.35, 0.5], [72, 0.05, 0.2]])('waiting at %s years', (age, least, most) => {
  const HOURS = 0.5
  const waits: number[] = []
  let leg = 0, ticks = 0, reasons = true, quiet = true
  for (let seed = 0; seed < 6; seed++) {
    const { still, life } = stub(seed, age)
    let since = 0, event = -9
    for (let i = 0; i < HOURS * 3600 * 60; i++) {
      life.step(TICK, still, [])
      ticks++
      since++
      if (life.now.resting !== 'even') leg++
      // from even to even is a change too: the weight moves a little
      if (/leg had enough|even had lasted|little change/.test(life.began ?? '')) (waits.push(since * TICK), (since = 0))
      if (life.began === undefined) continue
      if (!life.began) reasons = false
      if ((i - event) * TICK < 1.99) quiet = false
      event = i
    }
  }

  test('rests on one leg as much as people that age', () => {
    expect(leg / ticks).toBeGreaterThan(least)
    expect(leg / ticks).toBeLessThan(most)
  })
  test('has a reason for everything, and one thing at a time', () => {
    expect(reasons).toBe(true)
    expect(quiet).toBe(true)
  })
  test.runIf(age < 60)('changes every 15 to 22 seconds on average', () => {
    const mean = waits.reduce((a, b) => a + b, 0) / waits.length
    expect(mean).toBeGreaterThan(15)
    expect(mean).toBeLessThan(22)
  })
})

test('a ball that moves is noticed late, and not by everybody at once', () => {
  let together = 0
  const delays: number[] = []
  for (let seed = 0; seed < 200; seed++) {
    const heads = cast(seed).map(({ id, person, attention }) => {
      const measures = measure(person)
      const still = new Mover(createRig(measures), person).current
      const life = new Life(person, measures, { id, attention })
      for (let i = 0; i < 60 * 6; i++) {
        life.step(TICK, still, [i < 60 ? ball(false, 9) : ball(true, (i - 60) * TICK)])
        if (life.began === 'the ball moved') return i - 60
      }
      return undefined
    }).filter((i) => i !== undefined)
    delays.push(...heads.map((i) => i * TICK))
    if (heads.some((a, i) => heads.some((b, j) => j > i && Math.abs(a - b) <= 2))) together++
  }
  expect(Math.min(...delays)).toBeGreaterThan(0.35)
  expect(together / 200).toBeLessThan(0.1)
})

test('the ball keeps clear of everybody and stops half a metre from their feet', () => {
  const people: [number, number][] = [[-0.6, 0.1], [0, -0.45], [0.64, 0.2]]
  const far = (p: number[]) => Math.min(...people.map((c) => Math.hypot(p[0] - c[0], p[1] - c[1])))
  for (let k = 0; k < 40; k++) {
    const to = stopAt([Math.cos(k * 2.4) * k * 0.05, Math.sin(k * 2.4) * k * 0.05], people)
    expect(far(to)).toBeGreaterThan(0.71)
    const path = way(stopAt([0.4, 0.95], people), to, people)
    // half a stance, half a foot and the ball itself come to less than this
    expect(Math.min(...path.map(far))).toBeGreaterThan(0.35)
  }
})

describe('the first three, on the engine', () => {
  const run = (seconds: number, every: number) => {
    const waiting = new Waiting(cast(0), true, undefined, here)
    const moments: Moment[][] = waiting.people.map(() => [])
    // pictures at another rate only take more or fewer ticks at a time
    for (let i = 0; i < seconds * 60; ) {
      for (let k = 0; k < every && i < seconds * 60; k++, i++) {
        if (i === 600) waiting.roll(-0.9, -1.4)
        waiting.step()
        waiting.people.forEach((p, n) => moments[n].push({ frame: p.frame, soles: p.mover.soles(), clearance: { l: 0, r: 0 }, leg: {} as Moment['leg'] }))
      }
    }
    return moments
  }
  const moments = run(24, 1)

  test('no planted foot slides, at rest or turning', () => {
    for (const all of moments) expect(slip(all)).toBeLessThan(0.001)
  })
  test('they turn to a ball that rolled behind them', () => {
    // at least the attentive ones, by more than a quarter turn
    const most = moments.map((all) => Math.max(...all.map((m) => Math.abs(m.frame.angles.pelvis!.turn!))))
    expect(most.filter((a) => a > Math.PI / 2).length).toBeGreaterThanOrEqual(2)
  })
  test('the same story at 30, 60 and 120 pictures a second', () => {
    const last = (every: number) => run(14, every).map((all) => all.at(-1)!.frame.pose)
    expect(last(2)).toEqual(last(1))
  })
})
