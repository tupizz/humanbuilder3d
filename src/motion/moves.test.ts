/**
 * The one door to the movement of a person. What can go wrong with it, and is tried here:
 * the curves are late, come in the middle of standing, never come, or come only at the second try; an order is given
 * before they are here, and is replaced or taken back; what one order needs does not come and the next order does;
 * and two people fetch twice.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { bone } from '../body/skeleton.ts'
import { CURVE_FILES, curves, move, type CurveFile, type Moving } from './moves.ts'
import type { Ask } from './ask.ts'
import type { Frame } from './mover.ts'
import type { Thing } from './real/acting.ts'
import type { Wish } from './real/people.ts'
import { FIVE } from './scenarios.ts'
import { createRig } from './solver.ts'

const files = Object.fromEntries(CURVE_FILES.map((name) => [name, `https://elsewhere.example/moves/${name}`])) as Record<CurveFile, string>
const read = (url: string) => JSON.parse(readFileSync(new URL(`./real/data/${url.split('/').at(-1)}`, import.meta.url), 'utf8')) as unknown

/** a server of curves that answers when it is told to, and writes down what was asked of it */
function server() {
  const asked: string[] = [], held: (() => void)[] = [], broken = new Set<CurveFile>()
  let open = false
  const get = (url: string) => {
    asked.push(url)
    return new Promise<unknown>((yes, no) => {
      const answer = () => ([...broken].some((name) => url.endsWith(name)) ? no(new Error('404')) : yes(read(url)))
      if (open) answer()
      else held.push(answer)
    })
  }
  return { asked, broken, get, open: async () => { open = true; held.splice(0).forEach((answer) => answer()); await settled() } }
}
const settled = () => new Promise((r) => setTimeout(r, 30))
const someone = (from: ReturnType<typeof curves>, who: keyof typeof FIVE = 'man') => {
  const person = createPerson(1, FIVE[who])
  return move(createRig(measure(person)), person, from)
}
const go = (m: Moving, seconds: number): Frame => { let f = m.current; for (let i = 0; i < seconds * 60; i++) f = m.advance(1 / 60); return f }
const gone = (m: Moving) => Math.hypot(m.current.com[0], m.current.com[2])
const apart = (a: Frame, b: Frame) => Math.max(...a.world.position.map((p, k) => Math.hypot(...p.map((v, c) => v - b.world.position[k][c]))))

describe('while the curves are on their way', () => {
  test('somebody stands at rest, and the order is obeyed when they come', async () => {
    const s = server(), m = someone(curves(files, s.get))
    m.command({ action: 'walk' })
    go(m, 2)
    expect(m.current.state).toBe('stand')
    expect(gone(m)).toBeLessThan(0.1)
    await s.open()
    go(m, 3)
    expect(m.current.state).toBe('walk')
    expect(gone(m)).toBeGreaterThan(2)
  })
  test('they come without a jump, however long somebody stood', async () => {
    const s = server(), late = someone(curves(files, s.get)), q = server()
    await q.open()
    const there = curves(files, q.get)
    await there.bring('walk')
    const early = someone(there)
    for (let i = 0; i < 400; i++) {
      if (i === 200) await s.open()
      expect(apart(late.advance(1 / 60), early.advance(1 / 60))).toBeLessThan(1e-9)
    }
    late.command({ action: 'walk' })
    early.command({ action: 'walk' })
    expect(apart(go(late, 3), go(early, 3))).toBeLessThan(1e-9)
  })
  test('they come without a jump to somebody who shifts their weight, looks round and wants to turn, and who turns then', async () => {
    const ask = (t: number): Ask => ({ face: 1.2, lead: { chest: 1.2, hips: 1.2 }, look: { yaw: 0.5 * Math.sin(t), pitch: 0.1 }, stand: { left: 0.5 + 0.3 * Math.sin(t * 0.8), sway: [0.01 * Math.sin(t), 0], free: { ahead: 0.05, out: 0.03, turn: 0.2 } }, breath: { phase: (t / 4) % 1, depth: 1 } })
    for (const at of [150, 230, 310]) {
      const s = server(), m = someone(curves(files, s.get))
      let was = m.current, most = 0, before = 0
      for (let i = 0; i < at + 400; i++) {
        if (i === at) {
          expect(m.told.arrived).toBe(false)
          before = most
          most = 0
          await s.open()
        }
        const now = m.advance(1 / 60, ask(i / 60))
        if (i > 1 && i < at + 3) most = Math.max(most, apart(now, was))
        was = now
      }
      expect(most).toBeLessThan(Math.max(before, 0.004))
      expect(m.current.heading).toBeCloseTo(1.2, 1)
      expect(m.told.arrived).toBe(true)
    }
  })
  test('the newest order is the one obeyed, and a stop takes it back', async () => {
    const s = server(), from = curves(files, s.get), runs = someone(from), stays = someone(from)
    runs.command({ action: 'walk' })?.catch(() => {})
    runs.command({ action: 'run' })
    stays.command({ action: 'walk' })
    stays.command({ action: 'stop' })
    await s.open()
    go(runs, 4)
    go(stays, 4)
    expect(runs.current.state).toBe('run')
    expect(gone(stays)).toBeLessThan(0.1)
  })
})

