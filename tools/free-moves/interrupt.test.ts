import { move } from '../../src/motion/moves.ts'
import { test, expect } from 'vitest'
import { Mind } from '../../src/human/mind.ts'
import { here } from '../../src/motion/analyse.ts'
import { createRig } from '../../src/motion/solver.ts'
import { gesture } from '../../src/motion/real/gesture.ts'
import { bone } from '../../src/body/skeleton.ts'
import { forward } from '../../src/body/pose.ts'
import { createPerson } from '../../src/person/person.ts'
import { measure } from '../../src/person/measure.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { box } from './transitions.ts'

const p = createPerson(3), m = measure(p), rig = createRig(m)
function tick(mind: Mind, n: number) {
  for (let i = 0; i < n; i++) mind.tick()
  return forward(rig.rest, mind.pose(1).pose).position[bone('hand_r')][1]
}

test.each(['take', 'crouch'] as const)('a wave cancels a pending %s while braking', action => {
  const mind = new Mind(p, m, {}, here)
  mind.do('walk', { speed: 1.35 })
  tick(mind, 105)
  const pending = action === 'take' ? mind.do(action, { thing: box }) : mind.do(action, {})
  tick(mind, 10)
  const wave = mind.do('wave', {})
  tick(mind, 380)
  expect(pending.status).toBe('interrupted')
  expect(wave.status).toBe('running')
  expect(mind.has).toBeUndefined()
  expect(mind.doing).toBe('stand')
}, 30000)

test.each([0, 115])('a wave at tick %i inherits a destination and continues after arrival', at => {
  const mind = new Mind(p, m, {}, here)
  const walk = mind.do('walk', { to: [0, 0, 4] })
  tick(mind, at)
  const wave = mind.do('wave', {})
  let onWay = 0, after = 0
  for (let i = 0; i < 720; i++) {
    if (i === 65) mind.do('wave', { width: 0.85 })
    const y = tick(mind, 1)
    if (mind.speed > 0.5) onWay = Math.max(onWay, y)
    if (i > 400 && mind.speed < 0.05) after = Math.max(after, y)
  }
  expect(walk.status).toBe('interrupted')
  expect(wave.status).toBe('interrupted')
  expect(Math.abs(mind.at[2] - 4)).toBeLessThan(0.4)
  expect(Math.min(after, onWay)).toBeGreaterThan(0.8 * p.height)
}, 30000)

test.each(['walk', 'point'] as const)('a single bad moving coordinate cannot poison %s or gaze', action => {
  const mind = new Mind(p, m, {}, here), at: Vec3 = [-1, 1.4, 4]
  mind.do(action, { to: { at } })
  tick(mind, 105)
  at[0] = NaN
  mind.tick()
  if (action === 'point') expect.soft(mind.pointing).toEqual([-1, 1.4, 4])
  at[0] = -1.2
  tick(mind, 330)
  if (action === 'point') expect(mind.pointing).toEqual(at)
  else expect(Math.abs(mind.at[2] - 4)).toBeLessThan(0.4)
  expect(mind.pose(1).pose.rotations.flat().every(Number.isFinite)).toBe(true)
})

test.each(['point', 'wave', 'walking wave'] as const)('updating %s every frame keeps the reach alive', what => {
  const mind = new Mind(p, m, {}, here)
  for (let i = 0; i < 105; i++) {
    if (what === 'point') mind.do('point', { to: [-1, 1.4 + i / 1000, 3] })
    else mind.do('wave', { width: 0.7 + i / 500, speed: what === 'wave' ? undefined : 1.3 })
    mind.tick()
  }
  expect(tick(mind, 0)).toBeGreaterThan(0.7 * p.height)
  const stop = mind.do('stop', {})
  tick(mind, 240)
  expect(stop.status).toBe('done')
}, 30000)

test('solo speakers have independent timing and pairs share a clock', () => {
  const rest = move(rig, p, here)
  const frame = () => {
    const people = here.known!.gestures.talk!
    const playback = (seed: number, turn?: number) => gesture(rig, seed, people.pieces, { action: 'talk', turn })
    return [playback(3), playback(7), playback(3, 0), playback(7, 0)]
  }
  const players = frame(), breaks = players.map(() => -1)
  for (let i = 0; i < 280; i++) {
    rest.advance(1 / 60)
    players.forEach((player, j) => {
      player.advance(rest.current, 1 / 60)
      if (!player.take && breaks[j] === -1) breaks[j] = i
    })
  }
  expect(breaks[2]).toBe(breaks[3])
  expect(breaks[0]).not.toBe(breaks[1])
})

test('a dropped frame from a moving destination keeps the last good place for that tick', () => {
  const mind = new Mind(p, m, {}, here), target = { at: [0, 1.4, 4] as Vec3 }
  mind.do('walk', { to: target })
  tick(mind, 90)
  target.at = undefined as unknown as Vec3
  expect(() => mind.tick()).not.toThrow()
  target.at = [0, 1.4, 4]
  tick(mind, 330)
  expect(Math.abs(mind.at[2] - 4)).toBeLessThan(0.4)
})

test('an interrupted point never reads a target after giving it up', () => {
  const one = move(rig, p, here)
  let gone = false
  one.command({ action: 'point', to: () => {
    if (gone) throw new Error('target already gone')
    return [-1, 1.4, 2]
  } })
  for (let i = 0; i < 110; i++) one.advance(1 / 60)
  gone = true
  one.command({ action: 'stop' })
  expect(() => one.advance(1 / 60)).not.toThrow()
})

test('an order cancelled before its first tick leaves no gesture to lower', () => {
  const one = move(rig, p, here)
  one.command({ action: 'wave' })
  one.command({ action: 'stop' })
  expect(one.gesturing).toBe(false)
})

test('a new destination cancels an existing wave', () => {
  const mind = new Mind(p, m, {}, here)
  mind.do('wave', {})
  tick(mind, 75)
  mind.do('walk', { to: [0, 0, 6] })
  let top = 0
  for (let i = 0; i < 360; i++) {
    const y = tick(mind, 1)
    if (i > 75) top = Math.max(top, y)
  }
  expect(top).toBeLessThan(0.72 * p.height)
})

test.each([false, true])('cancelling before the arm lifts never raises it on the way out, walking=%s', walking => {
  const mind = new Mind(p, m, {}, here)
  if (walking) {
    mind.do('walk', { speed: 1.3 })
    tick(mind, 110)
  }
  mind.do('wave', {})
  tick(mind, 1)
  const stopped = mind.do('stop', {})
  let top = 0
  for (let i = 0; i < 90; i++) {
    top = Math.max(top, tick(mind, 1))
    if (i === 2 && !walking) expect(stopped.status).toBe('done')
  }
  expect(top).toBeLessThan(p.height * 0.62)
})

test('stopping at the next wave keeps the walking shoulder clearance through braking', () => {
  const one = move(rig, p, here), request = { action: 'wave', speed: 1.3 } as const
  const player = gesture(rig, p.seed, here.known!.gestures.wave!.pieces, request)
  one.command(request)
  let gap = false
  for (let i = 0; i < 500; i++) {
    const frame = one.advance(1 / 60)
    player.advance(frame, 1 / 60)
    if (!player.take) gap = true
    else if (gap) {
      one.command({ action: 'stop' })
      expect(one.gesturing).toBe(true)
      return
    }
  }
  throw Error('No second wave')
})
