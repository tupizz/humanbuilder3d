/** Topology and anchor order of the cut before each body chooses its own diagonals.
 * This runs at bake and test time only. Ignore floating point noise in the edge fractions. */
import { createHash } from 'node:crypto'
import type { Pattern } from '../../src/clothes/cut.ts'

export function signature({ anchors, corners }: Pattern) {
  const points = anchors.map(a => a.map(([v, share]) => [v, Math.round(share * 1e6)]))
  return createHash('sha256').update(JSON.stringify([points, corners])).digest('hex')
}
