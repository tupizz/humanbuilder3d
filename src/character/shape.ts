/** What a character file holds, once: the reader, the schema and docs/character.md all go by this table. */
import { MOODS } from '../head/moods.ts'
import type { FaceControl } from '../head/shape.ts'
import { describe } from '../human/fields.ts'
import { FACE_TRAITS, HAIR_TRAITS, SIDE_TRAITS, traitRange } from '../person/traits.ts'
import { limits, ORIGIN_KEYS, POSTURE_KEYS, PROPORTION_KEYS, SKIN_KEYS, type Range } from '../person/person.ts'
import { COVERED, MOVES, PATTERNS, PIECES } from './lists.ts'

export type Rule = { about: string } & (
  | { is: 'number'; range: Range; unit?: string; whole?: true; /** the range is that of this sex */ of?: 'height' | 'fat' | 'muscle' }
  | { is: 'name'; names: readonly string[] }
  | { is: 'color' }
  | { is: 'text'; most: number }
  | { is: 'just'; value: string | number }
  | Fields
  /** one of several kinds of object, told apart by the name in `by` */
  | { is: 'kinds'; by: string; kinds: Record<string, Fields & { about: string }> }
)
export interface Fields {
  is: 'fields'
  fields: Record<string, Rule>
  /** what may be left out */
  free: readonly string[]
  /** what to say about a key that is not there, when more helps than that */
  hints?: Record<string, string>
  /** at least one of them is above 0 */
  some?: true
}

export const FORMAT = 'humanbuilder3d', VERSION = 2
/** Every version that is out there is read for good. */
export const VERSIONS = [1, 2] as const
export type Version = (typeof VERSIONS)[number]
/** Names that somebody may read aloud, and no more. */
export const LONGEST_NAME = 40
/** The numbers of the face in a file of version 1. They are kept with the person and never drawn: who was saved with them looks as on that day. */
export const FACE = ['width', 'jaw', 'cheeks', 'forehead', 'noseWidth', 'noseProfile', 'eyes', 'mouth'] as const satisfies readonly FaceControl[]
/** a weight of the blend counts only beside the others; this keeps their sum a number */
const HEAVIEST = 1e6

const OPTIONS = new Map(describe().person.map((f) => [f.name, f])), about = (name: string) => OPTIONS.get(name)!.about, names = (name: string) => OPTIONS.get(name)!.values!
const women = limits(30, 0), men = limits(30, 1), either = (key: 'height' | 'fat' | 'muscle'): Range => [Math.min(women[key][0], men[key][0]), Math.max(women[key][1], men[key][1])]
const number = (about: string, range: Range, unit?: string): Rule => ({ is: 'number', about, range, unit })
const each = (keys: readonly string[], rule: (key: string) => Rule) => Object.fromEntries(keys.map((key) => [key, rule(key)]))
const fields = (about: string, fields: Record<string, Rule>, free: readonly string[] = [], more: Partial<Fields> = {}): Fields & { about: string } => ({ is: 'fields', about, fields, free, ...more })
const DEVIATIONS = 'standard deviations'

