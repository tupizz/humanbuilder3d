/**
 * Somebody of the library whose curves have to be fetched first. What can go wrong, and is tried here:
 * the curves are late or never come, for the first walk, a turn, stairs or a crouch; the order is never told so and waits for ever;
 * a goal that is followed in every tick asks the server in every tick; an order given before a cut to another place comes true
 * after it, or its failure ends what was asked for since; and somebody walking goes on for ever when the stairs do not come.
 */
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { CURVE_FILES, curves, type CurveFile } from '../motion/moves.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { Mind } from './mind.ts'

const files = Object.fromEntries(CURVE_FILES.map((name) => [name, `https://elsewhere.example/moves/${name}`])) as Record<CurveFile, string>
function server() {
  const asked: string[] = [], held: (() => void)[] = [], broken = new Set<CurveFile>()
  let open = false
  const get = (url: string) => {
    asked.push(url)
    return new Promise<unknown>((yes, no) => {
      const name = url.split('/').at(-1) as CurveFile
      const answer = () => (broken.has(name) ? no(new Error('404')) : yes(JSON.parse(readFileSync(new URL(`../motion/real/data/${name}`, import.meta.url), 'utf8'))))
      if (open) answer()
      else held.push(answer)
    })
  }
  return { asked, broken, get, open: async () => { open = true; held.splice(0).forEach((answer) => answer()); await settled() } }
}
const settled = () => new Promise((r) => setTimeout(r, 30))
const someone = (s: ReturnType<typeof server>) => { const person = createPerson(1, { sex: 1, age: 30, height: 1.78 }), from = curves(files, s.get); return { from, mind: new Mind(person, measure(person), {}, from) } }
const go = (mind: Mind, seconds: number) => { for (let i = 0; i < seconds * 60; i++) mind.tick() }
/** ticks with time for what was fetched to arrive in between, as on a page */
const live = async (mind: Mind, seconds: number) => { for (let i = 0; i < seconds * 6; i++) { go(mind, 1 / 6); await settled() } }
const gone = (mind: Mind) => Math.hypot(mind.at[0], mind.at[2])

