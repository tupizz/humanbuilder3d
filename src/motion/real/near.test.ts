/**
 * Somebody with something in their hands is sent to a place a step or a few away. Written from what could go wrong: they walk past it,
 * go round it for ever, or stop short of it; they never turn to what lies behind; the order ends while they still move; the box swings,
 * is left behind in the turn or comes away from who has it; and they come to rest with the weight of both beyond their feet.
 * `CROWD=1` asks all five people for every place; otherwise the five take turns.
 */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { Mind } from '../../human/mind.ts'
import { bone } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { CURVE_FILES, curves, type CurveFile, type Moving, type Taken, type Thing } from '../moves.ts'
import { FIVE } from '../scenarios.ts'

const FPS = 60, WHO = Object.keys(FIVE) as (keyof typeof FIVE)[]
const HOW: [Taken, Vec3, number][] = [['belly', [0.46, 0.34, 0.34], 8], ['shoulder', [0.32, 0.24, 0.24], 8], ['hand', [0.08, 0.12, 0.08], 2]]
const FAR = [0.6, 1.2, 3], WAY = [['ahead', 1], ['behind', -1]] as const
const files = Object.fromEntries(CURVE_FILES.map((n) => [n, n])) as Record<CurveFile, string>
const from = curves(files, async (n) => JSON.parse(readFileSync(new URL(`data/${n}`, import.meta.url), 'utf8')))
const ALL = HOW.flatMap(([to, size, mass]) => WAY.flatMap(([way, sign]) => FAR.map((far) => ({ to, size, mass, way, sign, far }))))
const CASES = ALL.flatMap((c, i) => (process.env.CROWD ? WHO : [WHO[i % WHO.length]]).map((who) => ({ ...c, who })))

test.each(CASES)('$who with something at the $to goes $far m $way, and stands there with it', async ({ who, to, size, mass, sign, far }) => {
  await from.bring('walk')
  await from.bring('crouch')
  const own = createPerson(1, FIVE[who] as PersonPatch), body = measure(own), mind = new Mind(own, body, {}, from), { mover } = mind as unknown as { mover: Moving }
  const thing: Thing = { size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }
  mind.tick()
  const has = mover.take(thing, to)
  for (let i = 0; i < 16 * FPS && has.state !== 'done'; i++) mind.tick()
  expect(has.state).toBe('done')
  for (let i = 0; i < FPS; i++) mind.tick()

  const [x, y, z] = mind.at, goal: Vec3 = [x + Math.sin(mind.facing) * far * sign, y, z + Math.cos(mind.facing) * far * sign]
  const off = () => Math.hypot(mind.at[0] - goal[0], mind.at[2] - goal[2])
  // from what has the box to its middle: the chest for the belly and the shoulder, else the hand
  const holds = bone(to === 'hand' ? 'hand_r' : 'spine_03'), arm = () => Math.hypot(...mover.current.world.position[holds].map((v, k) => v - thing.at[k]))
  const first = arm(), at: Vec3[] = []
  let strays = 0, ticks = 0
  const job = mind.do('walk', { to: goal })
  const go = () => { mind.tick(); at.push([...thing.at]); strays = Math.max(strays, Math.abs(arm() - first)) }
  for (; ticks < 15 * FPS && job.status === 'running'; ticks++) go()
  expect(job.status, `still ${off().toFixed(2)} m away after 15 s`).toBe('done')
  // it takes them two seconds to settle; after that they only shift their weight, as anybody who stands
  for (let i = 0; i < 3 * FPS; i++) go()

  const { current: f } = mover, soles = mover.soles(), all = [soles.l.heel, soles.l.toe, soles.r.heel, soles.r.toe], w = body.weight
  const both = [0, 2].map((k) => (f.com[k] * w + thing.at[k] * mass) / (w + mass)), mid = [0, 2].map((k) => all.reduce((a, p) => a + p[k] / 4, 0))
  const s = Math.sin(f.heading), c = Math.cos(f.heading), side = (p: number[]) => p[0] * c - p[1] * s, on = (p: number[]) => p[0] * s + p[1] * c
  const feet = all.map((p) => [p[0], p[2]]), wide = Math.abs(side([soles.l.ball[0] - soles.r.ball[0], soles.l.ball[2] - soles.r.ball[2]])), last = at.slice(-FPS)
  const push = Math.max(...at.slice(2).map((p, i) => Math.hypot(...p.map((v, k) => v - 2 * at[i + 1][k] + at[i][k])) * FPS * FPS)) / 9.81
  if (process.env.SAY) console.log(JSON.stringify({ who, to, far: far * sign, off: +off().toFixed(2), s: +(ticks / FPS).toFixed(1), strays: +strays.toFixed(3), push: +push.toFixed(2), side: +(side(both) - side(mid)).toFixed(3), wide: +wide.toFixed(2), ahead: +(on(both) - on(mid)).toFixed(3) }))
  expect(off()).toBeLessThan(0.45)
  expect(f.state).toBe('stand')
  expect(mover.has).toBe(thing)
  expect(strays).toBeLessThan(to === 'hand' ? 0.03 : 0.12)
  // the same as in the tests of a walk straight on: a hand swings, a trunk is only pushed when a foot lands
  // for a place behind they turn first, and the hips still go 3 mm there and back in one tick as the last foot of a turn lands: not repaired yet (docs/movement.md)
  expect(push).toBeLessThan({ belly: 0.9, shoulder: sign < 0 ? 1.25 : 1.2, hand: 6 }[to])
  expect(Math.abs(side(both) - side(mid))).toBeLessThan(wide / 4)
  expect(on(both)).toBeGreaterThan(Math.min(...feet.map(on)))
  expect(on(both)).toBeLessThan(Math.max(...feet.map(on)))
  expect(Math.max(...[0, 1, 2].map((k) => Math.max(...last.map((p) => p[k])) - Math.min(...last.map((p) => p[k]))))).toBeLessThan(0.03)
})

