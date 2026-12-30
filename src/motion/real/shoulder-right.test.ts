import { expect, test } from 'vitest'
import { FPS, WHO, loads, make, film, onShoulder, type Now } from './testing-shoulder.ts'

onShoulder('r')

// with the films of the right shoulder, which are here already
test.each(WHO)('%s takes shorter and quicker steps under it, no more so than those who were measured', (name) => {
  const steps = (now: Now[], from: number, to: number) => {
    const lands = now.flatMap((m, i) => (i > from + 2.5 * FPS && i < to && m.frame.contact.l && !now[i - 1].frame.contact.l ? [i] : [])), [a, b] = [lands[0], lands.at(-1)!], n = lands.length - 1
    return { long: Math.hypot(...[0, 2].map((k) => now[b].frame.com[k] - now[a].frame.com[k])) / n, time: (b - a) / FPS / n }
  }
  const { m } = make(name), free: Now[] = []
  m.command({ action: 'walk' })
  for (let i = 0; i < 8 * FPS; i++) free.push({ frame: m.advance(1 / FPS), box: undefined!, soles: undefined!, on: 0 })
  const none = steps(free, 0, 8 * FPS), [light, laden] = loads(name).map(([size, mass]) => { const f = film(name, size, mass, 'r'), s = steps(f.now, f.walk, f.stop); return { long: s.long / none.long, time: s.time / none.time } })
  // Pascoe et al. 1997: strides 1.59 and not 1.72 m long, 57.4 and not 54.6 a minute
  expect(laden.long).toBeGreaterThan(0.924 - 0.015)
  expect(laden.long).toBeLessThan(0.96)
  expect(laden.time).toBeGreaterThan(0.952 - 0.015)
  expect(laden.time).toBeLessThan(0.985)
  expect(light.long).toBeGreaterThan(laden.long + 0.015)
})
