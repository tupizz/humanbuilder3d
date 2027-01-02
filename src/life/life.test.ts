/** What waiting people must and must not do, with a stub in place of the engine where time is long. */
import { describe, expect, test } from 'vitest'
import { here, slip, type Moment } from '../motion/analyse.ts'
import { Mover } from '../motion/mover.ts'
import { createRig } from '../motion/solver.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { stopAt, way } from './ball.ts'
import { cast } from './cast.ts'
import { createChance, deg } from './chance.ts'
import { Life, type Seen } from './life.ts'
import { TICK } from './tick.ts'
import { Waiting } from './waiting.ts'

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

// fifty recorded people: two thirds of the weight on one leg 47 % of the time, and from 4.3 to 26.4 times a minute
// at least 15 % of it goes over. Old people shift their weight fully four times less (Prado 2011)
describe('waiting for half an hour', () => {
  const HOURS = 0.5
  const wait = (age: number) => {
    let leg = 0, ticks = 0, shifts = 0, folded = 0, reasons = true, quiet = true
    for (let seed = 0; seed < 6; seed++) {
      const { still, life } = stub(seed, age)
      let event = -9, from = 0.5, way = 0
      for (let i = 0; i < HOURS * 3600 * 60; i++) {
        const { left } = life.step(TICK, still, []).stand!
        ticks++
        if (left > 2 / 3 || left < 1 / 3) leg++
        // a passage ends where the weight turns back
        if (way * (left - from) > 0) from = left
        else if (Math.abs(left - from) > 0.15) (shifts++, (way = Math.sign(left - from)), (from = left))
        if (life.began === undefined) continue
        if (!life.began) reasons = false
        if (/arms had been/.test(life.began)) folded++
        if ((i - event) * TICK < 1.99) quiet = false
        event = i
      }
    }
    const minutes = ticks / 3600
    return { leg: leg / ticks, shifts: shifts / minutes, folded: folded / minutes, reasons, quiet }
  }
  const young = wait(30), old = wait(72)

  test('the weight goes from leg to leg as in recorded people, and less in the old', () => {
    expect(young.leg).toBeGreaterThan(0.3)
    expect(young.leg).toBeLessThan(0.6)
    expect(young.shifts).toBeGreaterThan(4.3)
    expect(young.shifts).toBeLessThan(26.4)
    expect(old.leg).toBeLessThan(young.leg * 0.6)
    expect(old.shifts).toBeLessThan(young.shifts * 0.75)
  })
  test('the arms find another rest now and then', () => {
    for (const w of [young, old]) expect(w.folded).toBeGreaterThan(1)
  })
  test('there is a reason for everything, and one thing at a time', () => {
    for (const w of [young, old]) (expect(w.reasons).toBe(true), expect(w.quiet).toBe(true))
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
}, 60_000)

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
    const waiting = new Waiting(cast(0), true, undefined, undefined, here)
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
  }, 60_000)
})

interface Turn { steps: number; late: number }
/** Of everybody's first turn after a ball at `start`: how many steps, and how many seconds after the hips the head has gone ten degrees, both read as from the recordings. */
function turnsOf(number: number, start: number): Turn[] {
  const waiting = new Waiting(cast(number), true, undefined, undefined, here), seen = waiting.people.map(() => [] as { hips: number; head: number; lifted: boolean }[])
  for (let i = 0; i < start + 8 * 60; i++) {
    if (i === start) waiting.roll(-1.2, -1.5)
    waiting.step()
    if (i >= start - 60) waiting.people.forEach(({ frame }, k) => {
      const { pelvis, spine, neck, head } = frame.angles
      seen[k].push({ hips: pelvis!.turn!, head: pelvis!.turn! + (spine?.twist ?? 0) + (neck?.twist ?? 0) + (head?.twist ?? 0), lifted: !frame.contact.l || !frame.contact.r })
    })
  }
  return seen.flatMap((all) => {
    const start = all[60].hips, way = Math.sign(all.at(-1)!.hips - start), gone = (m: { hips: number }) => (m.hips - start) * way, most = Math.max(...all.slice(60).map(gone))
    if (most < Math.PI / 2) return []
    // from the last moment before the hips set off for good
    const sure = all.findIndex((m, i) => i > 60 && gone(m) > 25 * deg), from = Math.max(0, sure - 66)
    const off = (part: 'hips' | 'head') => {
      const y = all.slice(from).map((m) => m[part] * way), low = y.indexOf(Math.min(...y.slice(0, 40)))
      return y.findIndex((v, i) => i > low && v > y[low] + 10 * deg) / 60
    }
    const end = all.findIndex((m, i) => i > 60 && gone(m) > most * 0.95)
    return [{ steps: all.filter((m, i) => i > 60 && i < end && m.lifted && !all[i - 1].lifted).length, late: off('head') - off('hips') }]
  })
}

describe('a ball behind eight groups, at three moments each', () => {
  // which leg carries at that moment changes a turn, so one moment says little
  const all = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((number) => [60, 240, 420].map((start) => turnsOf(number, start)))
  test('people take as many steps as were counted, and hardly ever leave the head behind for longer than recorded people do', () => {
    const turns = all.flat()
    expect(turns.length).toBeGreaterThan(50)
    expect(turns.filter(({ steps }) => steps < 2 || steps > 5).length / turns.length).toBeLessThan(0.02)
    expect(turns.filter(({ late }) => late >= 0.4).length / turns.length).toBeLessThan(0.05)
    expect(Math.max(...turns.map(({ late }) => late))).toBeLessThan(0.5)
  })
})

describe('two of a group turn alike less often than two who never met', () => {
  // whoever waits together differs on purpose in who opens a turn and in how many steps it takes: strangers do so by chance alone, and they set the limit here.
  // one draw of eight groups gives anything from 2 to 17 in a hundred with the same code, so this asks sixty-four; in these it is 0.73 of what strangers have, and 0.91 when nobody looks at who stands beside them
  const all: Turn[][][] = []
  // together they took from 230 to more than 480 seconds on GitHub, with the same code: eight at a time stay far from the limit there
  test.each([0, 8, 16, 24, 32, 40, 48, 56])('group %i and the seven after it turn for a ball', (first) => {
    for (let number = first; number < first + 8; number++) all[number] = [60, 240, 420].map((start) => turnsOf(number, start))
  }, 240_000)
  test('all sixty-four of them', () => {
    // one of the eight above failed, or was left out by name
    expect(Object.keys(all)).toHaveLength(64)
    const apart = (a: Turn, b: Turn) => Math.abs(a.steps - b.steps) + Math.abs(a.late - b.late) / 0.15, alike = (pairs: number[]) => pairs.filter((d) => d < 1).length / pairs.length
    const together = all.flatMap((moments) => moments.flatMap((turns) => turns.flatMap((a, i) => turns.slice(0, i).map((b) => apart(a, b)))))
    const strangers = all.flatMap((moments, i) => all.slice(0, i).flatMap((others) => moments.flatMap((turns, k) => turns.flatMap((a) => others[k].map((b) => apart(a, b))))))
    console.log(`alike: ${(alike(together) * 100).toFixed(1)} of 100 pairs of a group (${together.length}), ${(alike(strangers) * 100).toFixed(1)} of strangers`)
    expect(together.length).toBeGreaterThan(300)
    expect(alike(together)).toBeLessThan(0.8 * alike(strangers))
  })
})
