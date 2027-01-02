/** The camera of the builder against the skinned body: nothing may leave the picture from any side, in a move or between two. */
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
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
import { RISE } from '../render/viewpoint.ts'
import { framing } from './framing.ts'

const data = await readSkin(readFileSync(new URL('../body/data/person-2.bin', import.meta.url)))
const recordings = curves(Object.fromEntries(CURVE_FILES.map(n => [n, n])) as Record<CurveFile, string>,
  async n => JSON.parse(readFileSync(new URL('../motion/real/data/' + n, import.meta.url), 'utf8')))
await Promise.all((['walk', 'wave', 'talk', 'crouch'] as const).map(name => recordings.bring(name)))
const tan = Math.tan(LENS.person * Math.PI / 360), cos = 1 / Math.hypot(1, RISE), sin = cos * RISE
const LONGEST = { arms: 2.5, hands: 2.5, shoulders: 1.5, legs: 2.5, feet: 2.5 }, USUAL = { arms: 0, hands: 0, shoulders: 0, legs: 0, feet: 0 }
const SHORTEST = { arms: -2.5, hands: -2.5, shoulders: -1.5, legs: -2.5, feet: -2.5 }

/** `heavy` goes from the least to the most this person can weigh. Left out, the options say what they weigh. */
function body(options: PersonOptions, heavy?: number) {
  const [least, most] = weightLimits(createPerson(options)), person = createPerson(heavy === undefined ? options : { ...options, weight: least + (most - least) * heavy })
  const asked = targets(person), shape = solve(person, asked), measures = measure(person, asked, shape), rest = [...measures.rest!]
  const { positions, skinIndex, skinWeight } = learnedSkin(data, shape), points = new Float32Array(positions.length)
  return {
    person,
    stands() {
      const mind = new Mind(person, measures, {}, recordings)
      for (let i = 0; i < 60; i++) mind.tick()
      return mind
    },
    /** The part of a picture that the body, as it is now, takes up from the side that needs the most, across and from top to bottom. */
    fills(mind: Mind) {
      skin(positions, skinIndex, skinWeight, skinMatrices(rest, forward(rest, mind.pose(1).pose)), points)
      const [cx, , cz] = mind.center, [ox, oy, oz] = mind.root.at
      return ({ x, y, z, wide, tall }: ReturnType<typeof framing>['frame'], aspect = wide / tall) => {
        const shown = Math.max(tall, wide / aspect), side = tan * aspect, radius = Math.hypot(1, cos * side)
        let span = 0, above = 0, below = 0
        for (let j = 0; j < points.length; j += 3) {
          const dx = (points[j] + ox - cx) / person.height - x, dy = (points[j + 1] + oy) / person.height - y, dz = (points[j + 2] + oz - cz) / person.height - z
          // Maximize the dot product with each frustum plane over all yaw angles.
          const r = Math.sqrt(dx * dx + dz * dz)
          span = Math.max(span, r * radius + dy * sin * side)
          above = Math.max(above, dy * (cos + sin * tan) + r * Math.abs(cos * tan - sin))
          below = Math.max(below, -dy * (cos - sin * tan) + r * (cos * tan + sin))
        }
        return { across: 2 * span / (shown * aspect), down: 2 * Math.max(above, below) / shown }
      }
    },
  }
}
const tell = (mind: Mind, move: CharacterMove | undefined) => {
  const { name, ...how } = move ?? { name: 'stop' as const }
  return mind.do(name, how)
}

