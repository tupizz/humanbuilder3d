import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { Mind } from '../../src/human/mind.ts'
import { bone } from '../../src/body/skeleton.ts'
import { forward } from '../../src/body/pose.ts'
import { move, curves, CURVE_FILES, type CurveFile } from '../../src/motion/moves.ts'
import { measure } from '../../src/person/measure.ts'
import { createRig } from '../../src/motion/solver.ts'
import { sample } from './check.ts'
import { dot, normalize, sub, type Vec3 } from '../../src/person/vec.ts'

const p = sample[10], m = measure(p), rig = createRig(m)
const files = Object.fromEntries(CURVE_FILES.map(n => [n, n])) as Record<CurveFile, string>
function from() {
  const asked: string[] = []
  const shared = curves(files, async n => {
    asked.push(n)
    return JSON.parse(readFileSync(new URL('../../src/motion/real/data/' + n, import.meta.url), 'utf8'))
  })
  return { asked, shared }
}
function ticks(mind: Mind, n: number) {
  for (let i = 0; i < n; i++) mind.tick()
  return forward(rig.rest, mind.pose(1).pose).position
}

test('each source loads once on demand and a superseded order stays cancelled', async () => {
  const { asked, shared } = from()
  await shared.bring('walk')
  expect(asked).toEqual(['gait.json', 'run.json', 'steps.json'])
  const a = move(rig, p, shared), b = move(rig, p, shared)
  const first = a.command({ action: 'wave' })
  a.command({ action: 'stop' })
  await Promise.all([first, b.command({ action: 'talk' })])
  expect(asked.slice(3).sort()).toEqual(['talk.json', 'wave.json'])
  await Promise.all([shared.bring('gesture'), shared.bring('gesture')])
  expect(asked.slice(3).sort()).toEqual(['point.json', 'talk.json', 'wave.json'])
  expect(a.gesturing).toBe(false)
  expect(b.gesturing).toBe(true)
})

test('point uses world coordinates even after placing someone, then gives the gaze back and finishes lowering', async () => {
  const { shared } = from()
  await shared.bring('gesture')
  const mind = new Mind(p, m, { at: [3, 1, 2], facing: Math.PI / 2 }, shared)
  const to: Vec3 = [7, 2.2, 0], job = mind.do('point', { to })
  expect(mind.pointing).toEqual(to)
  const at = ticks(mind, 90), tip = at[bone('index_03_l')], start = at[bone('eye_l')]
  expect(dot(normalize(sub(tip, start)), normalize(sub(mind.inside(to), start)))).toBeGreaterThan(Math.cos(5 * Math.PI / 180))
  const stop = mind.do('stop', {})
  expect(job.status).toBe('interrupted')
  expect(mind.pointing).toBeUndefined()
  ticks(mind, 5)
  expect(stop.status).toBe('running')
  ticks(mind, 60)
  expect(stop.status).toBe('done')
  expect(() => mind.do('point', { to: [0, Infinity, 1] })).toThrow()
  expect(() => mind.do('wave', { width: -1 })).toThrow()
  expect(() => mind.do('talk', { turn: 0.5 })).toThrow()
})

test('the right hand rises while the feet walk and a stopped job releases the hand', async () => {
  const { shared } = from()
  await shared.bring('gesture')
  const mind = new Mind(p, m, {}, shared)
  const job = mind.do('wave', { speed: 1.31, width: 1 })
  let top = 0
  for (let i = 0; i < 270; i++) top = Math.max(top, ticks(mind, 1)[bone('hand_r')][1])
  expect(top).toBeGreaterThan(0.85 * p.height)
  expect(mind.at[2]).toBeGreaterThan(2)
  job.stop()
  const end = ticks(mind, 360)
  expect(job.status).toBe('interrupted')
  expect(end[bone('hand_r')][1]).toBeLessThan(0.6 * p.height)
})

test('interrupting a broad wave with a new gesture does not drop the hand in one tick', async () => {
  const { shared } = from()
  await shared.bring('gesture')
  const mind = new Mind(p, m, {}, shared)
  mind.do('wave', {})
  const wrist = bone('hand_r'), up = ticks(mind, 84)[wrist]
  mind.do('talk', {})
  expect(Math.hypot(...sub(ticks(mind, 1)[wrist], up))).toBeLessThan(0.08)
})

