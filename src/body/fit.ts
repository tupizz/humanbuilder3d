/** Wraps the cage's surface onto the anatomy by casting each vertex's ray to the skin. */
import type { Vec3 } from '../person/vec.ts'
import { GROUPS } from './cage.ts'
import type { Anatomy } from './anatomy.ts'
import { smoothMin, type Sdf } from './field.ts'

/** Distance from `o` along the unit direction `d` to where the field turns positive, searched around `guess`. */
function exit(f: Sdf, o: Vec3, dx: number, dy: number, dz: number, guess: number): number | undefined {
  const inside = (t: number) => f(o[0] + dx * t, o[1] + dy * t, o[2] + dz * t) < 0
  const step = 0.012
  let lo = guess, hi = guess
  if (inside(guess)) {
    do {
      lo = hi
      hi += step
      if (hi > guess + 0.16) return undefined
    } while (inside(hi))
  } else {
    do {
      hi = lo
      lo -= step
      if (lo <= 0) return inside(0) ? (lo = 0, bisect(inside, 0, hi)) : undefined
    } while (!inside(lo))
  }
  return bisect(inside, lo, hi)
}

function bisect(inside: (t: number) => boolean, lo: number, hi: number): number {
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2
    if (inside(mid)) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * Moves fitted vertices in place. `groups` holds one weight per part per vertex: the weight says how much a
 * vertex follows the anatomy rather than the cage.
 */
export function fit(positions: Float32Array, origins: Float32Array, groups: Float32Array, field: Anatomy): void {
  const n = positions.length / 3
  const g = GROUPS.length
  for (let i = 0; i < n; i++) {
    const fields: Sdf[] = []
    let amount = 0, main = 0
    for (let k = 0; k < g; k++) {
      const w = groups[i * g + k]
      amount = Math.max(amount, w)
      main += w
      if (w > 0.12) fields.push(field[GROUPS[k]])
    }
    if (!fields.length) continue
    const union: Sdf = fields.length === 1 ? fields[0] : (x, y, z) => fields.reduce((d, f) => smoothMin(d, f(x, y, z), 0.018), 1)
    const o: Vec3 = [origins[i * 3], origins[i * 3 + 1], origins[i * 3 + 2]]
    let dx = positions[i * 3] - o[0], dy = positions[i * 3 + 1] - o[1], dz = positions[i * 3 + 2] - o[2]
    const r = Math.hypot(dx, dy, dz)
    if (r < 1e-5) continue
    dx /= r
    dy /= r
    dz /= r
    const t = exit(union, o, dx, dy, dz, r)
    if (t === undefined) continue
    const to = r + (t - r) * Math.min(1, main * 1.25)
    positions[i * 3] = o[0] + dx * to
    positions[i * 3 + 1] = o[1] + dy * to
    positions[i * 3 + 2] = o[2] + dz * to
  }
}
