/** What a new body wears once the wait for the box is over. */
import { Vector3 } from 'three/webgpu'
import { panel } from '../../tools/clothes/steps.ts'
import type { Mesh } from 'three/webgpu'
import { expect, test, vi } from 'vitest'
import { clothesOf, createCharacter, weigh } from '../index.ts'
import { unseen } from './testing.ts'
import type { Human } from './people.ts'
import { settled, somebody, steps, takes } from './testing-box.ts'

test('null clothes pick the seed outfit on add and preserve the current outfit on change', async () => {
  const people = await unseen()
  try {
    const human = await people.add({ seed: 7 }, { clothes: null })
    expect(human.character.clothes).toEqual(createCharacter({ person: { seed: 7 } }).clothes)
    const next = createCharacter({ person: human.person, clothes: { top: { piece: 'turtleneck', pattern: 'stripes' } } })
    await people.change(human, {}, clothesOf(next))
    await people.change(human, { age: 41 }, null)
    expect(human.person.age).toBe(41)
    expect(human.character.clothes).toEqual(next.clothes)
  } finally { people.dispose() }
})

/** where the clothes lie on somebody, metres, as the page draws them before the bones bend them */
const clothes = ({ object }: Human) => {
  const out: Float32Array[] = []
  object.traverse((o) => { const g = (o as Mesh).geometry; if (g?.hasAttribute('rest') && g.hasAttribute('cut')) out.push(g.getAttribute('position').array as Float32Array) })
  return out
}
const apart = (a: Float32Array, b: Float32Array) => { let sum = 0; for (let i = 0; i < a.length; i += 3) sum += Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]); return (3000 * sum) / a.length }

test('whoever waits for the box has the clothes of the new body as they learnt to move, like somebody whose hands were empty', { timeout: 240_000 }, async () => {
  const some = await somebody(), { all, ana, made } = some, leo = await all.add({ seed: 7, sex: 'female', height: 1.68, weight: 64 }, { at: [4, 0, 1], facing: 1 })
  await Promise.all([ana.ready, leo.ready])
  takes(some)
  const learnt = () => made.reduce((n, { said }) => n + said.filter(({ what }) => what === 'lap').length, 0)
  /** goes on until the workers have said all there is to say about so many people */
  const told = async (people: number) => { while (learnt() < people) { all.step(1 / 60); await new Promise((next) => setTimeout(next, 10)) } await settled() }
  await told(2)
  const end = Promise.all([all.change(ana, { weight: 95 }), all.change(leo, { weight: 95 })])
  await told(4)
  expect(weigh(leo.person)).toBeCloseTo(95, 0)
  expect(weigh(ana.person)).toBeCloseTo(64, 0)
  ana.do('put')
  steps(all, 8)
  await end
  await Promise.all([ana.ready, leo.ready])
  for (let i = 0; i < 40; i++) { all.step(1 / 20); await new Promise((next) => setTimeout(next, 5)) }
  const [a, b] = [clothes(ana), clothes(leo)]
  expect(a).toHaveLength(2)
  for (const i of [0, 1]) expect(apart(a[i], b[i]), 'mm').toBeLessThan(3)
  all.dispose()
})

test.each([false, true])('a new cut frees the old geometry after drawing unless the page is hidden (%s)', async (hidden) => {
  const people = await unseen()
  try {
    const human = await people.add({ seed: 7 }), [old] = human.object.children
    const shirt = old.getObjectsByProperty('isMesh', true).find(o => (o as Mesh).geometry.hasAttribute('cut')) as Mesh
    let disposed = false
    shirt.geometry.addEventListener('dispose', () => { disposed = true })
    const next = createCharacter({ person: human.person, clothes: { top: { piece: 'turtleneck' } } })
    vi.stubGlobal('document', { hidden })
    await people.change(human, human.person, clothesOf(next))
    expect(human.object.children).toHaveLength(1)
    expect(old.parent).toBeNull()
    expect(disposed).toBe(hidden)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    expect(disposed).toBe(true)
  } finally { vi.unstubAllGlobals(); people.dispose() }
})

// The old body can still be crouching or walking when an independent cut arrives.
// Changing just the shoes leaves the same shirt to check in the first picture.
test('a new cut starts in the last pose and eases to standing', { timeout: 240_000 }, async () => {
  const people = await unseen()
  try {
    await people.bring('crouch')
    const human = await people.add({ seed: 7 })
    await human.ready
    const point = (name: string) => {
      human.object.updateMatrixWorld(true)
      return human.object.getObjectByName(name)!.getWorldPosition(new Vector3())
    }
    const standing = point('pelvis')
    human.do('crouch', { depth: 0.5 })
    steps(people, 1.5)
    const hip = point('pelvis'), head = point('head'), shirt = panel(human).positions
    expect(standing.y - hip.y).toBeGreaterThan(0.15)
    const shoes = createCharacter({ person: human.person, clothes: { shoes: { piece: 'sneakers' } } })
    await people.change(human, {}, clothesOf(shoes))
    expect(human.character.clothes.shoes.piece).toBe('sneakers')
    expect.soft(point('pelvis').distanceTo(hip)).toBeLessThan(0.001)
    expect.soft(point('head').distanceTo(head)).toBeLessThan(0.001)
    const now = panel(human).positions
    expect.soft(now.reduce((d, v, i) => Math.max(d, Math.abs(v - shirt[i])), 0)).toBeLessThan(0.01)
    people.step(11 / 60)
    expect.soft(point('pelvis').y).toBeCloseTo((standing.y + hip.y) / 2, 1)
    people.step(10 / 60)
    expect(point('pelvis').y).toBeCloseTo(standing.y, 1)

    human.do('walk')
    steps(people, 97 / 60)
    const hand = point('hand_l')
    const top = createCharacter({ person: human.person, clothes: { top: { piece: 'turtleneck' } } })
    await people.change(human, {}, clothesOf(top))
    expect(point('hand_l').distanceTo(hand)).toBeLessThan(0.001)
  } finally { people.dispose() }
})
