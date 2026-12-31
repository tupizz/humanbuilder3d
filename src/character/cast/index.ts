/** Eight characters who come with the library, in an entry of their own, so that whoever does not use them loads nothing of them. The files beside this one hold them, and are in the package too. */
import type { Character } from '../character.ts'
import alma from './alma.json' with { type: 'json' }
import clara from './clara.json' with { type: 'json' }
import dario from './dario.json' with { type: 'json' }
import hugo from './hugo.json' with { type: 'json' }
import iris from './iris.json' with { type: 'json' }
import lila from './lila.json' with { type: 'json' }
import nilo from './nilo.json' with { type: 'json' }
import oscar from './oscar.json' with { type: 'json' }

/** One of the eight, and a color for the page around them. */
export interface CastMember {
  /** Their name in small letters, as in the name of their file. */
  id: string
  character: Character
  /** A flat color for a card or a button of theirs, as `#rrggbb`. */
  color: string
  /** The color of text on it, dark or light. */
  text: string
}

const DARK = '#1b1a18', LIGHT = '#ffffff'
// a file of JSON is known to TypeScript only by its shape; cast.test.ts reads each of them as a character
const member = (id: string, character: unknown, color: string, text: string): CastMember => ({ id, character: character as Character, color, text })

/**
 * The eight, in an order that puts unlike people side by side.
 * @example for (const [i, { character }] of cast.entries()) await people.add(character, { at: [i - 3.5, 0, 0] })
 */
export const cast: readonly CastMember[] = [
  member('lila', lila, '#f5b52e', DARK),
  member('oscar', oscar, '#2a62ad', LIGHT),
  member('iris', iris, '#14635a', LIGHT),
  member('dario', dario, '#ee7a3c', DARK),
  member('alma', alma, '#a98fe0', DARK),
  member('hugo', hugo, '#a6c34a', DARK),
  member('clara', clara, '#b3264f', LIGHT),
  member('nilo', nilo, '#ead9b6', DARK),
]
