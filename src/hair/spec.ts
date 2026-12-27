// Person record -> what grows on this head. Every draw is from the seed; skin is never read.
import { createRng, type Rng } from '../person/rng.ts'
import type { Person } from '../person/person.ts'
import { SHADES, pigmentColor, type Rgb, type Shade } from './color.ts'

export const CURLS = ['straight', 'wavy', 'curly', 'coily'] as const
export const CUTS = ['bald', 'shaved', 'short', 'medium', 'long', 'tied', 'braids', 'locs'] as const
export const SHADE_NAMES = Object.keys(SHADES) as Shade[]
export const BEARDS = ['none', 'stubble', 'short', 'full', 'moustache', 'goatee'] as const

export type Curl = (typeof CURLS)[number]
export type Cut = (typeof CUTS)[number]
export type Beard = (typeof BEARDS)[number]

export interface HairSpec {
  curl: Curl
  cut: Cut
  shade: Shade
  beard: Beard
  color: Rgb
  white: Rgb
  /** share of hairs that are white */
  grey: number
  /** follicles per cm2 and fibre diameter in micrometres */
  density: number
  diameter: number
  /** helix or wave: radius and length of one turn, mm */
  radius: number
  pitch: number
  /** mm */
  top: number
  side: number
  /** where the sides start to shorten to skin, 0 none */
  fade: number
  /** x of the parting in mm, or null */
  parting: number | null
  fringe: boolean
  /** how far the front stands up, 0..1 */
  lift: number
  /** male pattern: how far the temples and the front went back, how bare the crown is; 0..1 */
  recession: number
  crown: number
  /** thinning over the whole top (female pattern), 0..1 */
  thinning: number
  male: boolean
  /** 0 a child, 1 an adult */
  adult: number
  age: number
  /** how thick and dark the brows are, around 1 */
  brow: number
  beardLength: number
}

function weighted<T extends string>(random: Rng, table: Record<T, number>): T {
  const entries = Object.entries(table) as [T, number][]
  let draw = random.next() * entries.reduce((s, [, w]) => s + w, 0)
  for (const [name, w] of entries) if ((draw -= w) <= 0) return name
  return entries[entries.length - 1][0]
}

const pick = <T extends string>(value: string | undefined, allowed: readonly T[], drawn: T): T =>
  allowed.includes(value as T) ? (value as T) : drawn

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/** Radius and turn length of each kind of hair, mm, by eye. */
const COIL: Record<Curl, [number, number]> = { straight: [0, 100], wavy: [4.5, 55], curly: [6, 24], coily: [1.9, 5.5] }

