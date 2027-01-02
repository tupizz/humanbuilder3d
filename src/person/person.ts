import { female, male } from './anthropometry.ts'
import { growthShare } from './growth.ts'
import { createRng } from './rng.ts'
import type { Traits } from './traits.ts'

export const PROPORTION_KEYS = ['legs', 'arms', 'shoulders', 'hips', 'neck', 'hands', 'feet', 'head'] as const
export const SKIN_KEYS = ['melanin', 'blood', 'tan', 'freckles'] as const
export const POSTURE_KEYS = ['back', 'pelvis', 'head'] as const
export const ORIGIN_KEYS = ['europe', 'africa', 'americas', 'eastAsia', 'westAsia'] as const

export type Proportions = Record<(typeof PROPORTION_KEYS)[number], number>
export type Posture = Record<(typeof POSTURE_KEYS)[number], number>
export type Skin = Record<(typeof SKIN_KEYS)[number], number>
/** Where the ancestors lived before 1500, as weights; only their proportion counts. */
export type Origins = Record<(typeof ORIGIN_KEYS)[number], number>

/** The one plain object that describes a person. Weight follows from it. */
export interface Person {
  seed: number
  /** 0 female, 1 male, continuous */
  sex: number
  age: number
  /** barefoot stature, meters */
  height: number
  /** fat share of body mass */
  fat: number
  /** fat-free mass index, kg/m2 */
  muscle: number
  /** 0 hips and thighs, 1 belly */
  fatPattern: number
  /** standard deviations */
  proportions: Proportions
  /** standard deviations from people of the same age: a rounder upper back, a pelvis tipped forward, a head carried ahead */
  posture: Posture
  skin: Skin
  origins: Origins
  /** what a file of version 1 holds of the face: kept with the person and never drawn. What is drawn stands in `traits`. */
  face: Record<string, number>
  /** what was asked for; the rest follows from the seed */
  hair: Record<string, string>
  eyes: Record<string, string>
  /** face, hair and the two sides of the face by name; absent on everybody of version 1, who is drawn without */
  traits?: Traits
}

export type PersonPatch = Partial<Omit<Person, 'proportions' | 'posture' | 'skin' | 'origins'>> & {
  posture?: Partial<Posture>
  proportions?: Partial<Proportions>
  skin?: Partial<Skin>
  /** given at all, it replaces the whole blend: names left out weigh nothing */
  origins?: Partial<Origins>
}

export type Range = readonly [number, number]

export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits

/** The bodies the learned model knows. */
export function limits(age: number, sex: number): { height: Range; fat: Range; muscle: Range; age: Range; shoulders: Range } {
  const g = growthShare(age, sex)
  return {
    age: [18, 90],
    height: [round(mix(1.4, 1.5, sex) * g, 3), round(mix(1.92, 2.08, sex) * g, 3)],
    fat: [mix(0.16, 0.08, sex), mix(0.48, 0.42, sex)],
    muscle: [mix(14, 17, sex), mix(19.5, 24, sex)],
    shoulders: [-1.5, 1.5],
  }
}

export function weightOf(p: Pick<Person, 'muscle' | 'height' | 'fat'>): number {
  return (p.muscle * p.height ** 2) / (1 - p.fat)
}

// Average shares in Brazil: 60, 27 and 13 per cent (Nunes et al. 2025, docs/SOURCES.md). The two parts of Asia are our own guess, taken out of the 60.
const brazil: Origins = { europe: 0.55, africa: 0.27, americas: 0.13, eastAsia: 0.015, westAsia: 0.035 }

/** Everybody is a blend: some of nearly one origin, most of two or three. */
function blendOf(seed: number): Origins {
  const rng = createRng(seed, 'person.origins')
  const raw = ORIGIN_KEYS.map((k) => (-Math.log(1 - rng.next())) ** 1.6 * brazil[k]), sum = raw.reduce((a, b) => a + b)
  return Object.fromEntries(ORIGIN_KEYS.map((k, i) => [k, round(raw[i] / sum, 2)])) as Origins
}

const lnRise = Math.log(30 / 25)
/** Shares over 25 and over 30 kg/m2, in standard deviations from the middle, by age: PNS 2019, table 8168. Women, then men. */
const STREET = { ages: [21, 32, 50, 70], over25: [[0.21, -0.176, -0.616, -0.393], [0.653, -0.21, -0.443, -0.34]], over30: [[1.103, 0.586, 0.305, 0.598], [1.412, 0.867, 0.519, 0.8]] }

