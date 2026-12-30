/**
 * How much a load changes a walk: ten people who carried 13.6 kg before them, 19 % of their weight, against themselves with nothing
 * (docs/carrying.md). That the change grows straight with the share of the load is our choice.
 */
/** the share of their own weight those people carried */
const CARRIED = 0.19
/** The time of a stride and the speed, less by these shares. Speed was not among what they gave: strides took 6 % less time and hips swung 17 % less,
 *  which makes about a tenth less, and we take 6 %. */
const LESS = { time: 0.065, speed: 0.06 }
/** no load changes more than this many times what theirs did */
const MOST = 1.3

/** The most somebody lifts: kilograms, and the share of their own weight. */
export interface Lifts { mass: number; share: number }
/** Until told otherwise: the limit NIOSH recommends for work in the best of cases, which many people can lift more than, and for somebody light a share that is our choice. */
export const LIFTS: Lifts = { mass: 23, share: 0.37 }
/** And in one hand, our choice: `pick` is for what is light. */
export const LIGHT: Lifts = { mass: 5, share: 0.08 }
export const heaviest = (weight: number, { mass, share }: Lifts) => Math.min(mass, share * weight)
/** Nobody should lift this, or not this person. */
export class TooHeavy extends Error {}
/** Throws when somebody of `weight` cannot lift this with both hands, or take it in one: that is known before anything about taking is here. */
export function borne(mass: number, weight: number, lifts: Lifts, one: boolean) {
  const most = heaviest(weight, one ? LIGHT : lifts)
  if (one && mass > most) throw new TooHeavy(`a thing of ${Math.round(10 * mass) / 10} kg is too heavy for one hand of this person: up to ${Math.floor(10 * most) / 10} kg`)
  if (!one && mass > Math.floor(most)) throw new TooHeavy(`a box of ${Math.round(mass)} kg is too heavy for this person: up to ${Math.floor(most)} kg`)
}

/** How much a load of `mass` changes somebody of `weight`, 1 for those who were measured. */
export const burden = (mass: number, weight: number) => Math.min(MOST, mass / weight / CARRIED)
/** The same for something in one hand: theirs was 11.3 kg there. */
export const inOne = (mass: number, weight: number) => (burden(mass, weight) * 13.6) / 11.3
/** How much less time and speed a load leaves, shares. */
export interface Change { time: number; speed: number }
export const FREE: Change = { time: 0, speed: 0 }
/** of a load before the belly, for so much of it */
export const inFront = (much: number): Change => ({ time: LESS.time * much, speed: LESS.speed * much })
/** One on a shoulder, an approximation and not a measure of a box: ten youths of 11 to 13 with a bag on a strap took strides 7.6 % shorter and 5 % more of them in a minute (Pascoe et al. 1997,
 *  the abstract alone, which does not say what the bags weighed). That a fifth of the own weight does as much, less weight less, and more no more, is our choice. */
const STRAP = { share: 0.2, time: 0.047, speed: 0.03 }
export const strapped = (mass: number, weight: number): Change => { const k = Math.min(1, mass / weight / STRAP.share); return { time: STRAP.time * k, speed: STRAP.speed * k } }
export const slower = (c: Change) => 1 - c.speed
/** the steps are so much shorter: with this engine they take the time that was measured at the speed of `slower` */
export const shorter = (c: Change) => (1 - c.time) * slower(c) ** 0.4
