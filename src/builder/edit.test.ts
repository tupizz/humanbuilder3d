import { expect, it, vi } from 'vitest'
import { createCharacter, fromLink, readCharacter, toLink, weigh, personOf, type Character } from '../index.ts'
import { MOVES, PIECES } from '../character/lists.ts'
import { createRng } from '../person/rng.ts'
import { catalog, editBody, editShape, historyOf, newFace, parts, randomize, rangeOf, shapeRange, shapesOf, shapeValue, type ShapeKey } from './edit.ts'
import { toQuery } from '../person/url.ts'
import { createPerson as saved } from '../person/person.ts'

const original = createCharacter({
  name: 'Lua', person: { seed: 73, sex: 'female', age: 86, height: 1.41, hair: { loss: 'none' } },
  mood: { name: 'doubt', strength: 0.3 }, move: { name: 'walk', speed: 1.2 },
})
original.person.face!.mouth = -0.3
original.person.posture.back = -1.4
original.person.hair.style = 'bald'

it('one drag gives one undo, a new edit replaces redo and a broken file changes nothing', () => {
  const edits = historyOf(original)
  for (const age of [25, 32, 56]) edits.set({ ...original, person: { ...original.person, age } }, 'age')
  edits.end()
  const middle = edits.current
  edits.set({ ...middle, name: 'Zé' })
  edits.undo()
  expect(edits.current).toEqual(middle)
  expect(() => edits.set({ ...original, version: 77 } as unknown as Character)).toThrow(/77/)
  edits.redo()
  expect(edits.current.name).toBe('Zé')
  edits.undo()
  edits.undo()
  expect(edits.current).toEqual(original)
  expect(edits.canUndo).toBe(false)
  edits.set({ ...original, name: 'Jade' })
  expect(edits.canRedo).toBe(false)
})

it('a return to the start of a drag leaves no empty undo', () => {
  const edits = historyOf(original)
  edits.set({ ...original, name: 'Bia' }, 'name')
  edits.set(original, 'name')
  edits.end()
  expect(edits.canUndo).toBe(false)
})

it('the garment and action menus have every choice in the file, including each motion setting', () => {
  expect(catalog.places.map(({ name, pieces }) => [name, pieces])).toEqual(Object.entries(PIECES).map(([k, list]) => [k, Object.keys(list)]).filter(([, list]) => list.length))
  expect(catalog.moves.map(({ name, options }) => [name, options.map((o) => [o.name, o.min, o.max])])).toEqual(Object.entries(MOVES).map(([k, v]) => [k, Object.entries(v.options).map(([n, o]) => [n, ...o.range])]))
})

it('height, sex and weight reach both ends without changing the chosen face, posture or hair', () => {
  for (const sex of [0, 0.05, 0.37, 0.75, 0.92, 1]) {
    const changed = editBody(original, 'sex', sex)
    for (const key of ['height', 'fat', 'muscle', 'weight', 'proportions.shoulders']) {
      for (const value of rangeOf(changed, key)) {
        const next = readCharacter(editBody(changed, key, value))
        expect(next.person.sex).toBe(sex)
        expect(next.person).toMatchObject({ posture: original.person.posture, hair: original.person.hair, face: original.person.face })
        if (key === 'weight') expect(weigh(personOf(next))).toBeCloseTo(value, 5)
      }
    }
  }
})

it('a roll changes only the requested parts, even on unpicked bodies', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const before = createCharacter({ person: { seed }, name: 'Lua' })
    for (const part of parts) {
      const next = randomize(before, [part])
      expect(fromLink(toLink(next))).toEqual(next)
      expect(next.name).toBe(before.name)
      expect(next.person.seed).toBe(before.person.seed)
      expect(next).not.toEqual(before)
      const { skin, hair, origins, face, sides, ...body } = next.person
      if (part !== 'body') expect(before.person).toMatchObject(body)
      if (part !== 'face') expect(before.person).toMatchObject({ skin, origins, face, sides })
      if (part !== 'hair') expect(hair).toEqual(before.person.hair)
      else if (hair.style !== 'bald') expect(hair.loss).toBe('none')
      for (const key of ['clothes', 'mood', 'move'] as const) if (part !== key) expect(next[key]).toEqual(before[key])
    }
  }
  expect(randomize(original, ['move', 'mood']).person).toEqual(original.person)
  expect(randomize(original, parts).person.seed).not.toBe(original.person.seed)
})

const keys = (who: Character) => (['face', 'hair'] as const).flatMap((part) => shapesOf(who, part).flatMap(([, keys]) => keys))