let said: ReturnType<typeof vi.spyOn>
beforeEach(() => { said = vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { said.mockRestore() })

test('somebody told to go to a place before the curves are here stands, then goes there and the order ends', async () => {
  const s = server(), { mind } = someone(s), job = mind.do('walk', { to: [0, 0, 3] })
  go(mind, 2)
  expect(mind.doing).toBe('stand')
  expect(gone(mind)).toBeLessThan(0.1)
  expect(job.status).toBe('running')
  await s.open()
  go(mind, 8)
  await expect(job.done).resolves.toBe('done')
  expect(Math.hypot(mind.at[0], mind.at[2] - 3)).toBeLessThan(0.4)
  expect(job.error).toBeUndefined()
  expect(said).not.toHaveBeenCalled()
})

test.each([
  ['walk', { to: [0, 0, 3] }, 'run.json'],
  ['run', { heading: 0 }, 'gait.json'],
  ['turn', { to: 1.5 }, 'steps.json'],
  ['stairs', { direction: 'up' }, 'stairs.json'],
  ['crouch', {}, 'acts.json'],
] as const)('when the curves of "%s" do not come somebody stands, and the order ends with the address that failed', async (action, how, file) => {
  const s = server(), { mind } = someone(s)
  s.broken.add(file)
  const job = mind.do(action, how as never)
  go(mind, 1)
  await s.open()
  await live(mind, 1)
  expect(job.status).toBe('interrupted')
  await expect(job.done).resolves.toBe('interrupted')
  expect(job.error?.message).toContain(files[file])
  expect(said).toHaveBeenCalledTimes(1)
  expect(String(said.mock.calls[0])).toContain(files[file])
  expect(mind.doing).toBe('stand')
  expect(gone(mind)).toBeLessThan(0.1)
  expect(Math.abs(mind.facing)).toBeLessThan(0.05)
  // once here and once for the order, not in every tick
  expect(s.asked.filter((url) => url === files[file]).length).toBeLessThanOrEqual(2)
  s.broken.clear()
  const again = mind.do(action, how as never)
  await live(mind, 3)
  expect(again.error).toBeUndefined()
  expect(mind.doing !== 'stand' || again.status === 'done').toBe(true)
})

test('somebody walking stops when the stairs they were told to take do not come', async () => {
  const s = server(), { from, mind } = someone(s)
  s.broken.add('stairs.json')
  await s.open()
  await from.bring('walk')
  mind.do('walk', { heading: 0 })
  go(mind, 3)
  const job = mind.do('stairs', { direction: 'up' })
  await live(mind, 3)
  expect(job.error?.message).toContain(files['stairs.json'])
  expect(mind.doing).toBe('stand')
  expect(mind.speed).toBeLessThan(0.05)
})

test('after a cut to another place nothing asked before it comes true, nor does its failure touch what was asked since', async () => {
  const s = server(), { mind } = someone(s), old = mind.do('walk', { to: [0, 0, 3] })
  mind.place({ at: [5, 0, 5] })
  expect(old.status).toBe('interrupted')
  await s.open()
  go(mind, 3)
  expect(Math.hypot(mind.at[0] - 5, mind.at[2] - 5)).toBeLessThan(0.1)

  const t = server(), { from, mind: other } = someone(t)
  t.broken.add('stairs.json')
  await t.open()
  await from.bring('walk')
  const lost = other.do('stairs', { direction: 'up' })
  other.place({ at: [0, 0, 0] })
  const now = other.do('walk', { heading: 0 })
  await live(other, 2)
  expect(lost.error).toBeUndefined()
  expect(now.status).toBe('running')
  expect(other.doing).toBe('walk')
})

test('what is told to stop while the curves are on their way never begins', async () => {
  const s = server(), { mind } = someone(s), job = mind.do('run', { heading: 0 })
  job.stop()
  await s.open()
  go(mind, 3)
  expect(gone(mind)).toBeLessThan(0.1)
  expect(said).not.toHaveBeenCalled()
})

test('somebody stands where they are put, whichever way they face, and stays there when they are made again', async () => {
  const s = server(), { from, mind } = someone(s)
  await s.open()
  await from.bring('walk')
  const spot = { at: [2, 0, -3] as [number, number, number], facing: 2 }, off = (m: Mind) => Math.hypot(m.at[0] - 2, m.at[2] + 3)
  mind.place(spot)
  expect(off(mind)).toBeLessThan(0.001)
  let again = mind
  for (let i = 0; i < 5; i++) again = new Mind(mind.person, measure(mind.person), { at: again.at, facing: again.facing }, from)
  expect(off(again)).toBeLessThan(0.001)
  expect(again.facing).toBeCloseTo(2)
})

const WALKERS = { woman: { sex: 1, age: 30, height: 1.68 }, man: { sex: 0, age: 40, height: 1.82 }, 'man of 70': { sex: 0, age: 70, height: 1.75 } }
/** seconds somebody has for the way: straight at their pace, the turn on the spot, and three more */
const PACE = 1.2, TURN = 4.7
test.each(Object.keys(WALKERS).flatMap((who) => [[0, 0.4], [0, 1.2], [0, 3], [180, 0.4], [180, 1.2], [180, 3], [45, 0.85]].map(([angle, far]) => [who, far, angle] as [keyof typeof WALKERS, number, number])))(
  'a %s walks to a place %s m away, %s degrees to the side, in good time, and stays there',
  async (who, far, angle) => {
    const s = server(), from = curves(files, s.get), person = createPerson(1, WALKERS[who]), mind = new Mind(person, measure(person), {}, from), a = (angle * Math.PI) / 180, to: [number, number, number] = [far * Math.sin(a), 0, far * Math.cos(a)]
    await s.open()
    await from.bring('walk')
    const job = mind.do('walk', { to }), most = far / PACE + (angle / 180) * TURN + 3
    let took = 0
    for (; took < most && job.status === 'running'; took += 1 / 60) mind.tick()
    expect(job.status).toBe('done')
    go(mind, 2)
    expect(Math.hypot(mind.at[0] - to[0], mind.at[2] - to[2])).toBeLessThan(0.45)
    expect(mind.doing).toBe('stand')
  },
)

test.each<[string, (t: number) => [number, number, number]]>([
  ['crosses in front of them while they turn to it, and then stops', (t) => [3 * Math.cos(Math.min(t, 3) * 0.6), 0, -3 * Math.sin(Math.min(t, 3) * 0.6)]],
  ['walks on for ten seconds, and then stops', (t) => [1.5, 0, 1 + 0.8 * Math.min(t, 10)]],
  ['starts to move just as they arrive', (t) => [0, 0, 1 + 0.8 * Math.min(Math.max(0, t - 2.5), 3)]],
])('somebody follows a goal that %s', async (_, path) => {
  const s = server(), { from, mind } = someone(s), goal = { at: path(0) }
  await s.open()
  await from.bring('walk')
  const job = mind.do('walk', { to: goal })
  let t = 0
  for (; t < 25 && job.status === 'running'; t += 1 / 60) { goal.at = path(t); mind.tick() }
  expect(job.status).toBe('done')
  go(mind, 1)
  const end = path(60)
  expect(Math.hypot(mind.at[0] - end[0], mind.at[2] - end[2])).toBeLessThan(0.45)
})

test('an order that leaves somebody standing far from the place ends with a reason', async () => {
  const s = server(), { from, mind } = someone(s)
  await s.open()
  await from.bring('walk')
  // an engine that hears nothing
  ;(mind as unknown as { mover: { command(): void } }).mover.command = () => {}
  const job = mind.do('walk', { to: [2, 0, 0] })
  go(mind, 3.2)
  await expect(job.done).resolves.toBe('interrupted')
  expect(job.error?.message).toContain('did not get to')
})

test('an order to a place where they stand already takes the place of the walk that was asked for before it', async () => {
  const s = server(), { mind } = someone(s)
  await s.open()
  await live(mind, 0.2)
  const walk = mind.do('walk', { heading: 0 }), here = mind.do('walk', { to: [0, 0, 0.1] })
  await live(mind, 12)
  await expect(walk.done).resolves.toBe('interrupted')
  await expect(here.done).resolves.toBe('done')
  expect(mind.doing).toBe('stand')
  expect(Math.hypot(mind.at[0], mind.at[2] - 0.1)).toBeLessThan(0.4)
})
test('somebody who stands is not moved by an order to the place where they are', async () => {
  const s = server(), told = someone(s).mind, left = someone(s).mind
  await s.open()
  await live(told, 0.2)
  await live(left, 0.2)
  const job = told.do('walk', { to: [0, 0, 0.1] })
  await live(told, 2)
  await live(left, 2)
  await expect(job.done).resolves.toBe('done')
  expect(Math.hypot(told.at[0] - left.at[0], told.at[2] - left.at[2])).toBeLessThan(1e-6)
})
