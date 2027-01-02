/** What a developer may say about a person, with its range and unit: the checks, `describe()` and the documentation all read this. */
import { BEARDS, CURLS, CUTS, hairSpec, LOSS_NAMES, SHADE_NAMES } from '../hair/spec.ts'
import { READY, STYLE_NAMES, type StyleName } from '../hair/styles.ts'
import { clamp, createPerson as fill, limits, ORIGIN_KEYS, PROPORTION_KEYS, SKIN_KEYS, weightOf, type Origins, type Person, type Proportions, type Range, type Skin } from '../person/person.ts'
import { weightRange, withSex, withWeight } from '../person/range.ts'
import { drawTraits, FACE_TRAITS, HAIR_TRAITS, restTraits, SIDE_TRAITS, traitRange, withTraits, type FaceTrait, type SideTrait, type Traits, type TraitsPatch } from '../person/traits.ts'

/** Outside, the names are spelled as in America; the record of a person still has them as `src/hair/spec.ts` does. */
const SPELLED = { grey: 'gray', moustache: 'mustache' } as const
type Spelled<Name extends string> = Exclude<Name, keyof typeof SPELLED> | (Name extends keyof typeof SPELLED ? (typeof SPELLED)[Name] : never)
type Color = Spelled<(typeof SHADE_NAMES)[number]>
type Beard = Spelled<(typeof BEARDS)[number]>
const out = <Name extends string>(name: Name) => (SPELLED[name as keyof typeof SPELLED] ?? name) as Spelled<Name>, back = (name: string) => Object.entries(SPELLED).find(([, ours]) => ours === name)?.[0] ?? name
const COLORS = SHADE_NAMES.map(out), BEARD_NAMES = BEARDS.map(out)
/** @internal The names outside to those of the record, and back. */
export const hairNamed = ({ color, beard, ...hair }: HairOptions): Record<string, string> => ({ ...(hair as Record<string, string>), ...(color && { colour: back(color) }), ...(beard && { beard: back(beard) }) })
/** @internal */
export const hairTold = ({ colour, beard, ...hair }: Record<string, string>): HairOptions => ({ ...hair, ...(colour && { color: out(colour) as Color }), ...(beard && { beard: out(beard) as Beard }) })

export interface HairOptions {
  /** how the hair grows */
  type?: (typeof CURLS)[number]
  /** a cut by name; docs/parameters.md lists them. It decides the length. */
  style?: StyleName
  /** used when no `style` is given */
  length?: (typeof CUTS)[number]
  /** as it is now; `'gray'` is a head of gray hair */
  color?: Color
  /** men only */
  beard?: Beard
  /** How much hair is lost: bare temples, a thin crown as well, or only the ring at the sides left. Women thin evenly over the top. Left out, the seed draws it by age. */
  loss?: (typeof LOSS_NAMES)[number]
  /** Side and place of the parting, in cuts that have one: -1 is as far to the right of the person as the cut goes, 1 as far to the left. */
  part?: number
  /** Where the parting runs to, from -1 (slanting over the head) to 1 (straight back on its own side). */
  partAngle?: number
  /** how wide the waves, curls or coils are, -1 to 1 */
  waveSize?: number
  /** how closely waves and curls follow each other, -1 to 1 */
  waveRate?: number
  /** how full the hair is on top, -1 to 1 */
  volumeTop?: number
  /** how full it is at the sides, -1 to 1 */
  volumeSides?: number
  /** how full it is at the back, -1 to 1 */
  volumeBack?: number
  /** From -1, light hair that stands off the head, to 1, heavy hair that hangs close. */
  fall?: number
  /** how much shorter some groups of locks are than others, 0 to 1 */
  layering?: number
  /** From -1, locks that end bluntly, to 1, locks that run to a point. */
  taper?: number
  /** how uneven the ends are, 0 to 1 */
  tips?: number
  /** From -1, loose hair, to 1, locks that hold together in groups. */
  clumps?: number
}