describe('when curves cannot be had', () => {
  test('it says which address failed, nobody moves by the old engine, and asking again is asking the server again', async () => {
    const s = server(), from = curves(files, s.get), m = someone(from)
    s.broken.add('run.json')
    await s.open()
    await expect(from.bring('walk')).rejects.toThrow(files['run.json'])
    await expect(m.command({ action: 'walk' })).rejects.toThrow(files['run.json'])
    go(m, 3)
    expect(m.current.state).toBe('stand')
    expect(gone(m)).toBeLessThan(0.1)
    s.broken.clear()
    await m.command({ action: 'walk' })
    go(m, 3)
    expect(gone(m)).toBeGreaterThan(2)
  })
  test.each([
    ['stairs', 'stairs.json', { action: 'stairs', direction: 'up', riser: 0.17, count: 4 }],
    ['crouch', 'acts.json', { action: 'crouch', depth: 1 }],
  ] as const)('of the %s: somebody stays standing, hears why, and still walks', async (_, file, order) => {
    const s = server(), from = curves(files, s.get), m = someone(from)
    s.broken.add(file)
    await s.open()
    await from.bring('walk')
    const height = m.current.world.position[bone('head')][1]
    await expect(m.command(order)).rejects.toThrow(files[file])
    go(m, 3)
    expect(m.current.state).toBe('stand')
    expect(m.flights).toHaveLength(0)
    expect(Math.abs(m.current.world.position[bone('head')][1] - height)).toBeLessThan(0.01)
    m.command({ action: 'walk' })
    go(m, 3)
    expect(m.current.state).toBe('walk')
    s.broken.clear()
    m.command({ action: 'stop' })
    go(m, 3)
    await m.command(order)
    go(m, 2)
    expect(m.current.state).not.toBe('stand')
  })
})

test('everybody shares one set of curves, stairs and crouching are fetched when first asked for, or before', async () => {
  const s = server()
  await s.open()
  const from = curves(files, s.get), people = (Object.keys(FIVE) as (keyof typeof FIVE)[]).map((who) => someone(from, who))
  await Promise.all(people.map((m) => m.command({ action: 'walk' })))
  expect(s.asked.sort()).toEqual(['gait.json', 'run.json', 'steps.json'].map((n) => files[n as CurveFile]).sort())
  await from.bring('crouch')
  await Promise.all(people.map((m) => m.command({ action: 'stairs', direction: 'up' })))
  await from.bring('stairs')
  expect(s.asked).toHaveLength(5)
  expect(new Set(s.asked).size).toBe(5)
})

