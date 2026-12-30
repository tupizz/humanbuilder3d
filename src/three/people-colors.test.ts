/** Other colors on the same clothes, at once and together with another body. */
import type { Mesh, MeshPhysicalNodeMaterial } from 'three/webgpu'
import { expect, test } from 'vitest'
import { createPerson, weigh } from '../index.ts'
import type { Human } from './people.ts'
import { soon, settled, somebody, steps, takes, follows } from './testing-box.ts'

/*
 * What could go wrong when only a color changes: the body is made again, which takes seconds and ends what they do; it waits for empty hands; the color that was asked for before is forgotten, or shows
 * when a change that was on the way arrives; what the seed drew does not come back; a new body in new colors is dressed as the old one was; somebody else of the same seed changes with them.
 */
/** the colors of shirt and trousers that the graphics card is told, as three.js writes them */
const worn = ({ object }: Human) => {
  const out: string[] = []
  object.traverse((o) => { const { geometry: g, material } = o as Mesh; if (g?.hasAttribute('rest') && g.hasAttribute('cut')) out.push(`#${(material as MeshPhysicalNodeMaterial).color.getHexString()}`) })
  return out
}

test('another color is on at once: the same body goes on with what it does, with a box in its hands too, and the workers hear nothing', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana, made } = some, twin = await all.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }, { at: [4, 0, 1] }), drawn = worn(ana)
  await Promise.all([ana.ready, twin.ready])
  await settled()
  takes(some)
  const said = () => made.reduce((n, one) => n + one.said.length, 0), before = said(), [body] = ana.object.children, { person } = ana, job = ana.do('walk', { to: [3, 0, 3] })
  steps(all, 0.5, follows(some))
  expect(await soon(all.change(ana, {}, { shirt: '#7a2e2e' }), 5_000)).toBe('came')
  expect(worn(ana)).toEqual(['#7a2e2e', drawn[1]])
  expect(await soon(all.change(ana, {}, { trousers: 'navy' }), 5_000)).toBe('came')
  expect(worn(ana)).toEqual(['#7a2e2e', '#000080'])
  expect(ana.clothes).toEqual({ shirt: '#7a2e2e', trousers: 'navy' })
  expect(await soon(all.change(ana, {}, { shirt: undefined }), 5_000)).toBe('came')
  expect(worn(ana)).toEqual([drawn[0], '#000080'])
  expect(worn(twin)).toEqual(drawn)
  expect(ana.object.children[0]).toBe(body)
  expect(ana.person).toBe(person)
  expect(job.status).toBe('running')
  expect(said()).toBe(before)
  all.dispose()
})

test('a new body in new colors wears them, and the color asked for last is on when one that was on the way arrives', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana } = some, drawn = worn(ana)
  await all.change(ana, { weight: 80 }, { shirt: '#7a2e2e' })
  expect(weigh(ana.person)).toBeCloseTo(80, 0)
  expect(worn(ana)).toEqual(['#7a2e2e', drawn[1]])
  await Promise.all([all.change(ana, { weight: 70 }, { shirt: '#2e7a4a' }), all.change(ana, {}, { trousers: 'navy' })])
  expect(weigh(ana.person)).toBeCloseTo(70, 0)
  expect(worn(ana)).toEqual(['#2e7a4a', '#000080'])
  expect(ana.object.children).toHaveLength(1)
  await all.change(ana, createPerson({ seed: 8 }))
  expect(ana.clothes).toEqual({ shirt: '#2e7a4a', trousers: 'navy' })
  expect(worn(ana)).toEqual(['#2e7a4a', '#000080'])
  all.dispose()
})
