import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { exposure } from '../../tools/clothes/exposure.ts'
import { inspectLegs } from '../../tools/clothes/socks.ts'
import { base, cut, data, mark, plan } from '../../tools/levels/people.ts'
import { MARK } from '../body/skin.ts'
import { readLevels } from '../levels/file.ts'
import { thinned } from '../levels/thin.ts'
import { createPerson } from '../person/person.ts'
import { shapeWhole } from '../person/whole.ts'
import { rings } from './cut.ts'
import { patterns } from './middle.ts'
import { outfit } from './outfit.ts'

test('a visible triangle, the same one behind fabric and one hidden by another leg', () => {
  // 20 x 10 mm right triangle. None of the corners of the larger triangle
  // project onto the patch of skin being measured.
  const patch = (z: number, margin = 0) => {
    const positions = Float32Array.of(0.1 - margin, -margin, z, 0.12 + 3 * margin, -margin, z, 0.1 - margin, 0.01 + 3 * margin, z)
    return { positions, rest: positions, indices: Uint32Array.of(0, 1, 2) }
  }
  const leg = patch(0.002), outer = patch(0, 0.01)
  const seen = exposure(leg, outer, [])
  expect(seen.area[0]).toBeCloseTo(100)
  expect(seen.area[4]).toBe(0)
  expect(seen.mm).toBeCloseTo(2)
  // A sloping panel z = (x - 0.1) / 2. The furthest point is 30 mm
  // along the skin normal but only 30 / sqrt(1.25) from the cloth.
  const slope = patch(0, 0.04)
  for (let i = 0; i < 9; i += 3) slope.positions[i + 2] = (slope.positions[i] - 0.1) / 2
  const tilted = exposure(patch(0.03), slope, [])
  expect(tilted.area[0]).toBeCloseTo(100)
  expect(tilted.mm).toBeCloseTo(30 / Math.sqrt(1.25), 0)
  // Looking into an opening, the ankle can be in front of the other
  // side of the shoe while still inside the nearest wall.
  const walls = Float32Array.of(...outer.positions, ...patch(0.001, 0.01).positions)
  const opening = { positions: walls, rest: walls, indices: Uint32Array.of(0, 1, 2, 3, 5, 4) }
  expect(exposure(leg, opening, []).area[0]).toBe(0)
  expect(exposure(leg, patch(0.004, 0.01), []).mm).toBe(0)
  expect(exposure(leg, outer, [patch(0.004, 0.02)]).area[0]).toBe(0)
})

test('skin stays inside the lower layers during a stride and a deep bend', () => {
  for (const id of [0, 1, 9]) {
    const frames = inspectLegs(id, true)
    expect(new Set(frames.map(f => f.name))).toEqual(new Set(['walk', 'full']))
    expect(new Set(frames.map(f => f.level))).toEqual(new Set([0, 1, 2]))
    expect(new Set(frames.flatMap(f => Object.keys(f.pieces)))).toEqual(new Set(['shorts', 'low', 'high', 'boot', 'trainer', 'plain']))
    for (const frame of frames) {
      for (const result of Object.values(frame.pieces)) {
        expect(Math.max(...result.area), JSON.stringify(frame)).toBe(0)
        expect(result.mm).toBe(0)
      }
    }
    // Less than a pixel where the normal mesh replaces the close one.
    for (const frame of frames) expect(frame.indent, JSON.stringify(frame)).toBeLessThan(3)
  }
}, 40_000)

test('the cut end of the shin stays inside a short sock even from far away', async () => {
  const { levels } = await readLevels(readFileSync(new URL('../levels/data/levels-1.bin', import.meta.url)))
  const { body, measures } = shapeWhole(data, base, plan, createPerson(3))
  const cutout = patterns(data, cut)({ short: true, long: false, sock: 'low', shoe: 'plain' })
  const worn = outfit(cutout, body, measures)
  const top = Math.max(...worn.layers[0].positions.filter((_, i) => i % 3 === 1))
  const drawn = body.indices.filter((v, i) => v < data.count && !worn.hidden[Math.floor(i / 3)] && mark[Math.floor(i / 3)] !== MARK.hidden)
  for (const list of [drawn, ...levels.map(level => thinned(drawn, level.body))]) {
    const edge = rings(list).flat().map(v => body.positions[3 * v + 1]).filter(y => y < top + 0.1)
    expect(edge.length).toBeGreaterThan(0)
    expect(Math.max(...edge)).toBeLessThan(top)
  }
})