// a body made again in the middle of something goes on shifting its weight where the one before it was
test('somebody can begin at the clock of who stood there before, and stands as they would have by then', async () => {
  const from = curves(files, async (url) => read(url)), person = createPerson(1, FIVE.man), rig = createRig(measure(person))
  await from.bring('walk')
  const stands = (at: number, seconds: number) => {
    const m = move(rig, person, from, at)
    expect(m.time).toBe(at)
    return go(m, seconds)
  }
  const off = (begins: (t: number) => number) => Math.max(...[6, 9, 14, 21].map((t) => apart(stands(begins(t), 3), stands(0, t))))
  expect(off((t) => t - 3)).toBeLessThan(0.002)
  // the measure sees a clock that began again
  expect(off(() => 0)).toBeGreaterThan(0.004)
})

/** What can go wrong with taking something, and is tried here: it is asked for before the curves are here, or they never come; by somebody who
 *  walks, runs, crouches or is about to set off; nobody can tell when it is in the hands, or down again; another order takes its place and the
 *  answer never comes; it is refused only after they stopped for nothing; and a box vanishes or is left behind when they run or take the stairs. */
describe('what is taken and put down', () => {
  const box = (mass = 4): Thing => ({ size: [0.32, 0.24, 0.24], mass, at: [0, 0, 0], yaw: 0, roll: 0 }), ball = (): Thing => ({ size: [0.07, 0.07, 0.07], mass: 0.1, at: [0, 0, 0], yaw: 0, roll: 0, round: true })
  const there = async () => { const q = server(); await q.open(); const from = curves(files, q.get); await from.bring('crouch'); return someone(from) }
  /** goes on until the answer is there, and says how many seconds that took */
  const until = (m: Moving, wish: Wish, most = 15) => { let i = 0; while ((wish.state === 'thinks' || wish.state === 'goes') && i++ < most * 60) m.advance(1 / 60); return i / 60 }
  test.each([['belly', box], ['shoulder', box], ['hand', ball]] as const)('to the %s: the answer ends when they have it, and again when it is down', async (to, make) => {
    const m = await there(), thing = make()
    expect(m.has).toBeUndefined()
    const took = m.take(thing, to)
    // something light is worked out at once, and is on its way
    expect(['thinks', 'goes']).toContain(took.state)
    expect(until(m, took)).toBeGreaterThan(2)
    expect(took.state).toBe('done')
    expect(m.has).toBe(thing)
    expect(thing.at[1]).toBeGreaterThan(0.5)
    m.command({ action: 'walk' })
    go(m, 4)
    expect(m.has).toBe(thing)
    expect(Math.hypot(thing.at[0], thing.at[2])).toBeGreaterThan(2)
    // asked while they walk
    const down = m.putDown()
    until(m, down)
    expect(down.state).toBe('done')
    expect(m.has).toBeUndefined()
    expect(thing.at[1]).toBeCloseTo(thing.size[1] / 2, 2)
    expect(m.current.state).toBe('stand')
  })
  test.each(['walk', 'run', 'crouch'] as const)('whoever does this first ends it: %s', async (action) => {
    const m = await there(), thing = box()
    void m.command({ action })
    go(m, 5)
    const took = m.take(thing)
    until(m, took, 25)
    expect(took.state).toBe('done')
    expect(thing.at[1]).toBeGreaterThan(0.7)
  })
  test('asked for as they set off, they stop and take it', async () => {
    const m = await there(), thing = box()
    m.command({ action: 'walk' })
    go(m, 0.3)
    const took = m.take(thing)
    until(m, took, 25)
    expect(took.state).toBe('done')
  })
  test('asked for before the curves are here it is taken when they come, and what comes after it takes its place', async () => {
    const s = server(), m = someone(curves(files, s.get)), other = someone(curves(files, s.get)), took = m.take(box()), left = other.take(box())
    other.command({ action: 'walk' })
    go(m, 1)
    go(other, 1)
    expect(took.state).toBe('thinks')
    expect(left.state).toBe('dropped')
    await s.open()
    await settled()
    until(m, took)
    expect(took.state).toBe('done')
    go(other, 4)
    expect(gone(other)).toBeGreaterThan(2)
    expect(other.has).toBeUndefined()
  })
  test('curves that do not come refuse it with their address', async () => {
    const s = server()
    s.broken.add('acts.json')
    const m = someone(curves(files, s.get)), took = m.take(box())
    await s.open()
    await settled()
    expect(took.state).toBe('refused')
    expect(String(took.error)).toContain('acts.json')
  })
  test('what is too heavy is refused at once, and whoever walks goes on', async () => {
    const m = await there()
    m.command({ action: 'walk' })
    go(m, 4)
    for (const [thing, to] of [[box(80), 'belly'], [box(), 'hand']] as const) {
      const took = m.take(thing, to)
      expect(took.state).toBe('refused')
      expect(String(took.error)).toMatch(/up to [\d.]+ (kg|cm)/)
    }
    const was = gone(m)
    go(m, 2)
    expect(gone(m)).toBeGreaterThan(was + 1.5)
  })
  test('walking again before they went for it leaves it there', async () => {
    const m = await there(), took = m.take(box())
    go(m, 0.05)
    m.command({ action: 'walk' })
    expect(took.state).toBe('dropped')
    go(m, 4)
    expect(gone(m)).toBeGreaterThan(2)
    expect(m.has).toBeUndefined()
  })
  test('with a box nobody runs, crouches or takes stairs, and it stays where it is; with a ball they do', async () => {
    const m = await there(), thing = box()
    until(m, m.take(thing))
    for (const c of [{ action: 'run' }, { action: 'crouch' }, { action: 'stairs', direction: 'up' }] as const) expect(() => m.command(c)).toThrow(/put the box down first/)
    go(m, 1)
    expect(m.has).toBe(thing)
    expect(thing.at[1]).toBeGreaterThan(0.7)
    const n = await there()
    until(n, n.take(ball(), 'hand', 'l'))
    n.command({ action: 'run' })
    go(n, 6)
    expect(n.current.state).toBe('run')
    expect(n.has?.at[1]).toBeGreaterThan(0.5)
  })
  test('from the belly to the shoulder, and nothing to put down is an answer too', async () => {
    const m = await there(), thing = box()
    expect(m.putDown().state).toBe('refused')
    until(m, m.take(thing))
    const low = thing.at[1], up = m.take(thing, 'shoulder', 'l')
    until(m, up)
    expect(up.state).toBe('done')
    expect(thing.at[1]).toBeGreaterThan(low + 0.3)
  })
})

// Told to stop and to face another way at once, as whoever sends somebody to a place does, they walked on: the second order took back a stop that still waited for the right foot.
describe('stop and face that way', () => {
  test.each(['walk', 'run'] as const)('out of a %s they stop and stand facing it', async (action) => {
    const s = server(), from = curves(files, s.get)
    await s.open()
    await from.bring('walk')
    for (const after of [2, 2.2, 2.4, 2.6]) {
      const m = someone(from)
      m.command({ action })
      for (let i = 0; i < after * 60; i++) m.advance(1 / 60)
      const [x, , z] = m.current.com
      m.command({ action: 'stop' })
      // some say it once, some in every tick
      for (let i = 0; i < 480; i++) { if (i === 0 || (after > 2.3 && i < 200)) m.command({ action: 'turn', heading: 2 }); m.advance(1 / 60) }
      expect(m.current.state).toBe('stand')
      expect(m.current.speed).toBeLessThan(0.05)
      expect(Math.abs(m.current.heading - 2)).toBeLessThan(0.06)
      expect(Math.hypot(m.current.com[0] - x, m.current.com[2] - z)).toBeLessThan(action === 'run' ? 5 : 2)
    }
  })
})