const WHO: Record<string, Rule> = {
  seed: { is: 'number', about: 'What has no name or number here still comes from it, such as where each hair grows.', range: [0, 0xffffffff], whole: true },
  sex: number('0 is female, 1 is male, and anything between.', [0, 1]),
  age: number(about('age'), women.age, 'years'),
  height: { is: 'number', about: about('height'), range: either('height'), unit: 'm', of: 'height' },
  fat: { is: 'number', about: about('fat'), range: either('fat'), of: 'fat' },
  muscle: { is: 'number', about: about('muscle'), range: either('muscle'), unit: 'kg/m2', of: 'muscle' },
  fatPattern: number(about('fatPattern'), [0, 1]),
  proportions: fields('Longer or larger than people of this size usually have.', each(PROPORTION_KEYS, (key) => number(about(`proportions.${key}`), key === 'shoulders' ? women.shoulders : [-2.5, 2.5], DEVIATIONS))),
  posture: fields('How they carry themselves, against people of the same age.', { ...each(POSTURE_KEYS, () => number('', [-2.5, 2.5], DEVIATIONS)), back: number('How round the upper back is.', [-2.5, 2.5], DEVIATIONS), pelvis: number('How far the pelvis tips forward.', [-2.5, 2.5], DEVIATIONS), head: number('How far ahead the head is carried.', [-2.5, 2.5], DEVIATIONS) }),
  skin: fields('The tone of the skin.', each(SKIN_KEYS, (key) => number(about(`skin.${key}`), [0, 1]))),
  origins: fields('Weights of the blend of face shapes. Only the proportion between them counts, and one is above 0.', each(ORIGIN_KEYS, (key) => number(about(`origins.${key}`), [0, HEAVIEST])), [], { some: true }),
}
const HAIR: Record<string, Rule> = {
    type: { is: 'name', about: about('hair.type'), names: names('hair.type') },
    style: { is: 'name', about: 'The cut, or bald.', names: ['bald', ...names('hair.style')] },
    color: { is: 'name', about: about('hair.color'), names: names('hair.color') },
    beard: { is: 'name', about: 'The beard. Women have none, whatever stands here.', names: names('hair.beard') },
    loss: { is: 'name', about: 'How much hair is lost. Left out, age and seed say it.', names: names('hair.loss') },
}
const shaped = (group: 'face' | 'hair' | 'sides', names: readonly string[]) => each(names, (name) => number(about(`${group}.${name}`), traitRange(group, name), group === 'face' ? DEVIATIONS : undefined))
const hair = (more: Record<string, Rule>, free: string[] = []) => fields('What grows on the head.', { ...HAIR, ...more }, ['loss', ...free], { hints: { length: 'Say a style instead: a bald head is the style "bald".' } })
const who = (more: Record<string, Rule>, free: readonly string[] = []) => fields('The whole person, with nothing left to be drawn.', { ...WHO, ...more }, free, { hints: { weight: 'The weight follows from height, fat and muscle: createCharacter works them out.', eyes: 'Nothing about the eyes can be chosen yet.' } })
const PERSON: Record<Version, Fields & { about: string }> = {
  1: who({ hair: hair({}), face: fields('What was set by hand in the face. It is kept with the person, but not drawn.', each(FACE, () => number('Kept, but not drawn.', [-2.5, 2.5], DEVIATIONS)), FACE) }, ['face']),
  2: who({
    hair: hair({
      ...shaped('hair', HAIR_TRAITS),
      draw: { is: 'just', value: 2, about: 'How chance lays the locks. With 2 each has a draw of its own, and a number moves only what it is about. Left out, they share one, as in every file from before this field: those keep each lock where it was.' },
    }, ['draw']),
    face: fields('Single features of the face, each by itself. 0 leaves it as the rest of the face has it.', shaped('face', FACE_TRAITS)),
    sides: fields('One side of the face against the other. 0 is even.', shaped('sides', SIDE_TRAITS)),
  }),
}

const places = Object.entries(PIECES) as [string, Record<string, string>][], ABOUT: Record<string, string> = { top: 'On the trunk.', over: 'Over the top.', bottom: 'From the hips down.', socks: 'On the feet, inside the shoes.', shoes: 'On the feet.' }
const clothes = fields('One garment for each place of the body.',
  Object.fromEntries(places.filter(([, pieces]) => Object.keys(pieces).length).map(([place, pieces]) => [place, { is: 'kinds', by: 'piece', about: ABOUT[place], kinds: Object.fromEntries(Object.entries(pieces).map(([name, about]) => [name, fields(about, {
    color: { is: 'color', about: 'Its color.' },
    pattern: { is: 'name', names: PATTERNS, about: 'The pattern on the cloth. Plain when omitted.' },
  }, ['pattern'])])) } satisfies Rule])),
  places.map(([place]) => place).filter((place) => !(COVERED as readonly string[]).includes(place)),
  { hints: Object.fromEntries(places.filter(([, pieces]) => !Object.keys(pieces).length).map(([place]) => [place, 'There is no garment for this place yet.'])) })

const shapeOf = (version: Version) => fields('A character of humanbuilder3d: one person with a name, clothes, a mood and something to do.', {
  format: { is: 'just', value: FORMAT, about: 'Says that this is one of our characters.' },
  version: { is: 'just', value: version, about: 'Version of the format.' },
  name: { is: 'text', most: LONGEST_NAME, about: 'What they are called.' },
  person: PERSON[version],
  clothes,
  mood: fields('What their face shows. Left out, it rests.', { name: { is: 'name', about: 'The expression.', names: Object.keys(MOODS) }, strength: number('How strong it is.', [0, 1]) }),
  move: { is: 'kinds', by: 'name', about: 'What they go on doing. Left out, they stand.', kinds: Object.fromEntries(Object.entries(MOVES).map(([name, { about, options }]) => [name, fields(about, Object.fromEntries(Object.entries(options).map(([key, { about, range, unit }]) => [key, number(about, range, unit)])), Object.keys(options))])) },
}, ['name', 'mood', 'move'])
export const SHAPES = { 1: shapeOf(1), 2: shapeOf(2) } satisfies Record<Version, Fields>, SHAPE = SHAPES[VERSION]
