/** What the page asks of its workers for the clothes of somebody who is being changed. */
import { expect, test } from 'vitest'
import { base, cut, data, plan } from '../../tools/levels/people.ts'
import { outfit } from '../clothes/outfit.ts'
import { changePerson, createPerson, withShape } from '../human/fields.ts'
import type { Person } from '../person/person.ts'
import { FACE_TRAITS, HAIR_TRAITS, traitRange } from '../person/traits.ts'
import { shapeWhole } from '../person/whole.ts'
import { endsOf, fitted } from '../worker/near.ts'
import { workshop } from './workshop.ts'

const person = createPerson({ seed: 7 })
/** every control of one group at one of its ends */
const all = (names: readonly string[], group: 'face' | 'hair', end: 0 | 1) => Object.fromEntries(names.map((name, i) => [name, traitRange(group, name)[(i + end) % 2]]))
const FACES = ([0, 1] as const).map((end) => withShape(person, { face: all(FACE_TRAITS, 'face', end), sides: { brows: 1 - 2 * end, lids: 2 * end - 1, smile: 1 - 2 * end } }))
const HAIRS = ([0, 1] as const).map((end) => withShape(person, { hair: all(HAIR_TRAITS, 'hair', end) }))

/** A workshop whose workers only write down which clothes they are asked for, and say that they are made. */
async function asked() {
  const fits: Person[] = [], turn = () => new Promise((done) => setTimeout(done))
  const worker = () => {
    const one = { onmessage: null, onerror: null, terminate() {}, postMessage({ fit, id }: { fit?: Person; id?: number }) { if (fit) fits.push(fit), setTimeout(() => one.onmessage!({ data: { id, ends: [] } } as unknown as MessageEvent)) } } as unknown as Worker
    all.push(one)
    return one
  }, all: Worker[] = [], shop = workshop({ worker })
  all[0].onmessage!({ data: { atlas: [] } } as unknown as MessageEvent)
  await turn()
  return { ask: async (...people: Person[]) => { const had = fits.length; for (const one of people) { shop.fit(one); await turn() } return fits.length - had } }
}

test('the light and the heavy clothes are the same to the last bit whatever the face and the hair are like', { timeout: 240_000 }, () => {
  const made = (one: Person) => endsOf(one).map((end) => { const shape = shapeWhole(data, base, plan, end), { skin, clothes, trousers } = fitted(end, shape, outfit(cut, shape.body, shape.measures)); return { clothes, skin, indices: trousers.indices, worn: trousers.worn } })
  const plain = made(person)
  for (const one of [...FACES, ...HAIRS]) expect(made(one)).toEqual(plain)
  // and they would tell a body apart
  expect(made(changePerson(person, { height: person.height + 0.02 }))).not.toEqual(plain)
})

test('a control of the face or of the hair asks for no clothes again', async () => {
  const { ask } = await asked()
  expect(await ask(person)).toBe(1)
  expect(await ask(...FACES, ...HAIRS, { ...person, traits: undefined }, person)).toBe(0)
})

test('every change of the body or of the clothes asks for its own', async () => {
  const { ask } = await asked()
  await ask(person)
  for (const patch of [{ height: person.height + 0.02 }, { age: person.age + 5 }, { sex: 1 - person.sex }]) expect(await ask(changePerson(FACES[0], patch)), JSON.stringify(patch)).toBe(1)
  expect(await ask({ ...FACES[0], cut: { long: true } } as Person)).toBe(1)
  expect(await ask(createPerson({ seed: 8 }))).toBe(1)
  expect(await ask(FACES[1])).toBe(0)
})
