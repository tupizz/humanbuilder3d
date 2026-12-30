/** The steps that end a walk: as many as people take, and none that bends a knee further than theirs. */
import { describe, expect, test } from 'vitest'
import type { PersonPatch } from '../../person/person.ts'
import { known, legAngles } from '../analyse.ts'
import type { Command } from '../mover.ts'
import { FIVE } from '../scenarios.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import { body, FPS, RUNNERS } from './testing.ts'

describe('a stop', () => {
  // the first foot to land obeys: told as one lands, people put the next one down and the other beside it; told just before, they land, take one step and stand
  test.each(Object.entries(FIVE).flatMap(([name, patch]) => (['walk', 'up', 'down'] as const).map((after) => [name, after, patch] as const)))('%s, after %s: one step at most, and the foot that comes beside it', (_, after, patch) => {
    const { person, rig } = body(patch), before: [number, Command][] = [[0.3, { action: 'walk' }]]
    if (after !== 'walk') before.push([1.8, { action: 'stairs', direction: 'up', count: 4 }])
    if (after === 'down') before.push([7, { action: 'stairs', direction: 'down', count: 4 }])
    // ticks between a foot that lands and the order
    for (const late of [0, 8, 16, 24]) {
      const m = new People(rig, person, known, drawOf(1)), was = { l: true, r: true }
      let next = 0, flat = 0, tell = Infinity, told = 0, lands = 0, apart = 0, seen = after === 'walk'
      for (let i = 0; i < 20 * FPS && !(told && i > told + 4 * FPS); i++) {
        while (next < before.length && before[next][0] * FPS <= i) m.command(before[next++][1])
        if (i === tell) m.command({ action: 'stop' }), (told = i)
        const f = m.advance(1 / FPS), g = m.flights.at(-1)
        for (const side of ['l', 'r'] as const) {
          if (f.contact[side] && !was[side]) {
            if (told) lands++
            else if (next === before.length && i > (before.at(-1)![0] + (after === 'walk' ? 3 : 0)) * FPS && tell === Infinity) {
              const top = g ? m.ground(g.x + 30 * Math.sin(g.heading), g.z + 30 * Math.cos(g.heading)) : 0
              if (Math.abs(f.step[side].y - top) > 0.1) (seen = true), (flat = 0)
              // the second one on the level
              else if (seen && ++flat === 2) tell = i + 1 + late
            }
          }
          was[side] = f.contact[side]
        }
        const c = Math.cos(f.heading), s = Math.sin(f.heading)
        apart = Math.abs((f.step.l.x - f.step.r.x) * s + (f.step.l.z - f.step.r.z) * c)
      }
      expect(told).toBeGreaterThan(0)
      expect([late, lands]).toEqual([late, late < 16 ? 2 : expect.toBeOneOf([2, 3])])
      expect(apart).toBeLessThan(0.12)
    }
  })
})

// two of the five recorded stops are of somebody whose hips sway by 14 degrees: the hip of the leg in the air came 4 cm down, and its knee had to bend to 79
describe('the steps that end a walk', () => {
  /** the most a knee of the recordings bends in them, degrees: 66, 62, 65, 69 and 67 */
  const MOST = 69
  /** the most the knees bend, and the hips lean, from the order on */
  const ends = (patch: PersonPatch, seed: number, piece: number, slow?: number) => {
    const { person, rig } = body(patch, seed), m = new People(rig, person, known, drawOf(seed)), out = { knee: 0, list: 0 }
    m.only = { kind: 'stop', piece }
    m.command({ action: 'walk', ...(slow && { speed: slow }) })
    for (let i = 0; i < 6 * FPS; i++) {
      if (i === 3.5 * FPS) m.command({ action: 'stop' })
      const f = m.advance(1 / FPS)
      if (i > 3.5 * FPS + 6) out.knee = Math.max(out.knee, legAngles(f, 'l').knee, legAngles(f, 'r').knee), out.list = Math.max(out.list, Math.abs(f.angles.pelvis!.list! * 57.3))
    }
    return out
  }
  test.each(RUNNERS)('%s: no knee bends 7 degrees more than any recorded one, and the hips lean as in a walk', (_, patch, seed) => {
    for (const piece of [0, 1, 2, 3, 4]) for (const slow of [undefined, 0.85]) {
      const { knee, list } = ends(patch, seed, piece, slow)
      // 7 and not 6: at 75 people stop as soon as at 30, and one of them bends a knee to 75.7 in one of the five recordings
      expect.soft(knee, `recording ${piece} at ${slow ?? 'their own'} speed`).toBeLessThan(MOST + 7)
      expect.soft(list, `recording ${piece} at ${slow ?? 'their own'} speed`).toBeLessThan(9)
    }
  })
})
