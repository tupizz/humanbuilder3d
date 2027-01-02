/**
 * Every garment and every move that a character may name. These two lists are the only place for a new one:
 * the types, the reader, the schema, the link and docs/character.md all come from them.
 */
import type { CurveFile } from '../motion/moves.ts'
import type { Range } from '../person/person.ts'

export const LONG = 'turtleneck', SHORT = 'shorts', LOW = 'ankle', HIGH = 'knee', TRAINER = 'sneakers', BOOT = 'boots'

/** Garments by the place of the body they take. One place has one garment, and a place without any takes none yet. */
export const PIECES = {
  top: { tshirt: 'A T-shirt.', [LONG]: 'A folded collar and long sleeves.' },
  over: {},
  bottom: { trousers: 'Long trousers.', [SHORT]: 'Shorts ending above the knee.' },
  socks: { [LOW]: 'Ankle socks.', [HIGH]: 'Socks ending below the knee.' },
  shoes: { shoes: 'Closed shoes.', [TRAINER]: 'Low lace-up sneakers.', [BOOT]: 'Lace-up boots.' },
} as const satisfies Record<string, Record<string, string>>

export const PATTERNS = ['stripes', 'plaid', 'blocks'] as const
export type PatternName = (typeof PATTERNS)[number]

/** Places that are never bare, because nothing is drawn under what lies there. */
export const COVERED = ['top', 'bottom', 'shoes'] as const

interface Option { range: Range; unit: string; about: string }
const SPEED = 'Left out, this person walks and runs at their own pace.'
/**
 * What a character can go on doing by themselves, wherever they are, with the options of each. `people.add` tells them to with `human.do`.
 * What needs something of the world, such as a place to point at, a thing to take or a flight of stairs, is only for `human.do`.
 * `data` names the files of src/motion/real/data that the move is made of, whose terms are in docs/SOURCES.md; moves.test.ts holds them to the engine.
 */
export const MOVES = {
  walk: { about: 'Walks ahead.', data: ['gait.json', 'steps.json'], options: { speed: { range: [0.2, 2.5], unit: 'm/s', about: SPEED } } },
  run: { about: 'Runs ahead.', data: ['gait.json', 'run.json', 'steps.json'], options: { speed: { range: [0.2, 7], unit: 'm/s', about: SPEED } } },
  wave: { about: 'Greets with one hand.', data: ['wave.json'], options: { width: { range: [0, 1], unit: '', about: 'From a small wave to a broad one.' } } },
  talk: { about: 'Gestures while speaking.', data: ['talk.json'], options: {} },
  crouch: { about: 'Goes down and stays there.', data: ['acts.json'], options: { depth: { range: [0, 1], unit: '', about: 'How far down. Left out, all the way.' } } },
} as const satisfies Record<string, { about: string; data: readonly CurveFile[]; options: Record<string, Option> }>

export type Place = keyof typeof PIECES
export type MoveName = keyof typeof MOVES