const anybody = body({ seed: 7, sex: 1, height: 1.75, proportions: USUAL }, 0.5)
const [long, ...others] = [[2.08, 0], [2.08, 1], [1.4, 0], [1.4, 1]].map(([height, heavy]) => body({ seed: 7, sex: Number(height > 2), height, proportions: LONGEST }, heavy))
const everybody = [anybody, long, ...others, body({ seed: 7, sex: 0, height: 1.65, proportions: SHORTEST }, 0.5)]
/** Seconds until everything has been seen: the tallest are at full speed after eight, and talking has a whole bag of turns with gaps. */
const LASTS: Record<MoveName, number> = { walk: 5, run: 12, wave: 9, talk: 40, crouch: 5 }
describe.each(Object.keys(MOVES) as MoveName[])('the room for %s', (name) => {
  const moves: CharacterMove[] = [{ name }, ...Object.entries(MOVES[name].options).flatMap(([key, { range: [min, max] }]) =>
    // Every run up to 2.5 m/s has the same picture.
    [min, (min + max) / 2, max, ...(name === 'run' ? [2.5] : [])].map(value => ({ name, [key]: value })))]
  let most = 0
  // one at a time: all of them together took two thirds of the two minutes on GitHub
  for (const { person, stands, fills } of everybody) {
    const who = `${person.height} m, ${Math.round(100 * person.fat)} % fat, legs ${person.proportions.legs}`
    test('is enough for ' + who + ', and little more', { timeout: 120_000 }, () => {
      const widest = new Map<number, number>()
      for (const move of moves) {
        const mind = stands(), { frame } = framing(move, person), at = `${who}, ${JSON.stringify(move)}`
        let across = 0, down = 0
        expect(tell(mind, move).status).toBe('running')
        for (let i = 0; i < LASTS[name] * 60; i++) {
          mind.tick()
          // Whoever comes near an edge is looked at in every tick.
          if (i % 4 && Math.max(across, down) < 0.95) continue
          // At the aspect of the frame both axes just fit. Wider or taller windows can only add room.
          const now = fills(mind)(frame)
          across = Math.max(across, now.across)
          down = Math.max(down, now.down)
        }
        expect(across, at).toBeLessThanOrEqual(1)
        expect(down, at).toBeLessThanOrEqual(1)
        expect(frame.tall * person.height).toBeLessThan(2.7)
        widest.set(frame.wide, Math.max(widest.get(frame.wide) ?? 0, across))
      }
      // Where the width decides, a picture much wider than anything done in it makes the person tiny.
      for (const [wide, across] of widest) {
        expect(across, `${who}, ${wide} wide`).toBeGreaterThan(0.7)
        most = Math.max(most, across)
      }
    })
  }
  test('is filled by whoever needs the most', () => expect(most).toBeGreaterThan(0.85))
})

/** The drawing area beside the controls of a 760 x 900 window, where the width decides, and a wide one, where the height does. */
const WINDOWS = [[382, 787], [1400, 1000]] as const
const SPRINT = { name: 'run', speed: 7 } as const, BRISK = { name: 'walk', speed: 2.5 } as const
const passes: [from: CharacterMove | undefined, to: CharacterMove | undefined][] = [
  [SPRINT, undefined], [BRISK, undefined], [{ name: 'wave' }, undefined], [SPRINT, { name: 'walk' }], [SPRINT, { name: 'run', speed: 0.2 }],
  [undefined, { name: 'wave' }], [{ name: 'crouch' }, { name: 'wave', width: 0 }],
]
for (const [who, { person, stands, fills }, changes] of [
  ['anybody', anybody, passes],
  ['somebody short and heavy', body({ seed: 7, sex: 0, height: 1.4 }, 0.8), passes],
  ['somebody tall with long limbs', long, passes],
  // who runs faster than 3 m/s when nobody says how fast, as after undoing a sprint
  ['somebody tall and strong', body({ seed: 7, sex: 1, age: 25, height: 2, muscle: 24, fat: 0.1 }), [[SPRINT, { name: 'run' }]] as typeof passes],
] as const) test.each(changes)('keeps ' + who + ' whole from %j to %j, and comes to rest', (from, to) => {
  // A sprint takes ten seconds or more to reach its speed, and more than six to slow down to a jog.
  const sprint = from === SPRINT
  // The foot on which a move ends decides how far the arms go for balance.
  for (const ticks of sprint ? [720, 737] : [300, 317]) {
    const mind = stands(), pictures = WINDOWS.map(([width, height]) => ({ width, height, camera: framing(from, person), across: 0, down: 0 }))
    if (from) tell(mind, from)
    for (let i = 0; i < ticks; i++) mind.tick()
    for (const { camera } of pictures) camera.change(from, to, person)
    // the builder lets everybody stand before they wave
    if (to?.name === 'wave') tell(mind, undefined)
    tell(mind, to)
    for (let i = 0; i < (sprint ? 9 : 6) * 60; i++) {
      mind.tick()
      for (const { camera, width, height } of pictures) camera.step(1 / 60, mind.speed, width, height, false)
      if (i % 4 && !pictures.some(({ across, down }) => Math.max(across, down) > 0.93)) continue
      const fill = fills(mind)
      for (const picture of pictures) {
        const { across, down } = fill(picture.camera.frame, picture.width / picture.height)
        picture.across = Math.max(picture.across, across)
        picture.down = Math.max(picture.down, down)
      }
    }
    for (const { camera, width, height, across, down } of pictures) {
      const at = `${width} x ${height}`
      expect(across, at).toBeLessThanOrEqual(1)
      expect(down, at).toBeLessThanOrEqual(1)
      expect(camera.frame, at).toEqual(framing(to, person).frame)
    }
  }
})
