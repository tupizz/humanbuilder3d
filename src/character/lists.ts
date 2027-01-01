/**
 * Every garment and every move that a character may name. These two lists are the only place for a new one:
 * the types, the reader, the schema, the link and docs/character.md all come from them.
 */
import type { CurveFile } from '../motion/moves.ts'
import type { Person, Range } from '../person/person.ts'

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
// Full-length portraits, in multiples of stature. The width covers a turn through 360 degrees.
// The preview follows the latest center of mass while the feet can be as much as one tick behind.
export const standing = { x: 0, y: 0.535, z: 0, tall: 1.24, wide: 0.62 }
type Reach = (move: { name: string; speed?: number; width?: number }, person: Person) => typeof standing
const SPEED = 'Left out, this person walks and runs at their own pace.'
/**
 * What a character can go on doing by themselves, wherever they are, with the options of each. `people.add` tells them to with `human.do`.
 * What needs something of the world, such as a place to point at, a thing to take or a flight of stairs, is only for `human.do`.
 * `data` names the files of src/motion/real/data that the move is made of, whose terms are in docs/SOURCES.md; moves.test.ts holds them to the engine.
 */
export const MOVES = {
  walk: {
    reach: () => ({ ...standing, wide: 0.82 }),
    about: 'Walks ahead.', data: ['gait.json', 'steps.json'], options: { speed: { range: [0.2, 2.5], unit: 'm/s', about: SPEED } },
  },
  run: {
    reach: ({ speed = 2.5 }) => {
      const stride = Math.max(0, Math.min(1, (speed - 2.5) / 3.5))
      return { ...standing, wide: 0.82 + 0.5 * stride, tall: 1.24 + 0.05 * stride }
    },
    about: 'Runs ahead.', data: ['gait.json', 'run.json', 'steps.json'], options: { speed: { range: [0.2, 7], unit: 'm/s', about: SPEED } },
  },
  wave: {
    // Halfway to the middle of a right-hand wave. Long arms still need room at the top.
    reach: ({ width = 1 }, { proportions: { arms, hands, shoulders } }) => ({
      x: -0.06, y: 0.583, z: 0.07, tall: 1.295,
      wide: 0.66 + 0.18 * width + 0.04 * Math.max(0, arms, hands, shoulders),
    }),
    about: 'Greets with one hand.', data: ['wave.json'], options: { width: { range: [0, 1], unit: '', about: 'From a small wave to a broad one.' } },
  },
  talk: {
    reach: () => ({ ...standing, wide: 0.95 }),
    about: 'Gestures while speaking.', data: ['talk.json'], options: {},
  },
  crouch: {
    reach: () => ({ ...standing, wide: 0.67 }),
    about: 'Goes down and stays there.', data: ['acts.json'], options: { depth: { range: [0, 1], unit: '', about: 'How far down. Left out, all the way.' } },
  },
} as const satisfies Record<string, { reach: Reach; about: string; data: readonly CurveFile[]; options: Record<string, Option> }>

export type Place = keyof typeof PIECES
export type MoveName = keyof typeof MOVES
