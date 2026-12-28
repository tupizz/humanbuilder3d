/** The legs, the rhythm and the body's rise and fall, against what was measured on people (docs/SOURCES.md). */
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { measure } from '../person/measure.ts'
import { createPerson, type PersonPatch } from '../person/person.ts'
import { against, record, stride, type Moment } from './analyse.ts'
import { runCycle, stairCycle, walkCycle, type Cycle } from './curves.ts'
import type { Command } from './mover.ts'
import { createRig } from './solver.ts'
import { RUNNING, WALKING_BANDS } from './studies.ts'

const of = (patch: PersonPatch) => {
  const person = createPerson(1, patch)
  return { person, rig: createRig(measure(person)) }
}
const ADULTS = [['man', of({ sex: 1, age: 30, fat: 0.2 })], ['woman', of({ sex: 0, age: 30, fat: 0.29 })]] as const

const go = (who: ReturnType<typeof of>, command: Command, seconds: number) => record(who.rig, who.person, [{ at: 0.2, command }], seconds)

/**
 * The band of the angles of the leg: the mean and the spread of the people the page learned from, read as our own legs are. Few of them keep
 * inside the published one: 36 % of 61 people at 0.88 m/s, 30 % of 131 at 1.26, 9 % of 45 at 1.58, and none of the 4 and 5 who ran at 2.5 and 3.5.
 * With so few runners that band is wide. Walk: Van Criekinge et al. and Lencioni et al.; run: Carnegie Mellon University; tools/base-movimento/bands.py.
 * The old engine was built on the published bands and is still held to them, and so are stairs: the 22 recorded people had treads of 41 to 44 cm, ours are 29 to 34.
 */
const recorded = (kind: 'walk' | 'run', speed: number): Cycle =>
  process.env.MOVES === 'engine' ? (kind === 'walk' ? walkCycle : runCycle)(speed) : JSON.parse(readFileSync(new URL(`../../tools/base-movimento/data/band-${kind}.json`, import.meta.url), 'utf8')).bands[speed]

/** The hip, knee and ankle keep within two standard deviations of the measured mean for 90 % of the cycle. */
function inBand(moments: Moment[], cycle: Cycle) {
  const share = against(stride(moments), cycle)
  for (const joint of ['thigh', 'knee', 'ankle'] as const) expect.soft(share[joint].inside, joint).toBeGreaterThanOrEqual(0.9)
}

/** Highest less lowest the centre of mass goes over the last whole stride. */
function travel(moments: Moment[]) {
  const last = moments.slice(-Math.round(stride(moments).seconds * 60))
  const heights = last.map((m) => m.frame.com[1])
  return Math.max(...heights) - Math.min(...heights)
}

describe.each(ADULTS)('%s', (_, who) => {
  describe.each([0.88, 1.26, 1.58])('walking at %s m/s', (speed) => {
    const moments = go(who, { action: 'walk', speed }, 6)
    const band = WALKING_BANDS.reduce((a, b) => (Math.abs(b.speed[0] - speed) < Math.abs(a.speed[0] - speed) ? b : a))
    test('joints', () => inBand(moments, recorded('walk', speed)))
    test('step length and rhythm for this height', () => {
      const length = speed * stride(moments).seconds
      expect(length / who.person.height).toBeGreaterThan(band.strideOverHeight[0] - 2 * band.strideOverHeight[1])
      expect(length / who.person.height).toBeLessThan(band.strideOverHeight[0] + 2 * band.strideOverHeight[1])
    })
    test('rise and fall of the centre of mass', () => {
      expect(Math.abs(travel(moments) - band.comRise[0])).toBeLessThan(2 * band.comRise[1])
    })
  })

  describe.each(['2.5', '3.5'] as const)('running at %s m/s', (speed) => {
    const moments = go(who, { action: 'run', speed: Number(speed) }, 8)
    const data = RUNNING[speed]
    test('joints', () => inBand(moments, recorded('run', Number(speed))))
    test('rhythm', () => {
      expect(Math.abs(stride(moments).seconds - data.period[0])).toBeLessThan(2 * data.period[1])
    })
    test('rise and fall of the centre of mass', () => {
      expect(Math.abs(travel(moments) - data.travel[0])).toBeLessThan(2 * data.travel[1])
    })
    test('there is a flight', () => {
      expect(moments.slice(-120).some((m) => !m.frame.contact.l && !m.frame.contact.r)).toBe(true)
    })
  })

  describe.each(['up', 'down'] as const)('stairs %s', (direction) => {
    test.each([0.146, 0.17])('joints with a riser of %s m', (riser) => {
      const moments = go(who, { action: 'stairs', direction, riser, count: 8 }, 9)
      const on = moments.filter((m) => m.frame.step.l.kind === direction && m.frame.step.r.kind === direction)
      inBand(Object.assign(on, { mover: moments.mover }), stairCycle(direction, riser))
    })
  })
})

test('shorter legs take quicker steps and longer ones longer steps', () => {
  const short = stride(go(of({ sex: 0, age: 30, height: 1.5 }), { action: 'walk', speed: 1.2 }, 6))
  const tall = stride(go(of({ sex: 0, age: 30, height: 1.85 }), { action: 'walk', speed: 1.2 }, 6))
  expect(tall.seconds).toBeGreaterThan(short.seconds)
})

/** Metres and seconds of a stride, over whole ones from landing to landing of the left foot: the speed of one instant goes up and down within a stride. */
function strides(moments: Moment[]) {
  const lands = moments.flatMap((m, i) => (i > 180 && m.frame.contact.l && !moments[i - 1].frame.contact.l ? [i] : [])), [a, b] = [lands[0], lands.at(-1)!], n = lands.length - 1
  return { length: (moments[b].frame.com[2] - moments[a].frame.com[2]) / n, seconds: (b - a) / 60 / n }
}

test('an old person takes shorter, slower steps than a young one of the same build', () => {
  const at = (age: number) => strides(go(of({ sex: 1, age, height: 1.72, fat: 0.24 }), { action: 'walk' }, 8))
  const young = at(30), old = at(78)
  expect(old.length / old.seconds).toBeLessThan(young.length / young.seconds)
  expect(old.length).toBeLessThan(young.length)
})
