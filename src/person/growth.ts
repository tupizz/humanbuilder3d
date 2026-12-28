/** Median stature by age, CDC growth charts 2000 (statage.csv, US public domain), at 0.5 months past each birthday. */
const AGES = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]
const BOYS = [1.0251, 1.0918, 1.1566, 1.2203, 1.2812, 1.3373, 1.3882, 1.4373, 1.4931, 1.5641, 1.6414, 1.7014, 1.7361, 1.7534, 1.7619, 1.7662]
const GIRLS = [1.0103, 1.0796, 1.1501, 1.2176, 1.2783, 1.3313, 1.3821, 1.4426, 1.5149, 1.5734, 1.6048, 1.619, 1.6257, 1.6292, 1.6313, 1.6326]

/** Median stature as a share of the adult median, for `sex` 0 (female) to 1 (male). Below 4 years it stays at 4. */
export function growthShare(age: number, sex: number): number {
  const at = (table: number[]) => {
    if (age >= 19) return 1
    const i = Math.max(0, Math.min(AGES.length - 2, Math.floor(age) - 4))
    const f = Math.max(0, Math.min(1, age - AGES[i]))
    return (table[i] + (table[i + 1] - table[i]) * f) / table[table.length - 1]
  }
  return at(GIRLS) * (1 - sex) + at(BOYS) * sex
}
