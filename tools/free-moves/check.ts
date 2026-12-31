import { createPerson, limits, mix } from '../../src/person/person.ts'
import type { Finding } from '../../src/motion/rules.ts'

export const subject = createPerson(3, { sex: 1, height: 1.76, age: 30, fat: 0.19 })
export const sample = Array.from({ length: 24 }, (_, i) => {
  const sex = i % 2, age = [24, 58, 35, 90, 18, 46][i % 6], range = limits(age, sex)
  const at = (k: number) => ((i * k) % 23) / 22
  return createPerson(7611 + i, {
    age, sex, height: i === 23 ? 2.08 : mix(...range.height, at(7)), fat: i === 23 ? range.fat[1] : mix(...range.fat, at(3)),
    muscle: mix(...range.muscle, at(11)), fatPattern: i === 23 ? 1 : at(5),
    proportions: { shoulders: i === 23 ? -1.5 : mix(-1.5, 1.5, at(13)), arms: mix(-2, 2, at(17)) },
  })
})
export const starts = Array.from({ length: 20 }, (_, i) => (12 + 3 * i) / 60)

export function findings(rows: { checks: Finding[] }[]) {
  const all = rows.flatMap(r => r.checks)
  return Array.from(new Set(all.map(f => f.check)), check => {
    const column = all.filter(f => f.check === check), worst = column.reduce((a, b) => a.value > b.value ? a : b)
    return { ...worst, row: rows.findIndex(r => r.checks.includes(worst)), failed: column.filter(f => f.value > f.limit).length }
  })
}
