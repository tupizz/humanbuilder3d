/** The camera of the start page, through the lens of the studio, for everybody of the cast. */
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { CAST } from '../../site/home/cast.ts'
import { FRAME, portrait } from '../../site/home/portrait.ts'
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { learnedSkin, readSkin } from '../../src/body/skin.ts'
import { Mind } from '../../src/human/mind.ts'
import { changePerson, personOf, weigh, weightLimits } from '../../src/index.ts'
import { curves, CURVE_FILES, type CurveFile } from '../../src/motion/moves.ts'
import { measure } from '../../src/person/measure.ts'
import { solve } from '../../src/person/solve.ts'
import { targets } from '../../src/person/targets.ts'
import { LENS } from '../../src/render/light.ts'

const people = CAST.map(({ id, character }) => [id, personOf(character)] as const)
people.push(['the first of them pulled to 1.92 m', changePerson(people[0][1], { height: 1.92 })], ['the heaviest', changePerson(people[6][1], { weight: Math.floor(weightLimits(people[6][1])[1]) })])
const figureOf = (person: (typeof people)[0][1]) => ({ height: person.height, girth: Math.sqrt(weigh(person) / person.height) })
/** What home.css gives the canvas and the panel in a window of this size. */
const place = (wide: number, high: number) => ({ wide, tall: Math.round(Math.min(high - Math.min(148, Math.max(88, high * 0.14)), 2 * wide)), covered: wide < 700 ? 232 : 116 })

function seen({ wide, tall }: ReturnType<typeof place>, { at: [x, y, z], shows, width = shows / 2 }: ReturnType<typeof portrait>, degrees = FRAME.side) {
  const camera = new PerspectiveCamera(shows < 2.7 ? LENS.person : LENS.group, wide / tall, 0.05, 60), side = degrees * Math.PI / 180
  const far = Math.max(shows, width / camera.aspect) / (2 * Math.tan(camera.fov * Math.PI / 360))
  camera.position.set(x + Math.sin(side) * far, y + 0.07 * far, z + Math.cos(side) * far)
  camera.lookAt(x, y, z)
  camera.updateMatrixWorld()
  return camera
}

test.each([[360, 640], [390, 664], [390, 844], [430, 932], [820, 1180], [1280, 800]])('a walk leaves every head where it stands at %i x %i, wherever the page is', (wide, high) => {
  const room = place(wide, high)
  for (const [id, person] of people) {
    const figure = figureOf(person)
    const top = (share: number, stride: number) => (1 - new Vector3(0, person.height, 0).project(seen(room, portrait(room, figure, share, stride))).y) / 2 * room.tall
    for (let share = 0; share <= 1; share += 0.1) {
      const stands = top(share, 0)
      for (const stride of [0.5, 1]) expect(Math.abs(top(share, stride) - stands), `${id}, ${share.toFixed(1)} of the way down`).toBeLessThan(1.5)
    }
  }
})

const source = new URL('../../src/', import.meta.url), data = await readSkin(readFileSync(new URL('body/data/person-2.bin', source)))
const recordings = curves(Object.fromEntries(CURVE_FILES.map(n => [n, n])) as Record<CurveFile, string>, async n => JSON.parse(readFileSync(new URL('motion/real/data/' + n, source), 'utf8')))
await recordings.bring('walk')

/** How far from where the camera looks a walk and its end take the body at each height: for every centimeter above the floor, meters. */
function swing(person: (typeof people)[0][1]): number[] {
  const asked = targets(person), shape = solve(person, asked), measures = measure(person, asked, shape), rest = [...measures.rest!]
  const { positions, skinIndex, skinWeight } = learnedSkin(data, shape), points = new Float32Array(positions.length), rows: number[] = []
  const mind = new Mind(person, measures, {}, recordings)
  for (let i = 0; i < 60; i++) mind.tick()
  mind.do('walk', { heading: 0 })
  for (let i = 0; i < 500; i++) {
    if (i === 300) mind.do('stop', {})
    mind.tick()
    if (i % 4) continue
    skin(positions, skinIndex, skinWeight, skinMatrices(rest, forward(rest, mind.pose(1).pose)), points)
    const { at: [x, y, z] } = mind.root, [cx, , cz] = mind.center
    for (let j = 0; j < points.length; j += 3) {
      const row = Math.max(0, Math.round((points[j + 1] + y) * 100)), far = Math.hypot(points[j] + x - cx, points[j + 2] + z - cz - FRAME.middle)
      if (!(far < rows[row])) rows[row] = far
    }
  }
  return rows
}

test('the picture of a walk has room for the arms from every side, and stays a portrait', { timeout: 120_000 }, () => {
  for (const [id, person] of people) {
    const rows = swing(person), figure = figureOf(person)
    for (const [wide, high] of [[360, 640], [390, 664], [390, 844], [430, 932], [820, 1180]]) {
      const room = place(wide, high)
      for (let down = 0; down <= room.covered + 0.2 * high; down += 20) {
        const way = down / (room.covered + 0.2 * high), share = way * way * (3 - 2 * way)
        const standing = portrait(room, figure, share, 0), walking = portrait(room, figure, share, 1), camera = seen(room, walking, 0)
        const edge = room.tall - Math.min(down, room.covered), where = `${id} at ${wide} x ${high}, ${down} px down`
        let free = Infinity
        rows.forEach((far, row) => {
          // All sides at once: the widest picture of a circle around the aim is where the camera looks along its edge.
          const from = camera.position.z - FRAME.middle, x = far / Math.sqrt(1 - (far / from) ** 2)
          const spot = new Vector3(x, row / 100, FRAME.middle).project(camera)
          // The feet count from where the button can be pressed: above it the page shows a portrait.
          if ((1 - spot.y) / 2 * room.tall < edge && (row / 100 > 0.3 * person.height || down >= (wide < 700 ? 140 : 84))) free = Math.min(free, (1 - spot.x) / 2 * wide)
        })
        expect(free, where).toBeGreaterThanOrEqual(8)
        expect(walking.size / standing.size, where).toBeGreaterThan(down < 140 ? 0.7 : 0.85)
      }
    }
  }
})