export function hairSpec(person: Person): HairSpec {
  const random = createRng(person.seed, 'hair.spec')
  const male = person.sex >= 0.5
  const age = person.age
  const wanted = person.hair

  const curl = pick(wanted.type, CURLS, weighted<Curl>(random, { straight: 0.3, wavy: 0.32, curly: 0.23, coily: 0.15 }))

  // Pattern loss: share of men and of women who show it by age (docs/SOURCES.md).
  const lossDraw = random.next()
  const depthDraw = random.next()
  const chance = male ? clamp01((age - 14) * 0.0165) : 0
  const loss = male && lossDraw < chance ? clamp01(0.15 + depthDraw * 0.6 + Math.max(0, age - 40) * 0.008) : 0
  const thinning = !male && age >= 18 && random.next() < clamp01(0.12 + (age - 25) * 0.0085) ? 0.15 + random.next() * 0.3 + Math.max(0, age - 45) * 0.01 : 0

  const older = clamp01((age - 40) / 35)
  const cuts: Record<string, number> = male
    ? { shaved: 0.1 + 0.15 * loss, short: 0.66, medium: 0.11, long: 0.04, tied: 0.02, braids: curl === 'coily' ? 0.06 : 0, locs: curl === 'coily' ? 0.05 : 0, bald: loss > 0.75 ? 0.5 : 0 }
    : { shaved: 0.015, short: 0.07 + 0.3 * older, medium: 0.27, long: 0.48 - 0.3 * older, tied: 0.17, braids: curl === 'coily' ? 0.14 : 0.01, locs: curl === 'coily' ? 0.05 : 0 }
  const cut = pick(wanted.length, CUTS, weighted(random, cuts) as Cut)

  const shadeDraw = weighted<Shade>(random, { black: 0.42, darkbrown: 0.3, brown: 0.15, lightbrown: 0.07, blond: 0.04, red: 0.02, grey: 0 })
  const shade = pick(wanted.colour, SHADE_NAMES, shadeDraw)
  // Greying (Panhard et al. 2012): more people and more of each head with the years, men a little earlier.
  const greyHas = random.next() < clamp01((age - 25 + (male ? 3 : 0)) / 45)
  const greyShare = greyHas ? clamp01((age - 30) / 50) ** 1.3 * (0.35 + random.next() * 1.1) : 0
  const grey = shade === 'grey' ? 0.85 : clamp01(greyShare)
  const [eu, pheo] = SHADES[shade === 'grey' ? 'darkbrown' : shade]
  const jitter = Math.exp(random.normal() * 0.15)

  const [radius, pitch] = COIL[curl]
  const coil = Math.exp(random.normal() * 0.12)
  const coily = curl === 'coily'
  let top = 0, side = 0, fade = 0, parting: number | null = null, fringe = false, lift = 0
  const a = random.next(), b = random.next(), c = random.next()
  if (cut === 'shaved') (top = 0.5 + a * 2), (side = top)
  if (cut === 'short') {
    if (male) {
      top = coily ? 8 + a * 22 : 22 + a * 35
      side = coily ? top * 0.5 : 8 + b * 8
      fade = c < 0.7 ? 0.35 + b * 0.5 : 0
      lift = coily ? 0 : a * 0.8
      fringe = !coily && c > 0.75
    } else {
      top = coily ? 18 + a * 25 : 70 + a * 60
      side = coily ? top * 0.85 : top * 0.7
      parting = coily ? null : (b < 0.5 ? -1 : 1) * 28
      fringe = !coily && c > 0.5
    }
  }
  if (cut === 'medium') {
    top = coily ? 70 + a * 60 : male ? 90 + a * 50 : 200 + a * 80
    side = top
    parting = coily ? null : b < 0.4 ? 0 : (c < 0.5 ? -1 : 1) * 30
  }
  if (cut === 'long') {
    top = coily ? 150 + a * 80 : 290 + a * 160
    side = top
    parting = b < 0.45 ? 0 : (c < 0.5 ? -1 : 1) * (22 + a * 16)
  }
  if (cut === 'tied') {
    top = coily ? 130 : 280 + a * 120
    side = top
  }
  if (cut === 'braids' || cut === 'locs') {
    top = male ? 60 + a * 120 : 200 + a * 220
    side = top
    parting = b < 0.6 ? 0 : (c < 0.5 ? -1 : 1) * 30
  }

  const beardDraw = weighted<Beard>(random, { none: 0.45, stubble: 0.25, short: 0.14, full: 0.08, moustache: 0.03, goatee: 0.05 })
  const beard = male && age >= 18 ? pick(wanted.beard, BEARDS, beardDraw) : 'none'
  const beardLength = { none: 0, stubble: 0.8, short: 6, full: 22, moustache: 9, goatee: 9 }[beard]

  return {
    curl, cut, shade, beard,
    color: pigmentColor(eu * jitter, pheo * jitter),
    white: pigmentColor(...SHADES.grey).map((c) => c * 0.62) as Rgb,
    grey,
    // Hairs per cm2 and diameter of Brazilians of 18 to 35 (Loussouarn et al. 2016); the fall with age is a guess.
    density: (coily ? 194 : 231) * (1 - 0.0025 * Math.max(0, age - 35)) * (0.9 + random.next() * 0.2),
    diameter: 69 + random.next() * 16 - (age > 60 ? 7 : 0),
    radius: radius * coil,
    pitch: pitch * coil,
    top, side, fade, parting, fringe, lift,
    recession: male ? clamp01(loss * 1.2 + clamp01((age - 25) / 100) * 0.3) : 0,
    crown: cut === 'bald' ? 1 : loss > 0.35 ? clamp01((loss - 0.35) * 1.8) : 0,
    thinning,
    male,
    adult: clamp01((age - 8) / 10),
    age,
    brow: (male ? 1.12 : 0.9) * Math.exp(random.normal() * 0.18),
    beardLength,
  }
}
