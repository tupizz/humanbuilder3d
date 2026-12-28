import { createPerson, type Person, type PersonPatch } from '../../person/person.ts'
import { fromQuery, toQuery } from '../../person/url.ts'

export interface PersonStore {
  get(): Person
  set(patch: PersonPatch): void
  /** a new seed: another person */
  shuffle(): void
  subscribe(listener: (person: Person) => void): () => void
}

/** The person shown on the page, kept in the address. */
export function createStore(): PersonStore {
  const extra = new URLSearchParams(location.search)
  let person = fromQuery(location.search, 7)
  const listeners = new Set<(person: Person) => void>()
  let pending = 0
  const publish = () => {
    for (const listener of listeners) listener(person)
    clearTimeout(pending)
    pending = window.setTimeout(() => {
      const query = new URLSearchParams(toQuery(person))
      for (const key of ['gl', 't', 'view', 'pose', 'az', 'focus', 'v', 'do', 'measure']) if (extra.has(key)) query.set(key, extra.get(key)!)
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
      // the seed moves on by a fixed step, so the same taps give the same people
      person = createPerson((Math.imul(person.seed, 1664525) + 1013904223) >>> 0)
      publish()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
