/** The pose drawn by People can be a tick behind the center used by the preview. Check both ends of that interval. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { forward, skin, skinMatrices } from '../body/pose.ts'
import { learnedSkin, readSkin } from '../body/skin.ts'
import type { CharacterMove } from '../character/character.ts'
import { MOVES, type MoveName } from '../character/lists.ts'
import { createPerson, weightLimits } from '../human/fields.ts'
import { Mind } from '../human/mind.ts'
import { curves, CURVE_FILES, type CurveFile } from '../motion/moves.ts'
import { measure } from '../person/measure.ts'
import { solve } from '../person/solve.ts'
import { targets } from '../person/targets.ts'
import { LENS } from '../render/light.ts'

const data = await readSkin(readFileSync(new URL('../body/data/person-2.bin', import.meta.url)))
const from = curves(Object.fromEntries(CURVE_FILES.map(n => [n, n])) as Record<CurveFile, string>,
  async n => JSON.parse(readFileSync(new URL('../motion/real/data/' + n, import.meta.url), 'utf8')))
await Promise.all((['walk', 'wave', 'talk', 'crouch'] as const).map(name => from.bring(name)))
const cases = (Object.keys(MOVES) as MoveName[]).flatMap((name): CharacterMove[] => [
  { name }, ...Object.entries(MOVES[name].options).flatMap(([key, { range: [min, max] }]) =>
    [min, (min + max) / 2, max].map(value => ({ name, [key]: value }))),
])
const tan = Math.tan(LENS.person * Math.PI / 360), cos = 1 / Math.hypot(1, 0.07), sin = cos * 0.07

for (const height of [1.4, 2.08]) for (const heavy of [false, true]) {
  const options = { seed: 7, sex: Number(height > 2), height, proportions: { arms: 2.5, hands: 2.5, shoulders: 1.5, legs: 2.5, feet: 2.5 } }
  const person = createPerson({ ...options, weight: weightLimits(createPerson(options))[Number(heavy)] })
  const asked = targets(person), shape = solve(person, asked), measures = measure(person, asked, shape), rest = [...measures.rest!]
  const { positions, skinIndex, skinWeight } = learnedSkin(data, shape), points = new Float32Array(positions.length)
  test.each(cases)('fits ' + height + ' m ' + (heavy ? 'heavy' : 'light') + ' from every side during %j', { timeout: 120_000 }, move => {
    const { name, ...how } = move, mind = new Mind(person, measures, {}, from)
    const { x, y, z, wide, tall } = MOVES[name].reach(move, person)
    // At this aspect both axes just fit. Wider or taller windows can only add room.
    const side = tan * wide / tall, radius = Math.hypot(1, cos * side)
    let span = 0, above = 0, below = 0
    for (let i = 0; i < 60; i++) mind.tick()
    expect(mind.do(name, how).status).toBe('running')
    // Both waves and a whole bag of speaking turns, including the gaps.
    const seconds = name === 'talk' ? 40 : name === 'run' ? 10 : name === 'wave' ? 9 : 5
    for (let i = 0; i < seconds * 60; i++) {
      mind.tick()
      const [cx, , cz] = mind.at, [ox, oy, oz] = mind.root.at
      for (const share of [0, 1]) {
        skin(positions, skinIndex, skinWeight, skinMatrices(rest, forward(rest, mind.pose(share).pose)), points)
        for (let j = 0; j < points.length; j += 3) {
          const dx = (points[j] + ox - cx) / height - x, dy = (points[j + 1] + oy) / height - y, dz = (points[j + 2] + oz - cz) / height - z
          // Maximize the dot product with each frustum plane over all yaw angles.
          const r = Math.sqrt(dx * dx + dz * dz)
          span = Math.max(span, r * radius + dy * sin * side)
          above = Math.max(above, dy * (cos + sin * tan) + r * Math.abs(cos * tan - sin))
          below = Math.max(below, -dy * (cos - sin * tan) + r * (cos * tan + sin))
        }
      }
    }
    expect(2 * span).toBeLessThanOrEqual(wide)
    expect(2 * Math.max(above, below)).toBeLessThanOrEqual(tall)
    expect(tall * height).toBeLessThan(2.7)
  })
}
