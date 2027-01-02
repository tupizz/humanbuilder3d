/** The camera of the start page, through the lens of the studio, for everybody of the cast. */
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { CAST } from '../../site/home/cast.ts'
import { FRAME, portrait, sinking } from '../../site/home/portrait.ts'
import { forward, skin, skinMatrices } from '../../src/body/pose.ts'
import { learnedSkin, readSkin } from '../../src/body/skin.ts'
import { Mind } from '../../src/human/mind.ts'
import { changePerson, describe, personOf, weigh, weightLimits } from '../../src/index.ts'
import { curves, CURVE_FILES, type CurveFile } from '../../src/motion/moves.ts'
import { measure } from '../../src/person/measure.ts'
import { solve } from '../../src/person/solve.ts'
import { targets } from '../../src/person/targets.ts'
import { LENS } from '../../src/render/light.ts'
import { distanceTo, lensOf, standAt } from '../../src/render/viewpoint.ts'

const people = CAST.map(({ id, character }) => [id, personOf(character)] as const)
people.push(['the first of them pulled to 1.92 m', changePerson(people[0][1], { height: 1.92 })], ['the heaviest', changePerson(people[6][1], { weight: Math.floor(weightLimits(people[6][1])[1]) })])
/** Everybody as short and as heavy as the sliders go, and the one whose hand was once cut. */
const stout = CAST.map(({ id, character }): [string, ReturnType<typeof personOf>] => {
  const own = personOf(character), { female, male } = describe().person.find((f) => f.name === 'height')!, short = changePerson(own, { height: (own.sex < 0.5 ? female : male)![0] })
  return [`${id}, short and heavy`, changePerson(short, { weight: Math.floor(weightLimits(short)[1]) })]
})
stout.push(['clara at 1.45 m and 78 kg', changePerson(personOf(CAST.find(({ id }) => id === 'clara')!.character), { height: 1.45, weight: 78 })])
const figureOf = (person: (typeof people)[0][1]) => ({ height: person.height, girth: Math.sqrt(weigh(person) / person.height) })
/** What home.css gives the canvas and the panel in a window of this size. */
const place = (wide: number, high: number) => ({ wide, tall: Math.round(Math.min(high - Math.min(148, Math.max(88, high * 0.14)), 2 * wide)), covered: wide < 700 ? 232 : 116, gone: 0 })
/** The same with the page `down` pixels from its top, and how far from the first screen to the whole person that is. */
const scrolled = (wide: number, high: number, down: number) => {
  const room = { ...place(wide, high), gone: down }, way = Math.min(1, down / (room.covered + 0.2 * high))
  return { room, share: way * way * (3 - 2 * way) }
}
/** Pixels from the top of the page to where the button for walking comes into sight, measured on the built page. */
const pressed = (wide: number) => (wide < 700 ? 94 : 34)

function seen({ wide, tall }: ReturnType<typeof place>, { at: [x, y, z], shows, width = shows / 2 }: ReturnType<typeof portrait>, degrees = FRAME.side) {
  const camera = new PerspectiveCamera(LENS[lensOf(shows)], wide / tall, 0.05, 60), target = new Vector3(x, y, z)
  standAt(camera.position, target, degrees * Math.PI / 180, distanceTo(shows, width, camera))
  camera.lookAt(target)
  camera.updateMatrixWorld()
  return camera
}

test.each([[360, 640], [390, 664], [390, 844], [430, 932], [820, 1180], [1280, 800]])('a walk leaves every head where it stands at %i x %i, wherever it can begin', (wide, high) => {
  for (const [id, person] of [...people, ...stout]) {
    const figure = figureOf(person), limit = stout.some(([who]) => who === id) ? 2 : 1
    const top = (down: number, stride: number) => {
      const { room, share } = scrolled(wide, high, down)
      return (1 - new Vector3(0, person.height, 0).project(seen(room, portrait(room, figure, share, stride, stride))).y) / 2 * room.tall
    }
    for (let down = pressed(wide); down <= 500; down += 30) {
      const stands = top(down, 0)
      for (const stride of [0.5, 1]) expect(Math.abs(top(down, stride) - stands), `${id}, ${down} px down`).toBeLessThan(1.5)
    }
    // back at the top they go down with the page, and never so far that a portrait loses its face
    let last = top(0, 1) - top(0, 0)
    expect(last, id).toBeLessThan(0.11 * limit * place(wide, high).tall)
    for (let down = 5; down <= pressed(wide); down += 5) {
      const now = top(down, 1) - top(down, 0)
      expect(Math.abs(now - last), `${id}, ${down} px down`).toBeLessThan(5 * limit)
      last = now
    }
  }
})

const source = new URL('../../src/', import.meta.url), data = await readSkin(readFileSync(new URL('body/data/person-2.bin', source)))
const recordings = curves(Object.fromEntries(CURVE_FILES.map(n => [n, n])) as Record<CurveFile, string>, async n => JSON.parse(readFileSync(new URL('motion/real/data/' + n, source), 'utf8')))
await recordings.bring('walk')

