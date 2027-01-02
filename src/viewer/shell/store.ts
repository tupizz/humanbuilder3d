import { clothesOf, createCharacter, fromLink, personOf, toLink, type CharacterMood, type CharacterMove } from '../../character/character.ts'
import { habitsIn } from '../../character/link.ts'
import { createPerson as newPerson, withShape } from '../../human/fields.ts'
import { createPerson, type Person, type PersonPatch } from '../../person/person.ts'
import type { TraitsPatch } from '../../person/traits.ts'
import { fromQuery, toQuery } from '../../person/url.ts'

type Colors = ReturnType<typeof clothesOf>
/** Who an address shows. Without `clothes` they wear the colors of their seed. */
export interface Shown { person: Person; name?: string; clothes?: Colors; mood?: CharacterMood; move?: CharacterMove }

export interface PersonStore extends Readonly<Omit<Shown, 'person'>> {
  get(): Person
  set(patch: PersonPatch): void
  /** single numbers of the face, the hair or one side; somebody of version 1 gets the others at rest */
  shape(patch: TraitsPatch): void
  /** a new seed: another person */
  shuffle(): void
  /** who comes with the next shuffles */
  next(count: number): Person[]
  /** what their face shows and what they go on doing, for the address; whoever draws them is not told */
  feel(mood: CharacterMood | undefined): void
  does(move: CharacterMove | undefined): void
  subscribe(listener: (person: Person) => void): () => void
}

/** who an address without a person shows; site/demo-first.webp is their picture, drawn by site/demo-first.ts */
const FIRST = 's=7&hr.style=brushed&hr.beard=none&hr.loss=none'
/** What stays in the address beside the character. */
const BESIDE = ['gl', 't', 'view', 'pose', 'az', 'focus', 'v', 'measure', 'studio']

// the seed moves on by a fixed step, so the same taps give the same people
const after = ({ seed }: Person): Person => newPerson({ seed: (Math.imul(seed, 1664525) + 1013904223) >>> 0 })

/** Who an address shows. It throws a `CharacterError` for a character with mistakes. */
export function shownAt(search: string): Shown {
  const asked = new URLSearchParams(search), habits = habitsIn(asked)
  if (!asked.has('character')) return { person: fromQuery(asked.has('s') ? search : `${FIRST}&${asked}`), ...habits }
  const character = fromLink(search), { name, mood, move } = character
  // a word in the address was written for this look at them, and counts for more
  return { person: personOf(character), name, clothes: clothesOf(character), mood, move, ...habits }
}

/** The person shown on the page, kept in the address. */
export function createStore(): PersonStore {
  const extra = new URLSearchParams(location.search)
  let shown = shownAt(location.search)
  const listeners = new Set<(person: Person) => void>()
  let pending = 0
  const link = (): string => {
    const { person, name, clothes, mood, move } = shown
    try {
      return toLink(createCharacter({ person, name, mood, move, ...(clothes && { clothes: {
        ...clothes.pieces,
        top: { ...clothes.pieces?.top, color: clothes.shirt },
        bottom: { ...clothes.pieces?.bottom, color: clothes.trousers },
        shoes: { ...clothes.pieces?.shoes, color: clothes.shoes },
      } }) }))
    } catch {
      // an old address may hold values that no character may have, and goes on as it was
      return String(new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(toQuery(person))), ...(mood && { mood: mood.name, force: String(mood.strength) }), ...(move && { do: move.name }) }))
    }
  }
  const keep = () => {
    clearTimeout(pending)
    pending = window.setTimeout(() => {
      const query = new URLSearchParams(link())
      for (const key of BESIDE) if (extra.has(key)) query.set(key, extra.get(key)!)
      // stairs and standing are for the tab of movement, and no character holds them
      if (extra.has('do') && !habitsIn(extra).move) query.set('do', extra.get('do')!)
      const lang = new URLSearchParams(location.search).get('lang')
      if (lang) query.set('lang', lang)
      history.replaceState(null, '', `?${query}`)
    }, 250)
  }
  const publish = (next: Shown) => {
    shown = next
    for (const listener of listeners) listener(shown.person)
    keep()
  }
  return {
    get: () => shown.person,
    get name() { return shown.name },
    get clothes() { return shown.clothes },
    get mood() { return shown.mood },
    get move() { return shown.move },
    set(patch) {
      const { person } = shown
      publish({ ...shown, person: createPerson(person.seed, { ...person, ...patch, proportions: { ...person.proportions, ...patch.proportions }, skin: { ...person.skin, ...patch.skin } }) })
    },
    shape(patch) { publish({ ...shown, person: withShape(shown.person, patch) }) },
    // somebody else has a name and clothes of their own; what the visitor chose to see goes on
    shuffle() { publish({ person: after(shown.person), mood: shown.mood, move: shown.move }) },
    next(count) {
      const people = [after(shown.person)]
      while (people.length < count) people.push(after(people.at(-1)!))
      return people
    },
    feel(mood) {
      shown = { ...shown, mood }
      keep()
    },
    does(move) {
      extra.delete('do')
      shown = { ...shown, move }
      keep()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
