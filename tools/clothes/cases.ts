import { createHash } from 'node:crypto'
import { createPerson, limits } from '../../src/person/person.ts'
import { BOOT, HIGH, LONG, LOW, SHORT, TRAINER } from '../../src/character/lists.ts'
import { createCharacter } from '../../src/character/character.ts'

const seeds = createHash('sha512').update('e25ddc3a62015b526d39c7ecc79ad385db6ce714').digest()
export const bodies = [
  ...Array.from({ length: 12 }, (_, i) => createPerson(seeds.readUInt32BE(4 * i))),
  ...[0, 1].flatMap((sex) => [0, 1].map((end) => {
    const { fat, muscle } = limits(30, sex)
    return createPerson(73 + 2 * sex + end, { sex, age: 30, height: sex ? 1.77 : 1.64, fat: fat[end], muscle: muscle[end] })
  })),
  createPerson(77, { sex: 0, height: 1.45 }), createPerson(78, { sex: 1, height: 2 }),
]

export const outfits = [false, true].flatMap((long) => [false, true].flatMap((short) =>
  ([undefined, LOW, HIGH] as const).flatMap((sock) => ([undefined, TRAINER, BOOT] as const).map((shoe) => ({ long, short, sock, shoe })))))
export function sample(body: number, outfit: number, printed = false) {
  const { long, short, sock, shoe } = outfits[outfit]
  return createCharacter({
    person: bodies[body],
    clothes: {
      top: { ...(long && { piece: LONG }), color: long ? '#136766' : '#ae462f', ...(printed && { pattern: long ? 'stripes' : 'blocks' }) },
      bottom: { ...(short && { piece: SHORT }), color: '#334260', ...(printed && { pattern: 'plaid' }) },
      ...(sock && { socks: { piece: sock, color: '#f1dfb6', ...(printed && { pattern: 'stripes' }) } }),
      shoes: { ...(shoe && { piece: shoe }), color: shoe === BOOT ? '#8e482b' : shoe ? '#c94d30' : '#41332b' },
    },
  })
}
