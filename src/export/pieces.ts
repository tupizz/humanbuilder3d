import { BOOT, HIGH, LONG, LOW, SHORT, TRAINER, type PIECES, type PatternName, type Place } from '../character/lists.ts'

/** A new name in the sheet must not silently export as an existing cut or a solid color. */
const fitted = {
  top: ['tshirt', LONG], bottom: ['trousers', SHORT], socks: [LOW, HIGH], shoes: ['shoes', TRAINER, BOOT],
} satisfies { [P in Place]?: (keyof (typeof PIECES)[P])[] }
export const glbPieces: ReadonlyMap<string, readonly string[]> = new Map(Object.entries(fitted))
export const glbPatterns = new Set<PatternName>(['stripes', 'plaid', 'blocks'])
