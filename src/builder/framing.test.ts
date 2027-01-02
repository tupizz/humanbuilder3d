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
