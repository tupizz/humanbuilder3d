import { createPerson, type Person, type PersonPatch } from '../../person/person.ts'
import { fromQuery, toQuery } from '../../person/url.ts'

export interface PersonStore {
  get(): Person
  set(patch: PersonPatch): void
  /** a new seed: another person */
  shuffle(): void
  /** who comes with the next shuffles */
  next(count: number): Person[]
  subscribe(listener: (person: Person) => void): () => void
}

/** who an address without a person shows; src/viewer/shell/first.webp is their picture, drawn by tools/first.ts */
const FIRST = 's=7&hr.style=brushed&hr.beard=none&hr.loss=none'

// the seed moves on by a fixed step, so the same taps give the same people
const after = ({ seed }: Person): Person => createPerson((Math.imul(seed, 1664525) + 1013904223) >>> 0)

/** Who an address shows. */
export function personAt(search: string): Person {
  const asked = new URLSearchParams(search)
  return fromQuery(asked.has('s') ? search : `${FIRST}&${asked}`)
}

/** The person shown on the page, kept in the address. */
export function createStore(): PersonStore {
  const extra = new URLSearchParams(location.search)
  let person = personAt(location.search)
  const listeners = new Set<(person: Person) => void>()
  let pending = 0
  const publish = () => {
    for (const listener of listeners) listener(person)
    clearTimeout(pending)
    pending = window.setTimeout(() => {
      const query = new URLSearchParams(toQuery(person))
      for (const key of ['gl', 't', 'view', 'pose', 'az', 'focus', 'v', 'do', 'mood', 'force', 'measure']) if (extra.has(key)) query.set(key, extra.get(key)!)
      const lang = new URLSearchParams(location.search).get('lang')
      if (lang) query.set('lang', lang)
      history.replaceState(null, '', `?${query}`)
    }, 250)
  }
  return {
    get: () => person,
    set(patch) {
      person = createPerson(person.seed, { ...person, ...patch, proportions: { ...person.proportions, ...patch.proportions }, skin: { ...person.skin, ...patch.skin } })
      publish()
    },
    shuffle() {
      person = after(person)
      publish()
    },
    next(count) {
      const people = [after(person)]
      while (people.length < count) people.push(after(people.at(-1)!))
      return people
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
