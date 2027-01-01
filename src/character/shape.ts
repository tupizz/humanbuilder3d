/** What a character file holds, once: the reader, the schema and docs/character.md all go by this table. */
import { MOODS } from '../head/moods.ts'
import type { FaceControl } from '../head/shape.ts'
import { describe } from '../human/fields.ts'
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

export const FORMAT = 'humanbuilder3d', VERSION = 1
/** Names that somebody may read aloud, and no more. */
export const LONGEST_NAME = 40
/** The four numbers of the face that nobody draws yet are kept with the person, like freckles. */
export const FACE = ['width', 'jaw', 'cheeks', 'forehead', 'noseWidth', 'noseProfile', 'eyes', 'mouth'] as const satisfies readonly FaceControl[]
/** a weight of the blend counts only beside the others; this keeps their sum a number */
const HEAVIEST = 1e6

const OPTIONS = new Map(describe().person.map((f) => [f.name, f])), about = (name: string) => OPTIONS.get(name)!.about, names = (name: string) => OPTIONS.get(name)!.values!
const women = limits(30, 0), men = limits(30, 1), either = (key: 'height' | 'fat' | 'muscle'): Range => [Math.min(women[key][0], men[key][0]), Math.max(women[key][1], men[key][1])]
const number = (about: string, range: Range, unit?: string): Rule => ({ is: 'number', about, range, unit })
const each = (keys: readonly string[], rule: (key: string) => Rule) => Object.fromEntries(keys.map((key) => [key, rule(key)]))
const fields = (about: string, fields: Record<string, Rule>, free: readonly string[] = [], more: Partial<Fields> = {}): Fields & { about: string } => ({ is: 'fields', about, fields, free, ...more })
const DEVIATIONS = 'standard deviations'

const person = fields('The whole person, with nothing left to be drawn.', {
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
  hair: fields('What grows on the head.', {
    type: { is: 'name', about: about('hair.type'), names: names('hair.type') },
    style: { is: 'name', about: 'The cut, or bald.', names: ['bald', ...names('hair.style')] },
    color: { is: 'name', about: about('hair.color'), names: names('hair.color') },
    beard: { is: 'name', about: 'The beard. Women have none, whatever stands here.', names: names('hair.beard') },
    loss: { is: 'name', about: 'How much hair is lost. Left out, age and seed say it.', names: names('hair.loss') },
  }, ['loss'], { hints: { length: 'Say a style instead: a bald head is the style "bald".' } }),
  face: fields('What was set by hand in the face. It is kept with the person, but not drawn yet.', each(FACE, () => number('Kept, but not drawn yet.', [-2.5, 2.5], DEVIATIONS)), FACE),
}, ['face'], { hints: { weight: 'The weight follows from height, fat and muscle: createCharacter works them out.', eyes: 'Nothing about the eyes can be chosen yet.' } })

const places = Object.entries(PIECES) as [string, Record<string, string>][], ABOUT: Record<string, string> = { top: 'On the trunk.', over: 'Over the top.', bottom: 'From the hips down.', socks: 'On the feet, inside the shoes.', shoes: 'On the feet.' }
const clothes = fields('One garment for each place of the body.',
  Object.fromEntries(places.filter(([, pieces]) => Object.keys(pieces).length).map(([place, pieces]) => [place, { is: 'kinds', by: 'piece', about: ABOUT[place], kinds: Object.fromEntries(Object.entries(pieces).map(([name, about]) => [name, fields(about, {
    color: { is: 'color', about: 'Its color.' },
    pattern: { is: 'name', names: PATTERNS, about: 'The pattern on the cloth. Plain when omitted.' },
  }, ['pattern'])])) } satisfies Rule])),
  places.map(([place]) => place).filter((place) => !(COVERED as readonly string[]).includes(place)),
  { hints: Object.fromEntries(places.filter(([, pieces]) => !Object.keys(pieces).length).map(([place]) => [place, 'There is no garment for this place yet.'])) })

export const SHAPE = fields('A character of humanbuilder3d: one person with a name, clothes, a mood and something to do.', {
  format: { is: 'just', value: FORMAT, about: 'Says that this is one of our characters.' },
  version: { is: 'just', value: VERSION, about: 'Version of the format.' },
  name: { is: 'text', most: LONGEST_NAME, about: 'What they are called.' },
  person,
  clothes,
  mood: fields('What their face shows. Left out, it rests.', { name: { is: 'name', about: 'The expression.', names: Object.keys(MOODS) }, strength: number('How strong it is.', [0, 1]) }),
  move: { is: 'kinds', by: 'name', about: 'What they go on doing. Left out, they stand.', kinds: Object.fromEntries(Object.entries(MOVES).map(([name, { about, options }]) => [name, fields(about, Object.fromEntries(Object.entries(options).map(([key, { about, range, unit }]) => [key, number(about, range, unit)])), Object.keys(options))])) },
}, ['name', 'mood', 'move'])
