import { expect, test } from 'vitest'
import { createPerson } from '../human/fields.ts'
import { framing } from './framing.ts'

const person = createPerson({ height: 2.08, proportions: { arms: 2.5, hands: 2.5, shoulders: 1.5 } })
const run = { name: 'run', speed: 7 } as const, wave = { name: 'wave', width: 0 } as const

// The limiting axis changes mid-zoom on a nearly square canvas. A tall one amplifies sideways travel.
for (const [width, height] of [[390, 500], [1000, 2500]]) for (const hz of [10, 30, 60, 120]) {
  test(`keeps the subject steady through a sprint at ${width}x${height}, ${hz} Hz`, () => {
    const camera = framing(wave, person)
    const onScreen = () => {
      const { x, y, z, wide, tall } = camera.frame
      const size = Math.min(height / tall, width / wide)
      return { size, x: x * size, y: (y - 0.535) * size, z: z * size }
    }
    let scale = 0, travel = 0
    for (const [from, to] of [[wave, run], [run, undefined]] as const) {
      camera.change(from, to, person)
      for (let i = 0; i < 6 * hz; i++) {
        const a = onScreen()
        camera.step(1 / hz, to?.speed ?? 0, width, height, false)
        const b = onScreen()
        // as much as one sixtieth of a second has, however many of them a picture takes
        scale = Math.max(scale, Math.abs(Math.log(b.size / a.size)) * hz / 60)
        travel = Math.max(travel, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * hz / 60)
      }
      expect(camera.frame).toEqual(framing(to, person).frame)
    }
    expect(scale).toBeLessThanOrEqual(0.05)
    expect(travel).toBeLessThanOrEqual(0.005 * Math.max(1000, height))
  })
}

test.each([10, 20, 30])('shows at %i Hz what sixty pictures in a second show at that moment', hz => {
  const all = framing(undefined, person), few = framing(undefined, person)
  for (const [from, to] of [[undefined, wave], [wave, run], [run, undefined]] as const) {
    const speed = to === run ? run.speed : 0
    for (const camera of [all, few]) camera.change(from, to, person)
    for (let i = 0; i < 5 * hz; i++) {
      for (let k = 0; k < 60 / hz; k++) all.step(1 / 60, speed, 1400, 1000, false)
      few.step(1 / hz, speed, 1400, 1000, false)
      for (const key of ['x', 'y', 'z', 'wide', 'tall'] as const) expect(few.frame[key]).toBeCloseTo(all.frame[key], 6)
    }
  }
})

const talk = { name: 'talk' } as const
// The width decides beside the controls of a 760 x 900 window, the height in a wide one, and in the last they change places on the way.
test.each([[382, 787, talk], [1400, 1000, wave], [520, 800, talk]] as const)('opens at once and closes without haste at %i x %i', (width, height, move) => {
  const camera = framing(undefined, person), size = () => Math.min(height / camera.frame.tall, width / camera.frame.wide)
  const sizes = (seconds: number) => Array.from({ length: seconds * 60 }, () => (camera.step(1 / 60, 0, width, height, false), size()))
  /** Seconds from the first picture that changes to the last, and how the change is spread over them. */
  const change = (before: number, all: number[]) => {
    const steps = all.map((now, i) => Math.abs(Math.log(now / (all[i - 1] ?? before)))), moves = steps.flatMap((step, i) => step > 1e-9 ? [i] : [])
    return { lasts: (moves.at(-1)! - moves[0] + 1) / 60, first: steps[moves[0]], last: steps[moves.at(-1)!], most: Math.max(...steps) }
  }
  const stands = size()
  camera.change(undefined, move, person)
  const opening = change(stands, sizes(2)), wide = size()
  expect(wide).toBeLessThan(stands)
  expect(opening.lasts).toBeLessThanOrEqual(0.35)
  camera.change(move, undefined, person)
  const closing = change(wide, sizes(3))
  expect(size()).toBe(stands)
  expect(closing.lasts).toBeGreaterThanOrEqual(0.6)
  expect(closing.lasts).toBeLessThanOrEqual(0.9)
  for (const edge of [closing.first, closing.last]) expect(edge).toBeLessThan(0.25 * closing.most)

  // A gesture in the middle of it opens from the picture that is there, as fast as from any other.
  camera.change(undefined, move, person)
  sizes(2)
  camera.change(move, undefined, person)
  sizes(0.75 + 0.4)
  const middle = size()
  expect((middle - wide) / (stands - wide)).toBeGreaterThan(0.1)
  expect((middle - wide) / (stands - wide)).toBeLessThan(0.9)
  camera.change(undefined, move, person)
  const again = sizes(0.35)
  again.forEach((now, i) => {
    expect(now).toBeLessThanOrEqual(1.000001 * (again[i - 1] ?? middle))
    expect(now).toBeGreaterThan(0.95 * (again[i - 1] ?? middle))
  })
  expect(again.at(-1)).toBeCloseTo(wide, 6)
})

const PHONE = [466, 322], UPRIGHT = [390, 417], DESK = [382, 787], BROAD = [1400, 787]
// What stands beside the controls of a phone that is turned, and of a window on a desk that becomes much wider or narrower.
test.each([[PHONE, UPRIGHT], [UPRIGHT, PHONE], [DESK, BROAD], [BROAD, DESK]])('a window that goes from %j to %j in the middle of a change never draws somebody smaller than it does all along', ([w, h], [wide, high]) => {
  const size = ({ frame }: ReturnType<typeof framing>) => Math.min(high / frame.tall, wide / frame.wide)
  for (const [from, to] of [[wave, undefined], [undefined, wave], [talk, undefined], [run, undefined], [wave, talk], [undefined, run]] as const) {
    const change = () => { const camera = framing(from, person); camera.change(from, to, person); return camera }
    const all = change(), least = Math.min(...Array.from({ length: 300 }, () => (all.step(1 / 60, 0, wide, high, false), size(all))))
    let turns = 0
    for (let turn = 1; turn < 290; turn += 4) {
      const camera = change()
      for (let i = 0; i < turn; i++) camera.step(1 / 60, 0, w, h, false)
      if (!camera.moving) continue
      turns++
      for (let i = 0; i < 60; i++) {
        camera.step(1 / 60, 0, wide, high, false)
        expect(size(camera), `${from?.name} to ${to?.name}, picture ${i + 1} after a turn at ${turn}`).toBeGreaterThan(0.9999 * least)
      }
    }
    expect(turns, `${from?.name} to ${to?.name}`).toBeGreaterThan(3)
  }
})

test('goes straight to the new picture when motion is reduced', () => {
  const camera = framing(talk, person)
  camera.change(talk, undefined, person)
  const seen = new Set(Array.from({ length: 120 }, () => (camera.step(1 / 60, 0, 382, 787, true), camera.frame.wide)))
  expect([...seen]).toEqual([framing(talk, person).frame.wide, framing(undefined, person).frame.wide])
})
