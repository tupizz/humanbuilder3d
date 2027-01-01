/** The cuts that affect the net, independent of the colors and of the body. */
import type { CharacterClothes } from '../character/character.ts'
import type { Person } from '../person/person.ts'
import { BOOT, HIGH, LONG, LOW, SHORT, TRAINER } from '../character/lists.ts'

export interface Style {
  long: boolean
  short: boolean
  sock: 'low' | 'high' | undefined
  shoe: 'plain' | 'trainer' | 'boot'
}

export function styleOf(pieces?: CharacterClothes): Style {
  return {
    long: pieces?.top.piece === LONG,
    short: pieces?.bottom.piece === SHORT,
    sock: pieces?.socks?.piece === HIGH ? 'high' : pieces?.socks?.piece === LOW ? 'low' : undefined,
    shoe: pieces?.shoes.piece === BOOT ? 'boot' : pieces?.shoes.piece === TRAINER ? 'trainer' : 'plain',
  }
}

/** Only the copy sent to the workshop carries a cut. Its fittings are cached by the complete order. */
export type Order = Person & { cut?: Style }
export function orderFor(person: Person, pieces?: CharacterClothes): Order {
  const cut = styleOf(pieces)
  return cut.long || cut.short || cut.sock || cut.shoe !== 'plain' ? { ...person, cut } : person
}