/** Where the camera looks while somebody walks, in meters ahead of the middle of their body. */
const AIM = portrait(place(390, 844), { height: 1.7, girth: 6 }, 0, 1, 1).at[2]

interface Moment { /** milliseconds since they were asked to stop, 0 while they walk */ stopping: number; /** for every centimeter above the floor, how far the body goes from where the camera looks, in meters */ rows: number[] }
/** A walk, and its end from four places of a step: whoever is stopped with an arm behind swings it further. */
function swing(person: (typeof people)[0][1]): Moment[] {
  const asked = targets(person), shape = solve(person, asked), measures = measure(person, asked, shape), rest = [...measures.rest!]
  const { positions, skinIndex, skinWeight } = learnedSkin(data, shape), points = new Float32Array(positions.length), moments: Moment[] = []
  for (const stop of [300, 315, 330, 345]) {
    const mind = new Mind(person, measures, {}, recordings)
    for (let i = 0; i < 60; i++) mind.tick()
    mind.do('walk', { heading: 0 })
    for (let i = 0; i < stop + 180; i++) {
      if (i === stop) mind.do('stop', {})
      mind.tick()
      if (i % 4 || (i < stop && stop !== 300)) continue
      skin(positions, skinIndex, skinWeight, skinMatrices(rest, forward(rest, mind.pose(1).pose)), points)
      const { at: [x, y, z] } = mind.root, [cx, , cz] = mind.center, { rows } = (moments[i < stop ? 0 : 1 + Math.floor((i - stop) / 4)] ??= { stopping: i < stop ? 0 : Math.floor((i - stop) / 4) * 1000 / 15, rows: [] })
      for (let j = 0; j < points.length; j += 3) {
        const row = Math.max(0, Math.round((points[j + 1] + y) * 100)), far = Math.hypot(points[j] + x - cx, points[j + 2] + z - cz - AIM)
        if (!(far < rows[row])) rows[row] = far
      }
    }
  }
  return moments
}

test.each([...people, ...stout])('the picture of a walk and of its end cuts neither a hand nor a foot from any side, and stays a portrait: %s', { timeout: 120_000 }, (_, person) => {
  const figure = figureOf(person)
  let sink = 1, then = 0
  for (const { stopping, rows } of swing(person)) {
    for (; then < stopping; then += 1000 / 60) sink = sinking(sink, 1000 / 60, then)
    for (const [wide, high] of [[360, 640], [390, 664], [390, 844], [430, 932], [820, 1180]]) {
      for (let down = 0; down <= place(wide, high).covered + 0.2 * high; down += 20) {
        const { room, share } = scrolled(wide, high, down)
        const standing = portrait(room, figure, share, 0, 0), walking = portrait(room, figure, share, 1, sink), camera = seen(room, walking, 0)
        const edge = room.tall - Math.min(down, room.covered), where = `at ${wide} x ${high}, ${down} px down, ${stopping ? `${stopping.toFixed(0)} ms after the stop` : 'walking'}`
        let free = Infinity
        rows.forEach((far, row) => {
          // All sides at once: the widest picture of a circle around the aim is where the camera looks along its edge.
          const from = camera.position.z - AIM, x = far / Math.sqrt(1 - (far / from) ** 2)
          const spot = new Vector3(x, row / 100, AIM).project(camera)
          if ((1 - spot.y) / 2 * room.tall < edge) free = Math.min(free, (1 - spot.x) / 2 * wide)
        })
        expect(free, where).toBeGreaterThanOrEqual(3)
        expect(walking.size / standing.size, where).toBeGreaterThan(down < 140 ? 0.78 : 0.85)
      }
    }
  }
})

test.each([[390, 844], [430, 932]])('at the top of the page whoever stops comes up with their last steps at %i x %i, and never jumps', (wide, high) => {
  for (const [id, person] of people) {
    const room = place(wide, high), crown = (sink: number) => portrait(room, figureOf(person), 0, 1, sink).crown
    // asked to stop, to walk again in the middle of the way up, and to stop for good
    let sink = 1, stopping = 0, rise = 0, fall = 0, up = 0
    for (let i = 0; i < 360; i++) {
      stopping = i < 75 || i >= 105 ? stopping + 1000 / 60 : 0
      const next = sinking(sink, 1000 / 60, stopping)
      rise = Math.max(rise, crown(sink) - crown(next))
      fall = Math.max(fall, crown(next) - crown(sink))
      sink = next
      if (!up && i >= 105 && !sink) up = stopping
    }
    // in pixels, in a sixtieth of a second
    expect(rise, `${id} comes up`).toBeLessThan(1.5)
    expect(fall, `${id} goes down`).toBeLessThan(2.5)
    expect(up, `${id}, milliseconds until they are up`).toBeLessThan(2300)
  }
})
