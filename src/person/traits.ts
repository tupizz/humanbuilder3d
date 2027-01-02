/**
 * What sets one head apart from others of the same seed, by name. A person without `traits` is drawn as the first version of the library drew them,
 * and a person whose traits are all at rest looks the same: every value here adds to that drawing and redraws nothing of it.
 */
import { createRng } from './rng.ts'
import type { Person, Range } from './person.ts'

/** Standard deviations. The first eight stand in the files of version 1 too, where they are kept and not drawn. */
export const FACE_TRAITS = ['width', 'jaw', 'cheeks', 'forehead', 'noseWidth', 'noseProfile', 'eyes', 'mouth', 'brows', 'browArch', 'eyeSpacing', 'noseBridge', 'noseTip', 'lips', 'chin'] as const
/** Shares of what the cut allows. */
export const HAIR_TRAITS = ['part', 'partAngle', 'waveSize', 'waveRate', 'volumeTop', 'volumeSides', 'volumeBack', 'fall', 'layering', 'taper', 'tips', 'clumps'] as const
/** One side of the face against the other; plus is the left side of the person. */
export const SIDE_TRAITS = ['brows', 'lids', 'smile'] as const
export type FaceTrait = (typeof FACE_TRAITS)[number]
export type HairTrait = (typeof HAIR_TRAITS)[number]
export type SideTrait = (typeof SIDE_TRAITS)[number]
export interface Traits {
  face: Record<FaceTrait, number>
  /** `draw` is 2 for whoever is made now: every lock has a draw of its own, so that a number moves only what it is about. Without it all locks share one, as in the files before. */
  hair: Record<HairTrait, number> & { draw?: 2 }
  sides: Record<SideTrait, number>
}
export type TraitsPatch = { [Group in keyof Traits]?: Partial<Traits[Group]> }

export const TRAITS = { face: FACE_TRAITS, hair: HAIR_TRAITS, sides: SIDE_TRAITS } as const
const WHOLE: Range = [-1, 1], MORE: Range = [0, 1], DEVIATIONS: Range = [-2.5, 2.5]
export const traitRange = (group: keyof Traits, name: string): Range => (group === 'face' ? DEVIATIONS : name === 'layering' || name === 'tips' ? MORE : WHOLE)

const clamp = (v: number, [least, most]: Range) => Math.min(most, Math.max(least, v)), round = (v: number) => Math.round(v * 100) / 100 + 0
/** Middle and spread of what the seed draws. A face already differs from the next by its own shape, so a trait adds less than its whole spread. */
const FACE: Partial<Record<FaceTrait, number>> = { width: 0.6, jaw: 0.65, eyeSpacing: 0.65, noseProfile: 0.6, forehead: 0.6, eyes: 0.6 }, USUAL = 0.75, MOST = 1.8
const HAIR: Record<Exclude<HairTrait, 'part'>, readonly [middle: number, spread: number]> = {
  partAngle: [0, 0.5], waveSize: [0, 0.45], waveRate: [0, 0.45], volumeTop: [0, 0.4], volumeSides: [0, 0.4], volumeBack: [0, 0.4],
  fall: [0, 0.4], layering: [0.4, 0.18], taper: [0.2, 0.35], tips: [0.5, 0.18], clumps: [0.1, 0.35],
}
const SIDES: Record<SideTrait, number> = { brows: 0.45, lids: 0.45, smile: 0.5 }

/** Every trait of a new person, each from a draw of its own, so that one more never shifts another. `part` is where the seed has always had the parting, -1 to 1: hair/spec.ts knows it. */
export function drawTraits(seed: number, part: number): Traits {
  const draw = (group: keyof Traits, name: string) => Math.min(2.4, Math.max(-2.4, createRng(seed, `traits.${group}.${name}`).normal()))
  return {
    face: Object.fromEntries(FACE_TRAITS.map((name) => [name, round(clamp(draw('face', name) * (FACE[name] ?? USUAL), [-MOST, MOST]))])) as Traits['face'],
    hair: { part: round(part), ...Object.fromEntries(Object.entries(HAIR).map(([name, [middle, spread]]) => [name, round(clamp(middle + spread * draw('hair', name), traitRange('hair', name)))])), draw: 2 } as Traits['hair'],
    sides: Object.fromEntries(SIDE_TRAITS.map((name) => [name, round(clamp(SIDES[name] * draw('sides', name), WHOLE))])) as Traits['sides'],
  }
}

/** The traits of somebody of version 1: nothing added, and the parting where it is. */
export function restTraits(part: number): Traits {
  const zero = <Name extends string>(names: readonly Name[]) => Object.fromEntries(names.map((name) => [name, 0])) as Record<Name, number>
  return { face: zero(FACE_TRAITS), hair: { ...zero(HAIR_TRAITS), part, draw: 2 }, sides: zero(SIDE_TRAITS) }
}

export const withTraits = (traits: Traits, { face, hair, sides }: TraitsPatch = {}): Traits => ({ face: { ...traits.face, ...face }, hair: { ...traits.hair, ...hair }, sides: { ...traits.sides, ...sides } })
/** The traits of somebody, or undefined where none of a group says anything. */
export const faceTraits = ({ traits }: Pick<Person, 'traits'>): Traits['face'] | undefined => (traits && FACE_TRAITS.some((name) => traits.face[name]) ? traits.face : undefined)
