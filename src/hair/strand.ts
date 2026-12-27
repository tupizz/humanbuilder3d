// A strand as every way of drawing takes it: one hair, or a lock of hairs that run together.
export interface Strand {
  /** xyz per point, metres, root first */
  points: number[]
  /** half width at the root, metres */
  width: number
  /** width at the tip as a share of the root */
  tip: number
  /** column of the lock atlas */
  column: number
  /** where the root sits in the atlas, 0..1; the tip is always at 1 */
  from: number
  /** 0..1, its own shade */
  random: number
  /** the skin's way out, for patches that lie flat */
  normal?: [number, number, number]
}

/** Columns of the lock atlas. */
export const Column = { full: 0, lock: 1, thin: 2, wisp: 3, hair: 4, coil: 5, frizz: 6, clipped: 7, stubble: 8, sparse: 9, braid: 10, loc: 11, curl: 12 } as const

/** Patches that lie flat on the skin; everything else turns to the camera. */
export const isFlat = (column: number) => column === Column.stubble || column === Column.sparse

/** Share of the ribbon that hair covers, by column: what the atlas really has (checked in the tests). */
export const COVER = [0.59, 0.42, 0.29, 0.12, 0.8, 0.32, 0.14, 0.27, 0.05, 0.02, 0.75, 0.75, 0.4]