export interface PersonOptions {
  /** Any whole number from 0 to 4294967295. Everything you leave out is drawn from it, and the same options always give the same person. */
  seed?: number
  /** `'female'`, `'male'`, or anything from 0 (female) to 1 (male) */
  sex?: 'female' | 'male' | number
  /** years, 18 to 90 */
  age?: number
  /** barefoot, in meters: 1.40 to 1.92 for women, 1.50 to 2.08 for men */
  height?: number
  /** kilograms. The range follows from the height; the error names it. */
  weight?: number
  /** share of the weight that is fat: 0.16 to 0.48 for women, 0.08 to 0.42 for men */
  fat?: number
  /** fat-free mass index in kg/m2: 14 to 19.5 for women, 17 to 24 for men */
  muscle?: number
  /** where the fat goes, from 0 (hips and thighs) to 1 (belly) */
  fatPattern?: number
  /** standard deviations from the usual proportion, -2.5 to 2.5; shoulders -1.5 to 1.5 */
  proportions?: Partial<Proportions>
  /** `melanin` is how dark, from 0 to 1; `blood`, `tan` and `freckles` also go from 0 to 1, and freckles are not drawn yet */
  skin?: Partial<Skin>
  /** weights of the blend of face shapes. Given at all, it replaces the whole blend; only the proportion between the numbers counts. */
  origins?: Partial<Origins>
  /** single features of the face in standard deviations, -2.5 to 2.5; 0 is as the rest of the face has it */
  face?: Partial<Record<FaceTrait, number>>
  /** one side of the face against the other, -1 to 1: 1 lifts the left side of the person most, 0 is even */
  sides?: Partial<Record<SideTrait, number>>
  hair?: HairOptions
}

/** One option of a person, as `describe` tells it. */
export interface Field { name: string; about: string; unit?: string; female?: Range; male?: Range; values?: readonly string[] }

/** What each number of face, hair and the two sides does, for the checks and the documentation. */
const SHAPED: { [Group in keyof Traits]: Record<Exclude<keyof Traits[Group], 'draw'>, string> } = {
  face: {
    width: 'Width of the face at the cheekbones.', jaw: 'Width of the jaw at its corners.', cheeks: 'How far the cheekbones stand out.', forehead: 'How far the forehead stands out.',
    noseWidth: 'Width of the nose at the nostrils.', noseProfile: 'How far the whole nose stands out.', eyes: 'How wide the eyes are open.', mouth: 'Width of the mouth.',
    brows: 'Height of the eyebrows.', browArch: 'How high the eyebrows arch.', eyeSpacing: 'Distance between the eyes.', noseBridge: 'How high the bridge of the nose is.',
    noseTip: 'How far the tip of the nose turns up.', lips: 'How full the lips are.', chin: 'How far the chin stands out.',
  },
  hair: {
    part: 'Side and place of the parting, in cuts that have one: -1 right, 1 left of the person.', partAngle: 'Where the parting runs to: -1 slanting over the head, 1 straight back.',
    waveSize: 'How wide waves, curls and coils are.', waveRate: 'How closely waves and curls follow each other.',
    volumeTop: 'How full the hair is on top.', volumeSides: 'How full it is at the sides.', volumeBack: 'How full it is at the back.',
    fall: 'From light hair that stands off to heavy hair that hangs close.', layering: 'How much shorter some groups of locks are than others.',
    taper: 'From locks that end bluntly to locks that run to a point.', tips: 'How uneven the ends are.', clumps: 'How much neighboring locks hold together.',
  },
  sides: { brows: 'Which eyebrow sits higher: 1 the left one of the person.', lids: 'Which eye is open wider.', smile: 'Which corner of the mouth smiles first and more.' },
}
const shaped = <Group extends keyof Traits>(group: Group, names: readonly string[]) => names.map((name): Field => { const range = traitRange(group, name); return { name: `${group}.${name}`, about: (SHAPED[group] as Record<string, string>)[name], ...(group === 'face' && { unit: 'standard deviations' }), female: range, male: range } })

