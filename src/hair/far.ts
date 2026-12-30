// Which share of the strands is drawn, and how much wider, when a pixel spans so many metres.

import type { Ribbons } from './geometry.ts'
import type { HairSpec } from './spec.ts'

export interface Far { share: number; wide: number }

/** how fast the locks that are left grow wider */
const GROWS = 0.4
/** The share of the locks at which each stands `wide` times as wide as it is. */
export const shareAt = (wide: number) => wide ** (-1 / GROWS)

/** All of the locks close by, about a fifth with the whole person on a phone, and a last few that are no more than a cap far away. */
export function locksAt(pixel: number): Far {
  const share = Math.min(1, Math.max(0.03, (0.00055 / pixel) ** 1.2))
  return { share, wide: Math.min(3, share ** -GROWS) }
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

/** A beard is single hairs and patches of cut hair, thinned out together. Up to a portrait they stay about as wide as they are, or one could count them. */
export function beardAt(pixel: number): Far {
  const wide = Math.min(1.25, Math.max(1, pixel / 0.0002)) * Math.min(3.2, Math.max(1, pixel / 0.0005))
  return { share: 1 / wide, wide }
}

/** From afar the ends of short hair keep their own width and turn faint, or a fringe would be a row of teeth. Those of long hair close the line it is cut along. */
export const softEnds = (spec: HairSpec, part: Part) => part === 'head' && spec.cut === 'short'

/**
 * How much firmer a lock covers what is behind it when it stands for `wide` as many. Ten layers of locks that each let some
 * light through close up; of one alone over the shoulder, or the few that are left from afar, the holes would line up as dots.
 */
export const firmAt = (spec: HairSpec, part: Part, wide: number) => (part === 'head' && !softEnds(spec, part) ? Math.min(2, Math.max(1.6, wide)) : 1)

/** So one alone also shows what is behind it in dashes between its own hairs. Its coverage is read `coarser` levels up as well, over a few pixels: from `open` on that begins to close them, and at `shut` nothing shows through. At `most` a lock is four texels wide, or it would lose its sides. */
export const CLOSED = { coarser: 2, most: 5, open: 0.15, shut: 0.32 }

/** Along the side of a lock the outermost hairs lie by themselves, each a pixel wide, and would show as a dotted line. Where the coarser reading covers less than this, from the first to the second, they go; only its end may run out into single hairs, over this share of its length. */
export const LONE = { from: 0.08, to: 0.2, end: [0.6, 0.85] as const }

export type Part = 'head' | 'brows' | 'lashes' | 'beard'
export const farOf: Record<Part, (pixel: number) => Far> = { head: locksAt, brows: browAt, lashes: lashAt, beard: beardAt }

/** A white hair is white and its neighbour dark, until one stands for so many of both that it would be a white dot: from there on it is as grey as they are together. */
export const BLENDS = [3.2, 4] as const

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
