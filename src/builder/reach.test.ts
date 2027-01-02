/** The camera of the builder against the skinned body: nothing may leave the picture from any side, in a move or between two. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { forward, skin, skinMatrices } from '../body/pose.ts'
import { learnedSkin, readSkin } from '../body/skin.ts'
import type { CharacterMove } from '../character/character.ts'
import { MOVES, type MoveName } from '../character/lists.ts'
import { createPerson, weightLimits, type PersonOptions } from '../human/fields.ts'
import { Mind } from '../human/mind.ts'
import { curves, CURVE_FILES, type CurveFile } from '../motion/moves.ts'
import { measure } from '../person/measure.ts'
import { solve } from '../person/solve.ts'
import { targets } from '../person/targets.ts'
import { LENS } from '../render/light.ts'
import { framing } from './framing.ts'

const data = await readSkin(readFileSync(new URL('../body/data/person-2.bin', import.meta.url)))
const recordings = curves(Object.fromEntries(CURVE_FILES.map(n => [n, n])) as Record<CurveFile, string>,
  async n => JSON.parse(readFileSync(new URL('../motion/real/data/' + n, import.meta.url), 'utf8')))
await Promise.all((['walk', 'wave', 'talk', 'crouch'] as const).map(name => recordings.bring(name)))
const tan = Math.tan(LENS.person * Math.PI / 360), cos = 1 / Math.hypot(1, 0.07), sin = cos * 0.07
const LONGEST = { arms: 2.5, hands: 2.5, shoulders: 1.5, legs: 2.5, feet: 2.5 }

/** `heavy` goes from the least to the most this person can weigh. */
function body(options: PersonOptions, heavy: number) {
  const [least, most] = weightLimits(createPerson(options)), person = createPerson({ ...options, weight: least + (most - least) * heavy })
  const asked = targets(person), shape = solve(person, asked), measures = measure(person, asked, shape), rest = [...measures.rest!]
  const { positions, skinIndex, skinWeight } = learnedSkin(data, shape), points = new Float32Array(positions.length)
  return {
    person,
    stands() {
      const mind = new Mind(person, measures, {}, recordings)
      for (let i = 0; i < 60; i++) mind.tick()
      return mind
    },
    /** The part of a picture of this frame that the body takes up from the side that needs the most, across and from top to bottom. */
    fills(mind: Mind, share: number, { x, y, z, wide, tall }: ReturnType<typeof framing>['frame'], aspect = wide / tall) {
      const shown = Math.max(tall, wide / aspect), side = tan * aspect, radius = Math.hypot(1, cos * side)
      const [cx, , cz] = mind.at, [ox, oy, oz] = mind.root.at
      let span = 0, above = 0, below = 0
      skin(positions, skinIndex, skinWeight, skinMatrices(rest, forward(rest, mind.pose(share).pose)), points)
      for (let j = 0; j < points.length; j += 3) {
        const dx = (points[j] + ox - cx) / person.height - x, dy = (points[j + 1] + oy) / person.height - y, dz = (points[j + 2] + oz - cz) / person.height - z
        // Maximize the dot product with each frustum plane over all yaw angles.
        const r = Math.sqrt(dx * dx + dz * dz)
        span = Math.max(span, r * radius + dy * sin * side)
        above = Math.max(above, dy * (cos + sin * tan) + r * Math.abs(cos * tan - sin))
        below = Math.max(below, -dy * (cos - sin * tan) + r * (cos * tan + sin))
      }
      return { across: 2 * span / (shown * aspect), down: 2 * Math.max(above, below) / shown }
    },
  }
}
const tell = (mind: Mind, move: CharacterMove | undefined) => {
  const { name, ...how } = move ?? { name: 'stop' as const }
  return mind.do(name, how)
}

const cases = (Object.keys(MOVES) as MoveName[]).flatMap((name): CharacterMove[] => [
  { name }, ...Object.entries(MOVES[name].options).flatMap(([key, { range: [min, max] }]) =>
    [min, (min + max) / 2, max].map(value => ({ name, [key]: value }))),
])
for (const height of [1.4, 2.08]) for (const heavy of [0, 1]) {
  const { person, stands, fills } = body({ seed: 7, sex: Number(height > 2), height, proportions: LONGEST }, heavy)
  test.each(cases)('fits ' + height + ' m ' + (heavy ? 'heavy' : 'light') + ' from every side during %j', { timeout: 120_000 }, move => {
    const mind = stands(), { frame } = framing(move, person), { name } = move
    let across = 0, down = 0
    expect(tell(mind, move).status).toBe('running')
    // Both waves and a whole bag of speaking turns, including the gaps.
    const seconds = name === 'talk' ? 40 : name === 'run' ? 10 : name === 'wave' ? 9 : 5
    for (let i = 0; i < seconds * 60; i++) {
      mind.tick()
      // The pose drawn by People can be a tick behind the center used by the preview. Check both ends of that interval.
      // At the aspect of the frame both axes just fit. Wider or taller windows can only add room.
      for (const share of [0, 1]) {
        const now = fills(mind, share, frame)
        across = Math.max(across, now.across)
        down = Math.max(down, now.down)
      }
    }
    expect(across).toBeLessThanOrEqual(1)
    expect(down).toBeLessThanOrEqual(1)
    expect(frame.tall * height).toBeLessThan(2.7)
  })
}

/** The drawing area beside the controls of a 760 x 900 window, where the width decides. */
const WIDE = 382, TALL = 787
const passes: { from: CharacterMove; to?: CharacterMove }[] = [
  { from: { name: 'run', speed: 7 }, to: { name: 'run', speed: 0.2 } },
  { from: { name: 'walk', speed: 2.5 } },
]
for (const [who, { person, stands, fills }] of [
  ['anybody', body({ seed: 7 }, 0.5)],
  ['somebody short and heavy', body({ seed: 7, sex: 0, height: 1.4 }, 0.8)],
] as const) test.each(passes)('keeps ' + who + ' whole from $from to $to, and comes back', ({ from, to }) => {
  // The foot on which a move ends decides how far the arms go for balance.
  for (const ticks of [300, 317]) {
    const mind = stands(), camera = framing(from, person)
    tell(mind, from)
    for (let i = 0; i < ticks; i++) mind.tick()
    camera.change(from, to, person)
    tell(mind, to)
    let across = 0
    for (let i = 0; i < 6 * 60; i++) {
      mind.tick()
      camera.step(1 / 60, mind.speed, WIDE, TALL, false)
      if (i % 4 === 0) across = Math.max(across, fills(mind, 1, camera.frame, WIDE / TALL).across)
    }
    expect(across).toBeLessThanOrEqual(1)
    expect(camera.frame).toEqual(framing(to, person).frame)
  }
})
