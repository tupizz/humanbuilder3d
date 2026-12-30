/** What becomes of a body that nobody waits for any more. */
import { BufferGeometry } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { createPerson } from '../index.ts'
import { soon, box, settled, somebody, steps, takes, hung } from './testing-box.ts'

test.each([
  ['somebody else', (i: number) => [createPerson({ seed: 20 + i })] as const],
  ['another shirt', (i: number) => [{}, { shirt: ['#7a2e2e', '#54677f', '#2e7a4a'][i] }] as const],
])('a change that another one took the place of leaves nothing behind while the box is up: %s', { timeout: 240_000 }, async (_, what) => {
  const some = await somebody(), { all, ana } = some
  takes(some)
  const gone = vi.spyOn(BufferGeometry.prototype, 'dispose'), ends: Promise<string>[] = []
  try {
    for (let i = 0; i < 3; i++) {
      const [who, wears] = what(i), before = hung(some)
      ends.push(soon(all.change(ana, who, wears), 120_000))
      // each is made before the next is asked for
      while (hung(some) === before) await new Promise((next) => setTimeout(next, 5))
      await settled()
      all.step(1 / 60)
    }
    expect(await Promise.all(ends.slice(0, 2))).toEqual(['came', 'came'])
    // a figure is some fifteen meshes; whoever is not made yet when the next wish comes has none
    expect(gone.mock.calls.length).toBeGreaterThan(10)
    expect(ana.has?.thing).toBe(box)
    ana.do('put')
    steps(all, 8)
    expect(await ends[2]).toBe('came')
    expect(ana.object.children).toHaveLength(1)
  } finally { gone.mockRestore() }
  all.dispose()
})
