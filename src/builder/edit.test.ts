import { expect, it, vi } from 'vitest'
import { createCharacter, fromLink, readCharacter, toLink, weigh, personOf, type Character } from '../index.ts'
import { MOVES, PIECES } from '../character/lists.ts'
import { createRng } from '../person/rng.ts'
import { catalog, editBody, historyOf, parts, randomize, rangeOf } from './edit.ts'

const original = createCharacter({
  name: 'Lua', person: { seed: 73, sex: 'female', age: 86, height: 1.41, hair: { loss: 'none' } },
  mood: { name: 'doubt', strength: 0.3 }, move: { name: 'walk', speed: 1.2 },
})
original.person.face = { mouth: -0.3 }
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
      const { skin, hair, origins, face, ...body } = next.person
      if (part !== 'body') expect(before.person).toMatchObject(body)
      if (part !== 'face') expect(before.person).toMatchObject({ skin, origins, ...(face && { face }) })
      if (part !== 'hair') expect(hair).toEqual(before.person.hair)
      else if (hair.style !== 'bald') expect(hair.loss).toBe('none')
      for (const key of ['clothes', 'mood', 'move'] as const) if (part !== key) expect(next[key]).toEqual(before[key])
    }
  }
  expect(randomize(original, ['move', 'mood']).person).toEqual(original.person)
  expect(randomize(original, parts).person.seed).not.toBe(original.person.seed)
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
