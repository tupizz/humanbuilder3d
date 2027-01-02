import { afterEach, expect, it, vi } from 'vitest'
import { createCharacter, fromLink, personOf, toLink } from '../../character/character.ts'
import { withShape } from '../../human/fields.ts'
import { fromQuery, toQuery } from '../../person/url.ts'
import { wishOf } from '../person/feelings.ts'
import { createStore } from './store.ts'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

/** The page at an address, and that address as it is a second after the last change. */
function open(search: string) {
  vi.useFakeTimers()
  const place = { search }
  vi.stubGlobal('location', place)
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('history', { replaceState: (_: unknown, __: string, to: string) => (place.search = to) })
  return { store: createStore(), address: () => { vi.advanceTimersByTime(1000); return place.search } }
}
const ana = createCharacter({ name: 'Ana', person: { seed: 7, sex: 'female', height: 1.68 }, clothes: { top: { color: '#7a2e2e' } }, mood: { name: 'smile', strength: 0.6 }, move: { name: 'walk', speed: 1.1 } })

it('a character in the address is the one on the page, and stays whole through a change', () => {
  const { store, address } = open(`?${toLink(ana)}&view=face&lang=pt`)
  expect([store.get(), store.name, store.clothes, store.mood, store.move]).toEqual([personOf(ana), 'Ana', { shirt: '#7a2e2e', trousers: ana.clothes.bottom.color, shoes: '#35322f' }, ana.mood, ana.move])
  store.set({ age: 40 })
  store.feel({ name: 'laugh', strength: 1 })
  store.does(undefined)
  const after = address()
  expect(fromLink(after)).toEqual({ ...ana, person: { ...ana.person, age: 40 }, mood: { name: 'laugh', strength: 1 }, move: undefined })
  expect([...new URLSearchParams(after).keys()]).toEqual(['character', 'view', 'lang'])
  expect(wishOf(new URLSearchParams(after))).toEqual({ mood: 'laugh', amount: 1 })
  // the next one is somebody else, in clothes of their own
  store.shuffle()
  const other = fromLink(address())
  expect(other).toEqual(createCharacter({ person: store.get(), mood: { name: 'laugh' } }))
  expect([store.name, store.clothes]).toEqual([undefined, undefined])
})

it('an old address shows who it did, and becomes the link of the whole character with the first change', () => {
  const old = 's=12&sx=1&a=61&hr.style=crop&fc.nose=1&k.melanin=0.7', { store, address } = open(`?${old}&view=person&do=walk&mood=smile`)
  expect(store.get()).toEqual(fromQuery(old))
  store.set({ age: 62 })
  expect(fromLink(address())).toEqual(createCharacter({ person: { ...fromQuery(old), age: 62 }, mood: { name: 'smile' }, move: { name: 'walk' } }))
})

it('who came with values that no character may have is not turned into somebody else', () => {
  const old = 's=12&p.legs=4', { store, address } = open(`?${old}&mood=smile&force=0.5`)
  expect(store.get().proportions.legs).toBe(4)
  store.set({ age: 62 })
  const after = new URLSearchParams(address())
  expect(fromQuery(address())).toEqual(store.get())
  expect([after.get('mood'), after.get('force')]).toEqual(['smile', '0.5'])
  expect(toQuery(store.get())).toContain('p.legs=4')
})

it('a word in the address counts for more than the character in it, and stairs stay a word', () => {
  const { store, address } = open(`?${toLink(ana)}&mood=tired&do=up`)
  expect(store.mood).toEqual({ name: 'tired', strength: 1 })
  store.set({ age: 50 })
  expect(new URLSearchParams(address()).get('do')).toBe('up')
})

it('an address with a mistake stops, and says which', () => {
  expect(() => open(`?${toLink(ana).replace('tshirt', 'hoody')}`)).toThrow(/clothes\.top\.piece is "hoody"/)
})

it('an expression that came with the address is still there after another person and another age', () => {
  vi.useFakeTimers()
  const place = { search: '?view=face&s=77231&mood=laugh&force=0.8' }
  vi.stubGlobal('location', place)
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('history', { replaceState: (_: unknown, __: string, to: string) => (place.search = to) })
  const store = createStore()
  store.shuffle()
  store.set({ age: 62 })
  vi.advanceTimersByTime(1000)
  expect(fromLink(place.search).person.seed).toBe(store.get().seed)
  expect(wishOf(new URLSearchParams(place.search))).toEqual({ mood: 'laugh', amount: 0.8 })
})

it('keeps the cut, socks and prints of a demo link through a change of age', () => {
  const visitor = createCharacter({ person: { seed: 7 }, clothes: {
    top: { piece: 'turtleneck', pattern: 'stripes' }, bottom: { piece: 'shorts', pattern: 'plaid' },
    socks: { piece: 'knee' }, shoes: { piece: 'boots' },
  } })
  const { store, address } = open('?' + toLink(visitor))
  store.set({ age: 40 })
  expect(fromLink(address()).clothes).toEqual(visitor.clothes)
})

it('a character edited in the studio opens in the same studio on reload', () => {
  const { store, address } = open('?studio=1&view=face&s=4')
  store.set({ age: 42 })
  expect(new URLSearchParams(address()).get('studio')).toBe('1')
  expect(fromLink(address()).person.age).toBe(42)
})

it('one number of the face is moved, saved and opened again, on somebody of version 1 and of version 2', () => {
  const old = 's=12&sx=1&a=61&hr.style=crop&fc.nose=1', now = `${toLink(ana)}`
  for (const [search, before] of [[old, fromQuery(old)], [now, personOf(ana)]] as const) {
    const { store, address } = open(`?${search}&view=face`), calm = { ...withShape(before).traits!.face }
    store.shape({ face: { noseWidth: 1.2 } })
    expect(store.get().traits!.face).toEqual({ ...calm, noseWidth: 1.2 })
    const again = open(address()).store
    expect(again.get().traits!.face).toEqual({ ...calm, noseWidth: 1.2 })
    again.shape({ face: { jaw: -0.7 } })
    // nobody else came of it, and the numbers that were never drawn stay as the address had them
    expect({ ...again.get(), traits: undefined, face: {} }).toEqual({ ...personOf(createCharacter({ person: before })), traits: undefined, face: {} })
    again.set({ age: 40 })
    expect(again.get().traits!.face).toEqual({ ...calm, noseWidth: 1.2, jaw: -0.7 })
  }
})
