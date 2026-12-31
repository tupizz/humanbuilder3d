/**
 * Every garment and every move that a character may name. These two lists are the only place for a new one:
 * the types, the reader, the schema, the link and docs/character.md all come from them.
 */
import type { Range } from '../person/person.ts'

/** Garments by the place of the body they take. One place has one garment, and a place without any takes none yet. */
export const PIECES = {
  top: { tshirt: 'A T-shirt.' },
  over: {},
  bottom: { trousers: 'Long trousers.' },
  socks: {},
  shoes: { shoes: 'Closed shoes.' },
} as const satisfies Record<string, Record<string, string>>

/** Places that are never bare, because nothing is drawn under what lies there. */
export const COVERED = ['top', 'bottom', 'shoes'] as const

interface Option { range: Range; unit: string; about: string }
const SPEED = 'Left out, this person walks and runs at their own pace.'
/** What a character can go on doing by themselves, with the options of each. `people.add` tells them to with `human.do`. */
export const MOVES = {
  walk: { about: 'Walks ahead.', options: { speed: { range: [0.2, 2.5], unit: 'm/s', about: SPEED } } },
  run: { about: 'Runs ahead.', options: { speed: { range: [0.2, 7], unit: 'm/s', about: SPEED } } },
  crouch: { about: 'Goes down and stays there.', options: { depth: { range: [0, 1], unit: '', about: 'How far down. Left out, all the way.' } } },
} as const satisfies Record<string, { about: string; options: Record<string, Option> }>

export type Place = keyof typeof PIECES
export type MoveName = keyof typeof MOVES
