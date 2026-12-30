/** Work that can be left and taken up again: every step says how many bodies were posed for it. */
export type Work<T> = Generator<number, T, void>
/** all of it at once */
export function done<T>(work: Work<T>): T {
  for (;;) { const step = work.next(); if (step.done) return step.value }
}
/** the first of `n` steps from 0 at which `of` is there, or the last: each one after it is there as well */
export function* first(n: number, of: (i: number) => boolean, spent: () => number): Work<number> {
  let lo = 0, hi = n
  while (lo < hi) { const i = (lo + hi) >> 1; if (of(i)) hi = i; else lo = i + 1; yield spent() }
  return lo
}
