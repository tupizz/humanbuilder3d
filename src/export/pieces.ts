import type { PIECES, Place } from '../character/lists.ts'

/** The GLB mesh has one cut per slot, independent of the order in the catalog. */
const fitted = { top: 'tshirt', bottom: 'trousers', shoes: 'shoes' } satisfies { [P in Place]?: keyof (typeof PIECES)[P] }
export const glbPieces: ReadonlyMap<string, string> = new Map(Object.entries(fitted))