it('every slider moves its own number only, in somebody new and in somebody saved with version 1', () => {
  const old = fromLink('?' + toQuery(saved(12, { sex: 0, hair: { style: 'bob', type: 'wavy' }, face: { jaw: 1.4, lips: 2 } })).replace('&fc.lips=2', ''))
  expect(old.version).toBe(1)
  expect(old.person.face).toEqual({ jaw: 1.4 })
  for (const who of [old, createCharacter({ person: { seed: 12, sex: 'female', hair: { style: 'bob', type: 'wavy' } } })]) {
    expect(keys(who).length).toBe(30)
    const before = Object.fromEntries(keys(who).map((key) => [key, shapeValue(who, key)]))
    for (const key of keys(who)) {
      const next = editShape(who, key, shapeRange(key)[1])
      expect(next.version).toBe(2)
      expect(readCharacter(JSON.stringify(next))).toEqual(next)
      expect(Object.fromEntries(keys(next).map((k) => [k, shapeValue(next, k)]))).toEqual({ ...before, [key]: shapeRange(key)[1] })
      expect([next.name, next.clothes, next.mood, next.move, next.person.posture, next.person.hair.style]).toEqual([who.name, who.clothes, who.mood, who.move, who.person.posture, who.person.hair.style])
    }
  }
})

it('only what shows in a cut has a slider, and a change of the cut keeps what was set', () => {
  const bob = editShape(createCharacter({ person: { seed: 5, sex: 'female', hair: { style: 'bob', type: 'wavy' } } }), 'hair.part', -0.7)
  const as = (style: string, type = 'straight') => ({ ...bob, person: { ...bob.person, hair: { ...bob.person.hair, style, type } } }) as Character, hair = (who: Character) => shapesOf(who, 'hair').flatMap(([, keys]) => keys) as ShapeKey[]
  expect(hair(as('buzz'))).toEqual([])
  expect(hair(as('bald'))).toEqual([])
  expect(hair(as('bob'))).not.toContain('hair.waveSize')
  expect(hair(as('afro', 'coily'))).not.toContain('hair.part')
  expect(hair(as('afro', 'coily'))).toContain('hair.volumeTop')
  expect(readCharacter(as('lob')).person.hair.part).toBe(-0.7)
})

it('another face keeps body, skin and hair', () => {
  const next = newFace(original)
  expect(next.person.face).not.toEqual(original.person.face)
  expect(next.person).toMatchObject({ skin: original.person.skin, hair: original.person.hair, posture: original.person.posture, seed: original.person.seed })
})

it('successive outfits differ as a whole and either top can go with either bottom', () => {
  const draw = vi.spyOn(Math, 'random').mockImplementation(createRng(7).next)
  const outfits = new Set<string>(), cuts = (who: Character) => catalog.places.map(({ name }) => who.clothes[name]?.piece)
  let previous = original
  try {
    for (let i = 0; i < 256; i++) {
      const next = randomize(previous, ['clothes'])
      expect(cuts(next)).not.toEqual(cuts(previous))
      outfits.add([next.clothes.top.piece, next.clothes.bottom.piece].join(' '))
      previous = next
    }
    expect(outfits).toEqual(new Set(['tshirt trousers', 'tshirt shorts', 'turtleneck trousers', 'turtleneck shorts']))
  } finally { draw.mockRestore() }
})

it('a repeated cut keeps the generated colour on a full roll and retries only a hair roll', () => {
  const before = createCharacter({ person: { seed: 7 } })
  const draw = vi.spyOn(crypto, 'getRandomValues').mockReturnValue(Uint32Array.of(7))
  try {
    expect(randomize(before, parts).person.hair).toEqual(before.person.hair)
    draw.mockClear()
    const repeated = randomize(before, ['hair']).person.hair
    expect(repeated.color).toBe(before.person.hair.color)
    expect(draw.mock.calls.length).toBeGreaterThan(1)
    expect(draw.mock.calls.length).toBeLessThanOrEqual(10)
    draw.mockReset().mockReturnValueOnce(Uint32Array.of(7)).mockReturnValue(Uint32Array.of(57))
    const { sex, age, skin } = before.person
    const hair = createCharacter({ person: { seed: 57, sex, age, skin } }).person.hair
    expect(hair.style).not.toBe(before.person.hair.style)
    expect(randomize(before, ['hair']).person.hair).toMatchObject({ color: hair.color, style: hair.style })
  } finally { draw.mockRestore() }
})
