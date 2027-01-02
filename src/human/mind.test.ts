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
  ['take', { thing: { size: [0.3, 0.3, 0.3], mass: 2 } }, 'acts.json'],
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

// What could go wrong with something to carry: it is drawn in the wrong place when the person stands elsewhere or faces another way, it jumps
// between two pictures, it is gone after an order or a cut, a refusal is thrown or logged or stops nothing, an order that cannot be had with it
// ends the one that goes on, or what is not a thing gets through to the engine.
const box = { size: [0.34, 0.28, 0.28], mass: 8 } as const, tin = { size: [0.08, 0.11, 0.08], mass: 1 } as const
const elsewhere = async () => {
  const s = server(), { from, mind } = someone(s)
  await s.open()
  await from.bring('crouch')
  mind.place({ at: [5, 0, -3], facing: 2 })
  return mind
}
/** how far ahead of the person and to their side it is, and how high its middle */
const seen = (mind: Mind) => {
  const { at } = mind.has!, x = at[0] - mind.at[0], z = at[2] - mind.at[2], s = Math.sin(mind.facing), c = Math.cos(mind.facing)
  return { ahead: x * s + z * c, aside: Math.abs(x * c - z * s), high: at[1] }
}
const until = (mind: Mind, job: { status: string }, most = 25) => { for (let i = 0; i < most * 60 && job.status === 'running'; i++) mind.tick() }

test('a box is taken from the floor, carried to a place and set down there, and is always where the hands are', async () => {
  const mind = await elsewhere(), up = mind.do('take', { thing: box })
  let last: readonly number[] | undefined, first: number | undefined, most = 0
  const follow = (job: { status: string }, seconds = 25) => {
    for (let i = 0; i < seconds * 60 && job.status === 'running'; i++) {
      mind.tick()
      for (const share of [0.5, 1]) {
        mind.pose(share)
        const { has } = mind
        if (!has) continue
        first ??= has.at[1]
        if (last) most = Math.max(most, Math.hypot(...has.at.map((v, k) => v - last![k])))
        last = has.at
        expect(Math.hypot(...has.turn)).toBeCloseTo(1, 5)
      }
    }
  }
  follow(up)
  await expect(up.done).resolves.toBe('done')
  expect(first).toBeCloseTo(0.14, 2)
  expect(mind.has!.thing).toBe(box)
  const held = seen(mind)
  expect(held.high).toBeGreaterThan(0.8)
  expect(held.ahead).toBeGreaterThan(0.2)
  expect(held.ahead).toBeLessThan(0.6)
  expect(held.aside).toBeLessThan(0.06)
  const there = mind.do('walk', { to: [9, 0, -3] })
  follow(there)
  await expect(there.done).resolves.toBe('done')
  expect(Math.hypot(mind.at[0] - 9, mind.at[2] + 3)).toBeLessThan(0.5)
  expect(seen(mind).ahead).toBeGreaterThan(0.2)
  const down = mind.do('put', {})
  follow(down)
  await expect(down.done).resolves.toBe('done')
  expect(mind.has).toBeUndefined()
  expect(last![1]).toBeCloseTo(0.14, 2)
  // two metres a second is 1.7 cm in half a tick
  expect(most).toBeLessThan(0.025)
})

test('a box before the belly goes up to the shoulder that was named', async () => {
  const mind = await elsewhere()
  until(mind, mind.do('take', { thing: box }))
  const up = mind.do('take', { to: 'shoulder', side: 'left' })
  until(mind, up)
  await expect(up.done).resolves.toBe('done')
  const { at } = mind.has!, x = at[0] - mind.at[0], z = at[2] - mind.at[2]
  // the left side of whoever faces +Z is +X
  expect(x * Math.cos(mind.facing) - z * Math.sin(mind.facing)).toBeGreaterThan(0.1)
  expect(at[1]).toBeGreaterThan(1.4)
})

test.each([
  ['too heavy', { size: [0.34, 0.28, 0.28], mass: 90 }, undefined, /\d+(\.\d+)? kg/],
  ['too large for the hand', { size: [0.3, 0.3, 0.3], mass: 1 }, 'hand', /\d+ cm/],
] as const)('what is %s ends the order with the limit, and nobody moves', async (_, thing, to, says) => {
  const mind = await elsewhere(), job = mind.do('take', { thing, to })
  until(mind, job, 5)
  await expect(job.done).resolves.toBe('interrupted')
  expect(job.error?.message).toMatch(says)
  expect(mind.has).toBeUndefined()
  expect(mind.doing).toBe('stand')
  // an answer, not a fault
  expect(said).not.toHaveBeenCalled()
  const off = mind.do('walk', { heading: 0 })
  go(mind, 2)
  expect(off.status).toBe('running')
  expect(mind.doing).toBe('walk')
})

