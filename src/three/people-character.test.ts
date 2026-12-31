/** A character put into a scene, and read back out of it. */
import type { Mesh, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu'
import { expect, test } from 'vitest'
import { CharacterError, changePerson, clothesOf, createCharacter, personOf, readCharacter, writeCharacter } from '../index.ts'
import type { Human, People } from './people.ts'
import { unseen } from './testing.ts'

/*
 * What could go wrong: they come in the colors of the seed, or do nothing, or rest their face; what is read back is what was put in and not what is there now, with an order that has ended or a place that no file can hold;
 * a mistake in a file is found only after the seconds that a person takes, or never; whoever uses the options of before gets another person.
 */
/** the colors of shirt, trousers and shoes that the graphics card is told */
const worn = ({ object }: Human) => {
  const cloth: string[] = [], shoes: string[] = [], hex = ({ color }: { color: { getHexString(): string } }) => `#${color.getHexString()}`
  object.traverse((o) => {
    const { geometry: g, material } = o as Mesh
    if (g?.hasAttribute('rest') && g.hasAttribute('cut')) cloth.push(hex(material as MeshPhysicalNodeMaterial))
    if (Array.isArray(material) && material[3]) shoes.push(hex(material[3] as MeshStandardNodeMaterial))
  })
  return [...cloth, ...shoes]
}
const steps = (people: People, seconds: number) => { for (let i = 0; i < seconds * 60; i++) people.step(1 / 60) }
const ana = createCharacter({ name: 'Ana', person: { seed: 7, sex: 'female', height: 1.68, weight: 64 }, clothes: { top: { color: '#7a2e2e' }, shoes: { color: '#e8e4da' } }, mood: { name: 'smile', strength: 0.6 }, move: { name: 'walk', speed: 1.1 } })

test('a character comes dressed, walks at their speed, and is the same when read back', { timeout: 240_000 }, async () => {
  const people = await unseen(), here = await people.add(readCharacter(writeCharacter(ana)), { at: [1, 0, 0], id: 'ana' })
  expect(worn(here)).toEqual(['#7a2e2e', ana.clothes.bottom.color, '#e8e4da'])
  expect(here.person).toEqual(personOf(ana))
  expect(here.character).toEqual(ana)
  steps(people, 3)
  // each step slows down and speeds up, so it is the way of ten seconds that counts
  const [, , from] = here.at
  steps(people, 10)
  expect((here.at[2] - from) / 10).toBeCloseTo(1.1, 1)
  expect(here.character).toEqual(ana)
  people.dispose()
})

test('what is read back is who is there now', { timeout: 240_000 }, async () => {
  const people = await unseen(), here = await people.add(ana)
  here.stop()
  here.feel('laugh', 0.5)
  await people.change(here, { height: 1.75 }, { trousers: 'navy' })
  expect(here.character).toEqual(createCharacter({ ...ana, person: changePerson(personOf(ana), { height: 1.75 }), clothes: { ...ana.clothes, bottom: { color: '#000080' } }, mood: { name: 'laugh', strength: 0.5 }, move: undefined }))
  // a new body does not take the shoes of the seed
  expect(worn(here)).toEqual(['#7a2e2e', '#000080', '#e8e4da'])
  here.feel(null)
  here.do('run', { speed: 3 })
  expect([here.character.mood, here.character.move]).toEqual([undefined, { name: 'run', speed: 3 }])
  // a way to some place belongs to the scene, not to them
  here.do('walk', { to: [0, 0, 4] })
  expect(here.character.move).toBeUndefined()
  here.do('walk', { heading: 1 })
  expect(here.character.move).toEqual({ name: 'walk' })
  // somebody else is not called Ana
  await people.change(here, personOf(createCharacter({ person: { seed: 8 } })), clothesOf(ana))
  expect([here.character.name, here.character.person.seed, here.character.move]).toEqual([undefined, 8, undefined])
  people.dispose()
})

test('whoever comes by options is as before, and can be written down too', { timeout: 240_000 }, async () => {
  const people = await unseen(), options = { seed: 11 }, here = await people.add(options), drawn = createCharacter({ person: options })
  expect(here.clothes).toEqual({})
  expect(here.character).toEqual(drawn)
  expect(worn(here)).toEqual([drawn.clothes.top.color, drawn.clothes.bottom.color, drawn.clothes.shoes.color])
  const other = await people.add(here.character, { clothes: { shirt: 'white' } })
  expect(other.character.clothes).toEqual({ ...drawn.clothes, top: { piece: 'tshirt', color: '#ffffff' } })
  await expect(people.add({ ...ana, clothes: {}, mood: { name: 'joy' } } as never)).rejects.toThrow(CharacterError)
  await expect(people.add({ person: { seed: 1 } } as never)).rejects.toThrow(/format/)
  expect(people.humans.size).toBe(2)
  people.dispose()
})
