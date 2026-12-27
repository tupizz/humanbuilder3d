// Which share of the strands is drawn, and how much wider, when a pixel spans so many metres.

import type { Ribbons } from './geometry.ts'

export interface Far { share: number; wide: number }

/** All of the locks close by, about a quarter with the whole person on a phone, and a last few that are no more than a cap far away. */
export function locksAt(pixel: number): Far {
  const share = Math.min(1, Math.max(0.03, (0.0004 / pixel) ** 1.3))
  return { share, wide: Math.min(3, share ** -0.4) }
}

/**
 * The hairs of a brow are far thinner than a pixel at the distance of a portrait. All of them drawn faintly would melt
 * into an even band, so a few stand for their neighbours and stay lines.
 */
export function browAt(pixel: number): Far {
  const wide = Math.min(5, Math.max(1, pixel / 0.00012))
  return { share: 1 / wide, wide }
}

/** Lashes likewise, but more of them stay: together their roots are the dark line of the lid. */
export function lashAt(pixel: number): Far {
  const wide = Math.min(4, Math.max(1, pixel / 0.00012))
  return { share: wide ** -0.7, wide }
}

/** A beard is single hairs and narrow locks alike, thinned out together. Up to a portrait they stay little wider than they are, or its locks would be grains of rice. */
export function beardAt(pixel: number): Far {
  const wide = Math.min(1.6, Math.max(1, pixel / 0.00012)) * Math.min(2.5, Math.max(1, pixel / 0.0005))
  return { share: 1 / wide, wide }
}

export type Part = 'head' | 'brows' | 'lashes' | 'beard'
export const farOf: Record<Part, (pixel: number) => Far> = { head: locksAt, brows: browAt, lashes: lashAt, beard: beardAt }

/** A lash ends where it covers less than this share of its pixels; thinner still it would only leave dots in the air. */
export const LASH_END = 0.4

/**
 * How many of the indices are drawn. A lost lock closes up behind its neighbours, but a lost braid leaves a bare row,
 * and stubble full of holes looks like spots until the whole head is a few pixels.
 */
export function drawnAt({ indices, ropes, stubble }: Ribbons, share: number) {
  const always = share > 0.1 ? stubble : ropes
  return always + Math.ceil(((indices.length - always) / 6) * share) * 6
}
