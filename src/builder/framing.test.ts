import { expect, test } from 'vitest'
import { createPerson } from '../human/fields.ts'
import { framing } from './framing.ts'

const person = createPerson({ height: 2.08, proportions: { arms: 2.5, hands: 2.5, shoulders: 1.5 } })
const run = { name: 'run', speed: 7 } as const, wave = { name: 'wave', width: 0 } as const

// The limiting axis changes mid-zoom on a nearly square canvas. A tall one amplifies sideways travel.
for (const [width, height] of [[390, 500], [1000, 2500]]) for (const hz of [30, 60]) {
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
        scale = Math.max(scale, Math.abs(b.size / a.size - 1))
        travel = Math.max(travel, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))
      }
      expect(camera.frame).toEqual(framing(to, person).frame)
    }
    expect(scale).toBeLessThanOrEqual(0.05)
    expect(travel).toBeLessThanOrEqual(5)
  })
}
