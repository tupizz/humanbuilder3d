/** A stable pose can acquire extra folds when learning finishes, a drag can
 * strand the shoes, and an exact replacement can discard reusable materials. */
import type { SkinnedMesh } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { createCharacter } from '../character/character.ts'
import { BOOT, HIGH, LONG, LOW, SHORT, TRAINER } from '../character/lists.ts'
import type { Human } from '../three/people.ts'
import { threaded, unseen, type Made } from '../three/testing.ts'

const person = { seed: 7, height: 1.68, weight: 64 }
function parts(human: Human) {
  const meshes: SkinnedMesh[] = []
  human.object.traverse((o) => {
    const mesh = o as SkinnedMesh
    if (mesh.isSkinnedMesh && mesh.geometry.hasAttribute('rest')) meshes.push(mesh)
  })
  return meshes
}
const position = (m: SkinnedMesh) => m.geometry.getAttribute('position').array as Float32Array
// The collar and the trousers have a per-pose finishing pass. Body changes
// can move the fabric at the armpit independently of this pass.
const lay = (human: Human) => parts(human).slice(0, 2).map((m, i) => {
  const rest = m.geometry.getAttribute('rest')
  return position(m).filter((_, j) => i === 1 || Math.abs(rest.getX(Math.floor(j / 3))) > 0.5 || rest.getY(Math.floor(j / 3)) > 1.39 && Math.abs(rest.getX(Math.floor(j / 3))) < 0.11)
})
const apart = (a: Float32Array[], b: Float32Array[]) => a.map((p, i) => p.reduce((d, v, j) => Math.max(d, Math.abs(v - b[i][j]) * 1000), 0))

test('a standing collar and trouser opening stay put through learning and weight changes', { timeout: 240_000 }, async () => {
  const people = await unseen()
  try {
    const clothes = { top: { piece: LONG }, shoes: { piece: TRAINER } } as const
    const human = await people.add(createCharacter({ person, clothes }))
    people.step(0)
    const first = lay(human)
    await human.ready
    people.step(0)
    const learnt = apart(first, lay(human))
    expect.soft(Math.max(...learnt), 'collar and hem in mm: ' + learnt).toBeLessThan(0.5)
    // Two successive handovers exercise a fit that was itself carried over.
    for (const weight of [67, 70]) {
      await people.change(human, { weight })
      people.step(0)
    }
    const changed = lay(human)
    const fresh = await people.add(createCharacter({ person: human.person, clothes }))
    people.step(0)
    const difference = apart(changed, lay(fresh))
    expect(Math.max(...difference), 'collar and hem in mm: ' + difference).toBeLessThan(6)
  } finally { people.dispose() }
})

test('the two layer materials survive an exact refit', { timeout: 240_000 }, async () => {
  const people = await unseen()
  try {
    const human = await people.add(createCharacter({ person, clothes: { socks: { piece: HIGH }, shoes: { piece: TRAINER } } }))
    const before = parts(human).slice(2).map((m) => m.material)
    expect(before).toHaveLength(2)
    await people.change(human, { weight: 69 })
    expect(parts(human).slice(2).map((m, i) => m.material === before[i])).toEqual([true, true])
  } finally { people.dispose() }
})

test('the boot follows the foot before the exact taller body arrives', { timeout: 240_000 }, async () => {
  const workers: Made[] = [], people = await unseen({ hold: true, worker: threaded(workers) })
  try {
    const human = await people.add(createCharacter({ person, clothes: { bottom: { piece: SHORT }, socks: { piece: HIGH }, shoes: { piece: BOOT } } }))
    people.hold(human)
    // Until the second worker reports that it holds this body, a single change can skip the preview.
    const held = () => workers.some(({ said }) => said.some(({ what }) => what === 'holds'))
    await vi.waitFor(() => expect(held()).toBe(true), { timeout: 30_000 })
    const length = () => {
      const p = position(parts(human).find((m) => m.name === 'shoes')!)
      const z = p.filter((_, i) => i % 3 === 2 && p[i - 2] > 0)
      return 1000 * (Math.max(...z) - Math.min(...z))
    }
    const before = length()
    let done = false, during = 0
    const change = people.change(human, { height: 1.88 }).then(() => { done = true })
    while (!done) {
      people.step(0)
      if (human.shown !== human.person) during = length()
      await new Promise((next) => setTimeout(next, 8))
    }
    await change
    expect(during).toBeGreaterThan(before + 15)
    expect(Math.abs(during - length())).toBeLessThan(6)
  } finally { people.dispose() }
})

test('the last height preview fits the same ankle inside the sock as the exact cut', { timeout: 120_000 }, async () => {
  const workers: Made[] = [], people = await unseen({ hold: true, worker: threaded(workers) })
  try {
    const clothes = { bottom: { piece: SHORT }, socks: { piece: LOW }, shoes: { piece: TRAINER } } as const
    const human = await people.add(createCharacter({ person, clothes }))
    const skin = () => {
      let points: Float32Array | undefined
      human.object.traverse(o => {
        const m = o as SkinnedMesh
        if (m.isSkinnedMesh && m.geometry.hasAttribute('liveOffset') && Array.isArray(m.material)) points = position(m)
      })
      if (!points) throw new Error('Missing skin')
      return points.slice()
    }
    const holds = () => workers.reduce((n, worker) => n + worker.said.filter(m => m.what === 'holds').length, 0)
    people.hold(human)
    let previous = 0
    for (const height of [1.88, 1.55]) {
      await vi.waitFor(() => expect(holds()).toBeGreaterThan(previous), { timeout: 30_000 })
      previous = holds()
      let done = false, preview: Float32Array | undefined
      const change = people.change(human, { height }).then(() => { done = true })
      while (!done) {
        people.step(0)
        if (human.shown !== human.person) preview = skin()
        await new Promise(resolve => setTimeout(resolve, 8))
      }
      await change
      const exact = skin()
      expect(preview?.length).toBe(exact.length)
      let mm = 0, count = 0
      for (let i = 0; i < exact.length; i += 3) if (exact[i + 1] < 0.3) {
        count++
        mm = Math.max(mm, Math.hypot(exact[i] - preview![i], exact[i + 1] - preview![i + 1], exact[i + 2] - preview![i + 2]) * 1000)
      }
      expect(count).toBeGreaterThan(100)
      expect(mm).toBeLessThan(3)
    }
  } finally { people.dispose() }
})
