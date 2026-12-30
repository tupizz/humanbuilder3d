/**
 * The weights at which clothes are made for somebody who follows a finger, as shares from the lightest to the heaviest that they can be.
 * With both ends known, those between are better guessed. The page reads this too, without all that makes clothes.
 */
export const WEIGHTS = [0, 1, 1 / 3, 2 / 3] as const
/** how many of them it takes to guess at all */
export const ENOUGH = 2
