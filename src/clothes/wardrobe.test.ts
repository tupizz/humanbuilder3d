/** A garment could get lost in a link, fail to reach the worker, keep a previous cut's movements, or put hidden layers back at a distance.
 * A color change could rebuild the person. A different shoe could be the same one with a new color.
 */
import type { SkinnedMesh } from 'three/webgpu'
import { expect, test } from 'vitest'
import { CharacterError, clothesOf, createCharacter, fromLink, personOf, readCharacter, toLink, writeCharacter } from '../character/character.ts'
import { unseen } from '../three/testing.ts'

const person = { seed: 483, height: 1.7 }
const assortment = () => createCharacter({ person, clothes: {
  top: { piece: 'turtleneck', pattern: 'stripes', color: '#146879' },
  bottom: { piece: 'shorts', pattern: 'plaid' },
  socks: { piece: 'knee', pattern: 'blocks', color: '#ffeebb' },
  shoes: { piece: 'sneakers', color: '#b34f32' },
} })

test('a patterned outfit survives a file and an address and rejects unknown patterns', () => {
  const c = assortment()
  expect(c.version).toBe(1)
  expect(c.clothes.socks?.color).toBe('#ffeebb')
  expect(fromLink(toLink(readCharacter(writeCharacter(c))))).toEqual(c)
  expect(() => readCharacter(writeCharacter(c).replace('plaid', 'url(x)'))).toThrow(CharacterError)
  const pair = createCharacter({ person, clothes: { socks: { piece: 'ankle' }, shoes: { piece: 'boots', pattern: 'plaid' } } })
  expect(fromLink(toLink(pair))).toEqual(pair)
})

test('a new cut reaches the rendered meshes, survives recoloring and comes off again', { timeout: 240_000 }, async () => {
  const c = assortment(), plain = createCharacter({ person }), people = await unseen()
  try {
    const who = await people.add(plain), body = personOf(c)
    const read = () => {
      const parts: SkinnedMesh[] = []
      who.object.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh && (o as SkinnedMesh).geometry.hasAttribute('rest')) parts.push(o as SkinnedMesh) })
      for (const { geometry } of parts) {
        expect(geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true)
        expect(Object.keys(geometry.attributes).length).toBeLessThanOrEqual(8)
      }
      return parts
    }
    const span = (part: SkinnedMesh, axis: number) => {
      const p = part.geometry.getAttribute('rest').array.filter((_, i) => i % 3 === axis)
      return Math.max(...p) - Math.min(...p)
    }
    await who.ready
    const before = read()
    await people.change(who, body, clothesOf(c))
    await who.ready
    expect(who.character).toEqual(c)
    const after = read()
    expect(span(after[0], 0)).toBeGreaterThan(span(before[0], 0) + 0.25)
    expect(span(after[1], 1)).toBeLessThan(span(before[1], 1) - 0.25)
    expect(after.length).toBeGreaterThanOrEqual(4)
    const dyed = createCharacter({ ...c, clothes: { ...c.clothes, top: { ...c.clothes.top, color: '#646262', pattern: 'blocks' } } })
    await people.change(who, body, clothesOf(dyed))
    expect(read()[0]).toBe(after[0])
    expect(who.character).toEqual(dyed)
    await people.change(who, body, { pieces: c.clothes })
    expect(who.character).toEqual(c)
    expect(read()[0]).toBe(after[0])
    await people.change(who, body, { shirt: '#bb2309' })
    expect(who.character.clothes.top).toEqual({ ...c.clothes.top, color: '#bb2309' })
    await people.change(who, body, clothesOf(plain))
    expect(who.character).toEqual(plain)
    expect(read()).toHaveLength(2)
  } finally { people.dispose() }
})

test('null socks from JavaScript are rejected just as in a file', () => {
  expect(() => createCharacter({ person, clothes: { socks: null as never } })).toThrow(/clothes\.socks is null/)
})

test('direct pieces report the same problems as a file before making, reserving or changing a person', async () => {
  const people = await unseen()
  try {
    const human = await people.add(person), original = human.character.clothes
    const visitor = assortment()
    for (const invalid of [{ ...visitor.clothes, bottom: undefined }, { ...visitor.clothes, top: { ...visitor.clothes.top, piece: 'turtle-neck' } }, null]) {
      const clothes = { pieces: invalid as unknown as typeof visitor.clothes }
      const expected = (() => {
        try { readCharacter({ ...visitor, clothes: invalid }) } catch (why) { return why as CharacterError }
        throw new Error('Expected the character reader to reject the outfit')
      })()
      for (const start of [
        () => people.add(person, { clothes }),
        () => people.prepare([person], { clothes }),
        () => people.change(human, { age: 33 }, clothes),
      ]) {
        const error = await start().then(() => undefined, why => why)
        expect.soft(error).toBeInstanceOf(CharacterError)
        expect.soft(error?.problems).toEqual(expected.problems)
      }
    }
    expect(human.character.clothes).toEqual(original)
    expect(people.humans.size).toBe(1)
  } finally { people.dispose() }
}, 120_000)
