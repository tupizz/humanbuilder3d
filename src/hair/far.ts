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

/** How many of the indices are drawn. A lost lock closes up behind its neighbours, a lost braid leaves a bare row. */
export const drawnAt = ({ indices, ropes }: Ribbons, share: number) => ropes + Math.ceil(((indices.length - ropes) / 6) * share) * 6
