// A strand as every way of drawing takes it.
export interface Strand {
  /** xyz per point, metres, root first */
  points: number[]
  /** half width at the root, metres */
  width: number
  /** width at the tip as a share of the root */
  tip: number
  /** column of the lock atlas */
  column: number
  /** 0..1, its own shade */
  random: number
  white: boolean
}

/** Columns of the lock atlas. */
export const Column = { full: 0, lock: 1, thin: 2, wisp: 3, hair: 4, coil: 5, frizz: 6, rope: 7 } as const