const HAIR = { type: CURLS, style: STYLE_NAMES, length: CUTS, color: COLORS, beard: BEARD_NAMES, loss: LOSS_NAMES } as const
const SEEDS: Range = [0, 0xffffffff], SHARE: Range = [0, 1]
const women = limits(30, 0), men = limits(30, 1)

const FIELDS: Field[] = [
  { name: 'seed', about: 'Everything left out is drawn from it.', unit: 'whole number', female: SEEDS, male: SEEDS },
  { name: 'sex', about: "'female', 'male', or a number between: 0 is female, 1 is male.", female: SHARE, male: SHARE },
  { name: 'age', about: 'Age. Adults only.', unit: 'years', female: women.age, male: men.age },
  { name: 'height', about: 'Barefoot height.', unit: 'm', female: women.height, male: men.height },
  { name: 'weight', about: 'Weight. Fat and muscle follow from it; give two of weight, fat and muscle at most.', unit: 'kg, range from the height' },
  { name: 'fat', about: 'Share of the weight that is fat.', unit: 'share', female: women.fat, male: men.fat },
  { name: 'muscle', about: 'Fat-free mass index.', unit: 'kg/m2', female: women.muscle, male: men.muscle },
  { name: 'fatPattern', about: 'Where the fat goes: 0 hips and thighs, 1 belly.', female: SHARE, male: SHARE },
  ...PROPORTION_KEYS.map((key): Field => { const range: Range = key === 'shoulders' ? women.shoulders : [-2.5, 2.5]; return { name: `proportions.${key}`, about: `Larger or smaller ${key} than people of this size usually have.`, unit: 'standard deviations', female: range, male: range } }),
  { name: 'skin.melanin', about: 'How dark the skin is.', female: SHARE, male: SHARE },
  { name: 'skin.blood', about: 'How red it is.', female: SHARE, male: SHARE },
  { name: 'skin.tan', about: 'How much sun it had.', female: SHARE, male: SHARE },
  { name: 'skin.freckles', about: 'Kept with the person, but not drawn yet.', female: SHARE, male: SHARE },
  ...ORIGIN_KEYS.map((key): Field => ({ name: `origins.${key}`, about: 'Weight of this group in the blend of face shapes.', unit: '0 or more' })),
  { name: 'hair.type', about: 'How the hair grows.', values: CURLS },
  { name: 'hair.style', about: 'A cut by name.', values: STYLE_NAMES },
  { name: 'hair.length', about: 'A length, when no style is given.', values: CUTS },
  { name: 'hair.color', about: 'Color of the hair.', values: COLORS },
  { name: 'hair.beard', about: 'Beard, men only.', values: BEARD_NAMES },
  { name: 'hair.loss', about: 'How much hair is lost. Women thin evenly over the top.', values: LOSS_NAMES },
  ...shaped('hair', HAIR_TRAITS), ...shaped('face', FACE_TRAITS), ...shaped('sides', SIDE_TRAITS),
]

/** Every option of a person with its range, as plain data. `finishedStyles` are the cuts that look right today; the others can be asked for and are still rough. */
export const describe = (): { person: Field[]; finishedStyles: string[] } => structuredClone({ person: FIELDS, finishedStyles: [...READY] })

/** @internal Whether this is the whole record of somebody, and not options. */
export const isPerson = (who: object): who is Person => 'proportions' in who && 'origins' in who && 'eyes' in who && 'face' in who

const list = (names: readonly string[]) => names.map((n) => `'${n}'`).join(', ')
const show = (v: number) => String(Math.round(v * 1000) / 1000)

function known(given: object, names: readonly string[], where: string): void {
  if (typeof given !== 'object' || given === null || Array.isArray(given)) throw new TypeError(`${where} must be an object, for example { ${names[0]}: ... }.`)
  for (const key of Object.keys(given)) if (!names.includes(key)) throw new TypeError(`${where} has no "${key}". It takes ${names.join(', ')}.`)
}