test('a point behind turns before the reach', async () => {
  const { shared } = from()
  await shared.bring('gesture')
  const mind = new Mind(p, m, {}, shared)
  mind.do('point', { to: [0, 1.3, -4] })
  const early = ticks(mind, 38)
  for (const side of ['l', 'r']) expect(early[bone('hand_' + side)][1]).toBeLessThan(0.67 * p.height)
  ticks(mind, 400)
  expect(Math.cos(mind.facing)).toBeLessThan(-0.98)
})

test('reading a gesture a second time without advancing its clock keeps a valid pose', async () => {
  const { shared } = from()
  await shared.bring('gesture')
  const one = move(rig, p, shared)
  one.command({ action: 'wave' })
  for (let i = 0; i < 85; i++) one.advance(1 / 60)
  const held = one.advance(0)
  expect(held.pose.rotations.flat().every(Number.isFinite)).toBe(true)
  expect(Number.isFinite(held.angles.r!.arm!.fist)).toBe(true)
})

test('a failed conversation download does not block a greeting and the next order retries', async () => {
  let attempts = 0
  const shared = curves(files, async n => {
    if (n === 'talk.json' && !attempts++) throw new Error('Offline')
    return JSON.parse(readFileSync(new URL('../../src/motion/real/data/' + n, import.meta.url), 'utf8'))
  })
  await shared.bring('walk')
  const a = move(rig, p, shared)
  await a.command({ action: 'wave' })
  expect(attempts).toBe(0)
  await expect(a.command({ action: 'talk' })).rejects.toThrow(/talk.json.*Offline/)
  await a.command({ action: 'talk' })
  expect(attempts).toBe(2)
  expect(a.gesturing).toBe(true)
})

test('a source with no licence, a wrong gesture or an incomplete row never reaches the player', async () => {
  const source = JSON.parse(readFileSync(new URL('../../src/motion/real/data/wave.json', import.meta.url), 'utf8'))
  for (const broken of [{ ...source, license: '' }, { ...source, source: '' }, { ...source, pieces: [] },
    { ...source, pieces: [{ ...source.pieces[0], kind: 'listen' }] },
    { ...source, pieces: [{ ...source.pieces[0], rows: [[0]] }] }]) {
    const shared = curves(files, async n => n === 'wave.json' ? broken :
      JSON.parse(readFileSync(new URL('../../src/motion/real/data/' + n, import.meta.url), 'utf8')))
    await shared.bring('walk')
    const a = move(rig, p, shared)
    await expect(a.command({ action: 'wave' })).rejects.toThrow(/wave.json/)
    expect(a.gesturing).toBe(false)
  }
})

test('a conversation source with only speaking takes leaves the listener at rest', async () => {
  const shared = curves(files, async n => {
    const file = JSON.parse(readFileSync(new URL('../../src/motion/real/data/' + n, import.meta.url), 'utf8'))
    if (n === 'talk.json') file.pieces = file.pieces.filter((t: { kind: string }) => t.kind === 'talk')
    return file
  })
  await shared.bring('walk')
  const listener = move(rig, p, shared), idle = move(rig, p, shared)
  await listener.command({ action: 'talk', turn: 1 })
  idle.command({ action: 'stop' })
  for (let i = 0; i < 100; i++) expect(listener.advance(1 / 60).pose).toEqual(idle.advance(1 / 60).pose)
})

test('a wave keeps the walk asked for even before its first step and while the source loads', async () => {
  for (const preload of ['wave', 'walk', undefined] as const) {
    const { shared } = from()
    if (preload) await shared.bring(preload)
    const one = move(rig, p, shared)
    await Promise.all([one.command({ action: 'walk', speed: 1.45 }), one.command({ action: 'wave' })])
    for (let i = 0; i < 225; i++) one.advance(1 / 60)
    expect.soft(one.current.com[2], String(preload)).toBeGreaterThan(3)
  }
})
