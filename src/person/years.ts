/**
 * What the years do to a body of the same height and weight. The sizes are what NHANES III finds at each age less what
 * the regressions of ANSUR II give for people of that height and weight, whose mean age is 30: so up to 31 nothing changes.
 */
import { mix, type Person } from './person.ts'

const FIRST = 31, AGES = [FIRST, 45, 65, 75, 85]

/** On the straight lines between five ages, women's row and men's; a man or a woman of 90 is like one of 85. */
export function byAge({ age, sex }: Pick<Person, 'age' | 'sex'>, women: readonly number[], men: readonly number[] = women, ages = AGES): number {
  if (age <= ages[0]) return 0
  let i = 1
  while (i < ages.length - 1 && ages[i] < age) i++
  const t = Math.min(1, (age - ages[i - 1]) / (ages[i] - ages[i - 1]))
  const at = (row: readonly number[]) => mix(row[i - 1], row[i], t)
  return mix(at(women), at(men), sex)
}

const cm = (women: number[], men: number[]) => (p: Person) => byAge(p, [0, ...women], [0, ...men]) / 100

export const YEARS = {
  /** stature lost, all of it from the trunk: limbs stay as long as they were before */
  lost: cm([0, 1.8, 2.9, 5.4], [0, 0.9, 1.8, 3.4]),
  shoulders: cm([0, -0.1, -0.4, -0.8], [-0.2, -0.7, -1.2, -1.5]),
  hipBones: cm([0.7, 1.5, 1.9, 2.8], [0.9, 2.1, 2.4, 3]),
  waist: cm([3.2, 5.4, 5.7, 7.9], [4.7, 6.2, 5.9, 7.5]),
  seat: cm([0.8, -0.5, -0.4, 1.8], [-0.5, 0, 0.8, 2.5]),
  thigh: cm([-1.9, -4.5, -4.6, -3.7], [-2.9, -4.7, -5, -4.3]),
  upperArm: cm([0.5, 0.6, 0.1, -0.3], [-0.3, -1, -1.6, -2.1]),
  /** ANSUR II alone, by decade up to 58; what comes after 65 is our guess */
  chest: cm([1.5, 3.5, 3.5, 3], [1.3, 3, 3, 2.5]),
  chestDepth: cm([0.4, 1, 1.1, 1.1], [0.5, 1.1, 1.2, 1.2]),
  calf: cm([-0.6, -1.4, -1.8, -2.3], [-0.5, -1.1, -1.5, -2]),
}
/** Tapes hold softly in `solve.ts`: it pulls this much past the sizes above, so that the finished body has them. */
export const PULL = {
  waist: cm([0.4, 0.8, 1, 1.5], [0.3, 0.9, 1.2, 1.7]),
  seat: cm([1.1, 1.1, 1.7, 4], [0.5, 1.6, 2.5, 4.5]),
  thigh: cm([-1.3, -6, -7.9, -3.7], [-1.4, -4.1, -9, -5.5]),
}
/** of what the waist gains, the share that its depth and its breadth gain (ANSUR II): the belly grows ahead */
export const WAIST_GROWS = { deep: [0.34, 0.42], wide: [0.25, 0.11] } as const
/** how much of the shapes of age somebody has: a guess */
export const YEARS_SHOW = [0, 0.2, 0.6, 0.8, 1]
