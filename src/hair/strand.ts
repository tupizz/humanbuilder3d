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
  /** for a spring: where its tip sits in its column, in repeats */
  phase?: number
  /** metres before the tip where its hairs begin to end; left out, they end all along its outer part, as the atlas has them */
  ends?: number
  /** how much further than others it may move to be drawn with fewer points */
  slack?: number
  /** lies under all others and is seen through their gaps: lit nearly as they are, or a gap would be a dark patch with a ragged edge */
  lining?: boolean
  /** it starts at the hairline over the forehead or at the parting, where from afar a lost lock would leave a step in the line */
  lines?: boolean
  /** cut or fine hair beside the bare line of a parting: it starts narrow, or its full width would be a step in the line */
  narrow?: boolean
  /** in a tied head: which strip of the comb it lies in, going round the tie; those of one strip shine alike */
  strip?: number
  /** in a tied head: it hangs from the tie and is not pulled */
  hangs?: boolean
  /** 0..1, its own shade */
  random: number
  /** the skin's way out, for patches that lie flat */
  normal?: [number, number, number]
  /** for a lash: the lid it stands on (index in `lashes` of the head) and how far along that edge, 0..1 from the inner corner */
  edge?: [number, number]
}

/** Columns of the lock atlas. */
export const Column = { full: 0, lock: 1, thin: 2, wisp: 3, hair: 4, coil: 5, frizz: 6, clipped: 7, stubble: 8, sparse: 9, braid: 10, loc: 11, twist: 12, curl: 13, ringlet: 14, mirrored: 15, fringe: 16, whisker: 17 } as const

/** A whole lock, straight or curled: enough hair to hide what is behind it. */
export const isLock = (column: number) => column <= Column.lock || column === Column.coil || (column >= Column.curl && column <= Column.mirrored)

/** Straight locks lie over each other in many layers. The gaps between the hairs of one are closed, or what is behind the last would show through as dashes. */
export const closes = (column: number) => column <= Column.wisp

/** Patches that lie flat on the skin; everything else turns to the camera. */
export const isFlat = (column: number) => column === Column.stubble || column === Column.sparse

/** A braid or a loc: few and thick, so each one counts from any distance. */
export const isRope = (column: number) => column >= Column.braid && column <= Column.twist

/** Pictures without a seam, which a ribbon may start anywhere in and run through more than once. */
export const repeats = (column: number) => column >= Column.braid && column <= Column.mirrored

/** Share of the ribbon that hair covers, by column: what the atlas really has (checked in the tests). */
export const COVER = [0.6, 0.4, 0.26, 0.12, 0.8, 0.43, 0.2, 0.29, 0.07, 0.03, 0.63, 0.7, 0.72, 0.46, 0.34, 0.33, 0.17, 0.22]
