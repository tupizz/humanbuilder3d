/**
 * Who stands on the start: the eight characters of the library, and which of them opens the page.
 * site/media.ts draws their pictures, so run `node site/media.ts cast people reel` when one of them or FIRST changes.
 */
import { createCharacter, toLink, type Character, type Person } from '../../src/index.ts'
import { cast } from '../../src/character/cast/index.ts'

export { cast as CAST, type CastMember } from '../../src/character/cast/index.ts'
export const FIRST = cast.find(({ id }) => id === 'iris')!
/** What the sliders can say about somebody. Whoever has said nothing is as in their file. */
export type Said = Partial<Record<'height' | 'weight' | 'age', number>>

/** Where the demo shows them, with the body they have now. */
export const linkOf = (character: Character, lang: 'en' | 'pt', person?: Person) => `/demo?${toLink(person ? createCharacter({ ...character, person }) : character)}&lang=${lang}`
