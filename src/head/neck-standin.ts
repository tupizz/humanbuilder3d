// Stand-in for src/person/neck.ts until the body exists: 48 points, vertex 0 front, then towards the left.
import type { V3 } from './math.ts'

export const RING = 48

export function neckRingStandin(girthMm: number): V3[] {
  const r = girthMm / (2 * Math.PI) / 1000
  return Array.from({ length: RING }, (_, i): V3 => {
    const a = (i / RING) * 2 * Math.PI
    const z = Math.cos(a)
    return [Math.sin(a) * r * 0.96, 1.5 - z * 0.022, z * r * 1.02 - 0.012]
  })
}