/** The body mass index of somebody `z` standard deviations from the middle of the people of Brazil of this age. */
function streetBmi(z: number, age: number, sex: number): number {
  let i = 1
  while (i < 3 && STREET.ages[i] < age) i++
  const t = clamp((age - STREET.ages[i - 1]) / (STREET.ages[i] - STREET.ages[i - 1]), 0, 1), at = (rows: number[][]) => mix(mix(rows[0][i - 1], rows[0][i], t), mix(rows[1][i - 1], rows[1][i], t), sex)
  const low = at(STREET.over25), high = at(STREET.over30)
  // under 25 the line goes on to the 2 % who weigh too little
  return z > low ? 25 * Math.exp((lnRise * (z - low)) / (high - low)) : 25 * Math.exp((Math.log(18.5 / 25) * (low - z)) / (low + 2.05))
}

/** Fills everything not given with values that go together. The same seed and patch always give the same person. */
export function createPerson(seed: number, partial: PersonPatch = {}): Person {
  const rng = createRng(seed, 'person')
  const n = () => clamp(rng.normal(), -2.2, 2.2)
  const coin = rng.next()
  const ageDraw = rng.next()
  const heightDraw = n()
  const fatDraw = n()
  const muscleDraw = n()
  const patternDraw = n()
  const proportions = Object.fromEntries(PROPORTION_KEYS.map((k) => [k, round(clamp(n() * 0.8, -2.5, 2.5), 2)])) as Proportions
  const skin: Skin = { melanin: round(rng.next(), 2), blood: round(rng.range(0.3, 0.7), 2), tan: round(rng.next() * 0.5, 2), freckles: round(rng.next() ** 4, 2) }

  const given = partial.origins, origins = given ? (Object.fromEntries(ORIGIN_KEYS.map((k) => [k, given[k] ?? 0])) as Origins) : blendOf(seed)
  // The tone leans on the origins, and one blend still gives light and dark people; the draw above keeps its place.
  const all = ORIGIN_KEYS.reduce((sum, k) => sum + origins[k], 0) || 1
  const lean = (0.14 * origins.europe + 0.86 * origins.africa + 0.48 * origins.americas + 0.26 * origins.eastAsia + 0.34 * origins.westAsia) / all, draw = clamp(skin.melanin, 0.005, 0.995)
  skin.melanin = round(1 / (1 + ((1 - lean) / lean) * ((1 - draw) / draw) ** 0.8), 2)

  // from a draw of its own, so that everything else about this person stays as it was
  const stand = createRng(seed, 'posture')
  const posture = Object.fromEntries(POSTURE_KEYS.map((k) => [k, round(clamp(stand.normal(), -1.8, 1.8), 2)])) as Posture

  const sex = clamp(partial.sex ?? (coin < 0.5 ? 0 : 1), 0, 1)
  const age = clamp(partial.age ?? Math.round(18 + 57 * ageDraw), ...limits(18, sex).age)
  const lim = limits(age, sex)
  const height = clamp(partial.height ?? round(mix(female.stature.mean + female.stature.sd * heightDraw, male.stature.mean + male.stature.sd * heightDraw, sex) * growthShare(age, sex), 3), ...lim.height)
  const older = clamp((age - 30) / 40, 0, 1)
  // who comes without a share of fat weighs what people of the street weigh: the two draws say how much, and what is left of them how much of it is fat
  const street = streetBmi(0.76 * fatDraw + 0.65 * muscleDraw, age, sex), streetFat = mix(0.31 + 0.0128 * (street - 23.5), 0.2 + 0.0126 * (street - 24.7), sex) + 0.06 * older + 0.042 * (0.65 * fatDraw - 0.76 * muscleDraw)
  const fat = clamp(partial.fat ?? round(streetFat, 3), ...lim.fat)
  // after 70 muscle goes faster and the share of fat stays, so people get lighter
  const lost = Math.max(0, age - 70) * mix(0.07, 0.11, sex), usual = mix(16.2, 19.8, sex) + mix(1.3, 1.8, sex) * muscleDraw - older * older * 1.2
  const muscle = clamp(partial.muscle ?? round((partial.fat === undefined ? street * (1 - fat) : usual) - lost, 1), ...lim.muscle)
  const fatPattern = clamp(partial.fatPattern ?? round(mix(0.25, 0.75, sex) + 0.15 * patternDraw, 2), 0, 1)

  return {
    seed: seed >>> 0,
    sex,
    age,
    height,
    fat,
    muscle,
    fatPattern,
    proportions: { ...proportions, ...partial.proportions, shoulders: clamp(partial.proportions?.shoulders ?? proportions.shoulders, ...lim.shoulders) },
    posture: { ...posture, ...partial.posture },
    skin: { ...skin, ...partial.skin },
    origins,
    face: { ...partial.face },
    hair: { ...partial.hair },
    eyes: { ...partial.eyes },
    ...(partial.traits && { traits: structuredClone(partial.traits) }),
  }
}
