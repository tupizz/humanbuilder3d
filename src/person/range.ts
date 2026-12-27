/** The bodies the learned model knows, and what each control does inside them. */
import { clamp, mix, weightOf, type Person, type Range } from './person.ts'
import { usualFat } from './targets.ts'

export const bodyRange = (sex: number): { fat: Range; muscle: Range } => ({ fat: [mix(0.16, 0.08, sex), mix(0.48, 0.42, sex)], muscle: [mix(14, 17, sex), mix(19.5, 24, sex)] })

export function inRange(p: Person): Person {
  const r = bodyRange(p.sex)
  return { ...p, age: Math.max(18, p.age), fat: clamp(p.fat, ...r.fat), muscle: clamp(p.muscle, ...r.muscle), proportions: { ...p.proportions, shoulders: clamp(p.proportions.shoulders, -1.5, 1.5) } }
}

/** Lightest and heaviest at this height, kg. */
export function weightRange(p: Person): Range {
  const r = bodyRange(p.sex), of = (k: 0 | 1) => weightOf({ height: p.height, fat: r.fat[k], muscle: r.muscle[k] })
  return [of(0), of(1)]
}

/** Fat follows what usually comes with the weight and keeps this person's own difference from it; muscle is what is left. */
export function withWeight(p: Person, kg: number): Person {
  const r = bodyRange(p.sex), weight = clamp(kg, ...weightRange(p)), square = p.height ** 2
  const own = p.fat - usualFat(weightOf(p) / square, p.sex)
  const fat = clamp(usualFat(weight / square, p.sex) + own, ...r.fat), muscle = clamp((weight * (1 - fat)) / square, ...r.muscle)
  return { ...p, muscle, fat: clamp(1 - (muscle * square) / weight, ...r.fat) }
}

/** More or less fat at the same weight. */
export function withFat(p: Person, fat: number): Person {
  const r = bodyRange(p.sex), square = p.height ** 2, weight = weightOf(p), muscle = clamp((weight * (1 - clamp(fat, ...r.fat))) / square, ...r.muscle)
  return { ...p, muscle, fat: 1 - (muscle * square) / weight }
}

/** The same place between the leanest and the softest, the least and the most muscle, of the other sex. */
export function withSex(p: Person, sex: number): Person {
  const from = bodyRange(p.sex), to = bodyRange(sex), move = (v: number, a: Range, b: Range) => b[0] + ((v - a[0]) / (a[1] - a[0])) * (b[1] - b[0])
  return { ...p, sex, fat: move(p.fat, from.fat, to.fat), muscle: move(p.muscle, from.muscle, to.muscle), fatPattern: clamp(p.fatPattern + 0.5 * (sex - p.sex), 0, 1) }
}
