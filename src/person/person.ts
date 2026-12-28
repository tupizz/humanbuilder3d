import { female, male } from './anthropometry.ts'
import { growthShare } from './growth.ts'
import { createRng } from './rng.ts'

export const PROPORTION_KEYS = ['legs', 'arms', 'shoulders', 'hips', 'neck', 'hands', 'feet', 'head'] as const
export const SKIN_KEYS = ['melanin', 'blood', 'tan', 'freckles'] as const

export const ORIGIN_KEYS = ['europe', 'africa', 'americas', 'eastAsia', 'westAsia'] as const

export type Proportions = Record<(typeof PROPORTION_KEYS)[number], number>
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
  skin: Skin
  origins: Origins
  /** what was set by hand in the face, in standard deviations; absent names are zero */
  face: Record<string, number>
  /** what was asked for; the rest follows from the seed */
  hair: Record<string, string>
  eyes: Record<string, string>
}

export type PersonPatch = Partial<Omit<Person, 'proportions' | 'skin' | 'origins'>> & {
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

  const sex = clamp(partial.sex ?? (coin < 0.5 ? 0 : 1), 0, 1)
  const age = clamp(partial.age ?? Math.round(18 + 57 * ageDraw), ...limits(18, sex).age)
  const lim = limits(age, sex)
  const height = clamp(partial.height ?? round(mix(female.stature.mean + female.stature.sd * heightDraw, male.stature.mean + male.stature.sd * heightDraw, sex) * growthShare(age, sex), 3), ...lim.height)
  const older = clamp((age - 30) / 40, 0, 1)
  const fat = clamp(partial.fat ?? round(mix(0.31, 0.2, sex) + 0.06 * older + 0.065 * fatDraw, 3), ...lim.fat)
  const adultMuscle = mix(16.2, 19.8, sex) + mix(1.3, 1.8, sex) * muscleDraw - older * older * 1.2
  const muscle = clamp(partial.muscle ?? round(adultMuscle, 1), ...lim.muscle)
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
    skin: { ...skin, ...partial.skin },
    origins,
    face: { ...partial.face },
    hair: { ...partial.hair },
    eyes: { ...partial.eyes },
  }
}