function inside(name: string, value: number | undefined, [least, most]: Range, hint = ''): void {
  if (value === undefined) return
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${name} must be a number, not ${JSON.stringify(value) ?? String(value)}.`)
  // what the ranges themselves round away is not worth an error
  if (value < least - 1e-6 || value > most + 1e-6) throw new RangeError(`${name} is ${show(value)}, outside ${show(least)} to ${show(most)}.${hint}`)
}

const THREE_GIVEN = 'Give two of weight, fat and muscle, not all three: the third follows from them.'
const OPTIONS = ['seed', 'sex', 'age', 'height', 'weight', 'fat', 'muscle', 'fatPattern', 'proportions', 'skin', 'origins', 'face', 'sides', 'hair'] as const

/** The numbers among the options of hair, checked with those of face and sides, and the names that are left of it. */
function parted({ face = {}, sides = {}, hair = {} }: Pick<PersonOptions, 'face' | 'sides' | 'hair'>): { named: HairOptions; traits: TraitsPatch; any: boolean } {
  known(hair, [...Object.keys(HAIR), ...HAIR_TRAITS], 'hair')
  const entries = Object.entries(hair), own = (name: string) => (HAIR_TRAITS as readonly string[]).includes(name), named = Object.fromEntries(entries.filter(([name]) => !own(name))) as HairOptions
  const given = { face, sides, hair: Object.fromEntries(entries.filter(([name]) => own(name))) } as Record<keyof Traits, Record<string, number | undefined>>
  for (const [group, names] of [['face', FACE_TRAITS], ['sides', SIDE_TRAITS], ['hair', HAIR_TRAITS]] as const) {
    if (group !== 'hair') known(given[group], names, group)
    for (const [name, value] of Object.entries(given[group])) inside(`${group}.${name}`, value, traitRange(group, name))
  }
  const traits = Object.fromEntries(Object.entries(given).map(([group, values]) => [group, Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined))])) as TraitsPatch
  return { named, traits, any: Object.values(traits).some((values) => Object.keys(values).length > 0) }
}

/** @internal The same person with these numbers. Somebody of version 1 gets the others at rest, so nothing else about them moves. */
export const withShape = (person: Person, patch: TraitsPatch = {}): Person => ({ ...person, traits: withTraits(person.traits ?? restTraits(hairSpec(person).place), patch) })

/**
 * Makes the plain record of a person. Everything you leave out is drawn from `seed`, with values that go together.
 * @example createPerson({ seed: 7, sex: 'female', age: 34, height: 1.68, weight: 64 })
 */
export function createPerson(options: PersonOptions = {}): Person {
  known(options, OPTIONS, 'A person')
  const { seed = 1, weight, fat, muscle, proportions = {}, skin = {}, origins, hair = {} } = options
  inside('seed', seed, SEEDS)
  if (!Number.isInteger(seed)) throw new TypeError(`seed is ${seed}, and must be a whole number.`)
  const sex = options.sex === 'female' ? 0 : options.sex === 'male' ? 1 : options.sex
  if (typeof sex === 'string') throw new TypeError(`sex is '${sex}'. Use 'female', 'male' or a number from 0 to 1.`)
  inside('sex', sex, SHARE)
  const own = fill(seed, { sex }).sex, range = limits(30, own), who = options.sex === undefined ? ` This seed gives a ${own ? 'man' : 'woman'}; say sex to choose.` : ''
  inside('age', options.age, range.age)
  inside('height', options.height, range.height, ` Heights are in meters.${who}`)
  inside('fat', fat, range.fat, ` Fat is a share of the weight.${who}`)
  inside('muscle', muscle, range.muscle, who)
  inside('fatPattern', options.fatPattern, SHARE)
  known(proportions, PROPORTION_KEYS, 'proportions')
  for (const key of PROPORTION_KEYS) inside(`proportions.${key}`, proportions[key], key === 'shoulders' ? range.shoulders : [-2.5, 2.5])
  known(skin, SKIN_KEYS, 'skin')
  for (const key of SKIN_KEYS) inside(`skin.${key}`, skin[key], SHARE)
  if (origins) {
    known(origins, ORIGIN_KEYS, 'origins')
    for (const key of ORIGIN_KEYS) inside(`origins.${key}`, origins[key], [0, Infinity])
    if (!ORIGIN_KEYS.some((key) => origins[key])) throw new RangeError('origins needs at least one weight above 0, for example { africa: 1 }.')
  }
  const { named, traits } = parted({ face: options.face, sides: options.sides, hair })
  known(named, Object.keys(HAIR), 'hair')
  for (const [key, names] of Object.entries(HAIR)) {
    const value = named[key as keyof typeof HAIR]
    if (value !== undefined && !(names as readonly string[]).includes(value)) throw new RangeError(`hair.${key} is ${JSON.stringify(value)}. It can be ${list(names)}.`)
  }

  const person = fill(seed, { sex, age: options.age, height: options.height, fat, muscle, fatPattern: options.fatPattern, proportions, skin, origins, hair: hairNamed(named) })
  person.traits = withTraits(drawTraits(seed, hairSpec(person).place), traits)
  return weight === undefined ? person : weighing(person, weight, fat, muscle, who)
}

function weighing(person: Person, weight: number, fat?: number, muscle?: number, who = ''): Person {
  const range = limits(30, person.sex)
  if (fat !== undefined && muscle !== undefined) throw new TypeError(THREE_GIVEN)
  const square = person.height ** 2, all = `${show(person.height)} m tall`
  if (fat !== undefined) {
    inside('weight', weight, [(range.muscle[0] * square) / (1 - fat), (range.muscle[1] * square) / (1 - fat)], ` That is for ${all} with ${show(fat)} fat.`)
    return { ...person, muscle: (weight * (1 - fat)) / square }
  }
  if (muscle !== undefined) {
    inside('weight', weight, [(muscle * square) / (1 - range.fat[0]), (muscle * square) / (1 - range.fat[1])], ` That is for ${all} with muscle ${show(muscle)}.`)
    return { ...person, fat: 1 - (muscle * square) / weight }
  }
  inside('weight', weight, weightRange(person), ` That is for somebody ${all}.${who}`)
  return withWeight(person, weight)
}

/**
 * The same person with something changed: what you do not name stays as it was. Fat and muscle stay when the height changes, so the weight follows.
 * @example changePerson(ana.person, { weight: 72 })
 */
export function changePerson(person: Person, { weight, ...what }: Omit<PersonOptions, 'seed'>): Person {
  if ('seed' in what) throw new TypeError('Another seed is another person. Make them with createPerson or people.add.')
  // what is asked for is checked by itself first, so that the error speaks of it
  const sex = createPerson({ seed: person.seed, sex: what.sex ?? person.sex }).sex, now = sex === person.sex ? person : withSex(person, sex), range = limits(30, sex)
  const { seed, age, height, fat, muscle, fatPattern, proportions, skin, origins, hair } = now, { named, traits, any } = parted(what)
  const { face: _, sides: __, ...rest } = what, made = createPerson({
    seed, age, height: clamp(height, ...range.height), fat: clamp(fat, ...range.fat), muscle: clamp(muscle, ...range.muscle), fatPattern, origins, ...rest, sex,
    proportions: { ...proportions, ...what.proportions }, skin: { ...skin, ...what.skin }, hair: { ...hairTold(hair), ...named },
  }), { traits: ___, ...plain } = { ...made, posture: now.posture }
  // Nobody is drawn anew by a change: who came without numbers stays without them until one is asked for.
  const next = any || now.traits ? withShape({ ...plain, traits: now.traits } as Person, traits) : plain
  if (weight === undefined) return next
  if (what.fat !== undefined && what.muscle !== undefined) throw new TypeError(THREE_GIVEN)
  return weighing(next, weight, what.fat, what.muscle)
}

/** The weight of a person in kilograms. */
export const weigh = (person: Person): number => weightOf(person)
/** The lightest and the heaviest somebody of this sex and height can be here, in kilograms. */
export const weightLimits = (person: Person): Range => weightRange(person)