test('what cannot be done with a box ends at once with the reason, while the walk goes on with it', async () => {
  const mind = await elsewhere()
  until(mind, mind.do('take', { thing: box }))
  const walk = mind.do('walk', { heading: 0 })
  go(mind, 3)
  for (const [action, how] of [['run', { heading: 0 }], ['crouch', {}], ['stairs', { direction: 'up' }]] as const) {
    const job = mind.do(action, how as never)
    expect(job.status).toBe('interrupted')
    expect(job.error?.message).toMatch(/put .* down first/)
  }
  go(mind, 1)
  expect(walk.status).toBe('running')
  expect(mind.doing).toBe('walk')
  expect(mind.has!.thing).toBe(box)
  expect(() => mind.place({ at: [0, 0, 0] })).toThrow(/down first/)
  expect(mind.has!.thing).toBe(box)
})

test('somebody runs with something light in one hand and puts it down', async () => {
  const mind = await elsewhere()
  until(mind, mind.do('take', { thing: tin, to: 'hand' }))
  expect(mind.has!.thing).toBe(tin)
  mind.do('run', { heading: 0 })
  go(mind, 3)
  expect(mind.doing).toBe('run')
  expect(mind.has!.thing).toBe(tin)
  const down = mind.do('put', {})
  until(mind, down)
  expect(down.status).toBe('done')
  expect(mind.has).toBeUndefined()
})

test('a lift that is under way is finished whatever comes next, so that the box is never left in the air', async () => {
  for (const next of ['stop', 'walk'] as const) {
    const mind = await elsewhere(), job = mind.do('take', { thing: box })
    for (let i = 0; i < 600 && !(mind.has && mind.has.at[1] > 0.3); i++) mind.tick()
    mind.do(next, {})
    expect(job.status).toBe('interrupted')
    for (let i = 0; i < 300; i++) { mind.tick(); expect(mind.has!.thing).toBe(box) }
    expect(mind.has!.at[1]).toBeGreaterThan(0.8)
    expect(mind.doing).toBe(next === 'walk' ? 'walk' : 'stand')
  }
})

test('nobody takes what is no thing, nor puts down what they do not have', async () => {
  const mind = await elsewhere(), walk = mind.do('walk', { heading: 0 })
  for (const how of [{}, { thing: { size: [0.3, 0.3], mass: 2 } }, { thing: { size: [0.3, -0.3, 0.3], mass: 2 } }, { thing: { size: [0.3, 0.3, 0.3], mass: NaN } }, { thing: box, to: 'head' }, { thing: box, side: 'r' }]) expect(() => mind.do('take', how as never)).toThrow()
  expect(walk.status).toBe('running')
  const put = mind.do('put', {})
  expect(put.status).toBe('interrupted')
  expect(put.error?.message).toMatch(/do not have/)
  expect(walk.status).toBe('running')
})

test('whoever follows a runner with the camera finds the body that is drawn, also in the pictures between two ticks', async () => {
  const s = server(), { mind } = someone(s)
  await s.open()
  mind.do('run', { speed: 7 })
  await live(mind, 1)
  go(mind, 8)
  expect(mind.speed).toBeGreaterThan(6)
  // the hips, in meters ahead of where the camera looks, in every picture of a fast screen
  const ahead: number[] = []
  for (let i = 0; i < 120; i++) {
    if (i % 2 === 0) mind.tick()
    const [x, , z] = mind.pose((i % 2) / 2).pose.translation, { at, facing } = mind.root, [cx, , cz] = mind.center
    const dx = at[0] + Math.cos(facing) * x + Math.sin(facing) * z - cx, dz = at[2] - Math.sin(facing) * x + Math.cos(facing) * z - cz
    ahead.push(dx * Math.sin(mind.facing) + dz * Math.cos(mind.facing))
  }
  const jumps = ahead.slice(1).map((v, i) => Math.abs(v - ahead[i]))
  expect(Math.max(...jumps)).toBeLessThan(0.015)
})