const LOADS = HOW.map(([to, size, mass]) => ({ to, size, mass }))
/** somebody of 30, and what they are about to take */
async function takes(to: Taken, size: Vec3, mass: number) {
  await from.bring('walk')
  await from.bring('crouch')
  const own = createPerson(1, FIVE.man as PersonPatch), mind = new Mind(own, measure(own), {}, from), { mover } = mind as unknown as { mover: Moving }, thing: Thing = { size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }
  mind.tick()
  return { mind, mover, thing, has: mover.take(thing, to) }
}

test.each(LOADS)('who is sent off while the thing for the $to is still on its way up has it first, and then goes', async ({ to, size, mass }) => {
  const { mind, mover, thing, has } = await takes(to, size, mass)
  for (let i = 0; i < 1.5 * FPS; i++) mind.tick()
  const goal: Vec3 = [0, 0, 2.5], job = mind.do('walk', { to: goal })
  for (let i = 0; i < 22 * FPS && job.status === 'running'; i++) mind.tick()
  expect(job.error?.message).toBeUndefined()
  expect(job.status).toBe('done')
  for (let i = 0; i < 2 * FPS; i++) mind.tick()
  expect(Math.hypot(mind.at[0] - goal[0], mind.at[2] - goal[2])).toBeLessThan(0.45)
  expect(mind.doing).toBe('stand')
  if (has.state === 'done') expect(mover.has).toBe(thing)
})

test.each(LOADS)('who has something at the $to follows a place that crosses in front of them while they turn to it', async ({ to, size, mass }) => {
  const { mind, mover, thing, has } = await takes(to, size, mass)
  for (let i = 0; i < 16 * FPS && has.state !== 'done'; i++) mind.tick()
  const [x, , z] = mind.at, path = (t: number): Vec3 => [x + 3 * Math.cos(Math.min(t, 3) * 0.6), 0, z - 3 * Math.sin(Math.min(t, 3) * 0.6)], goal = { at: path(0) }, job = mind.do('walk', { to: goal })
  let t = 0
  for (; t < 25 && job.status === 'running'; t += 1 / FPS) { goal.at = path(t); mind.tick() }
  expect(job.status).toBe('done')
  for (let i = 0; i < FPS; i++) mind.tick()
  expect(Math.hypot(mind.at[0] - goal.at[0], mind.at[2] - goal.at[2])).toBeLessThan(0.45)
  expect(mover.has).toBe(thing)
})
