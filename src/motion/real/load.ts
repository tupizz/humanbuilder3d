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

/** Kilograms that nobody lifts more of here: what NIOSH recommends for anybody at work in the best of cases, and of somebody light no more than this share of their weight, our choice. */
const HEAVIEST = { mass: 23, share: 0.37 }
export const heaviest = (weight: number) => Math.min(HEAVIEST.mass, HEAVIEST.share * weight)

/** How much a load of `mass` changes somebody of `weight`, 1 for those who were measured. */
export const burden = (mass: number, weight: number) => Math.min(MOST, mass / weight / CARRIED)
export const slower = (much: number) => 1 - LESS.speed * much
/** the steps are so much shorter: with this engine they take the time that was measured at the speed of `slower` */
export const shorter = (much: number) => (1 - LESS.time * much) * slower(much) ** 0.4
