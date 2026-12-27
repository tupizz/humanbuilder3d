// What the hair leaves on the skin itself: the roots of the scalp and the shadow of the beard.
// It replaces the shaved scalp that the skin paint draws on everybody.
import { smoothstep, type V3 } from '../head/math.ts'
import type { Head } from '../head/head.ts'
import type { Person } from '../person/person.ts'
import { beardShare } from './facial.ts'
import { scalpOf } from './scalp.ts'
import { hairSpec } from './spec.ts'

export function skinRoots(head: Head, person: Person): Float32Array {
  const spec = hairSpec(person)
  const scalp = scalpOf(head, spec, person.seed)
  const out = new Float32Array(head.zone.length)
  const shaven = spec.male ? 0.2 * spec.adult : 0
  for (let i = 0; i < out.length; i++) {
    if (head.zone[i] === 4) continue
    const p: V3 = [head.positions[i * 3], head.positions[i * 3 + 1], head.positions[i * 3 + 2]]
    const q = scalp.local(p)
    const d = scalp.inside(q)
    const length = scalp.length(q)
    // Longer hair shades its own roots, cut hair shows them in proportion to what is left.
    const hair = spec.cut === 'bald' && spec.crown >= 1 && q[1] > 65 ? 0.06 : 0.3 + 0.6 * smoothstep(0, 8, length)
    const root = scalp.density(q) * smoothstep(-2, 12, d) * hair
    const share = beardShare(head, spec, p, head.zone[i], person.seed)
    out[i] = Math.max(root, share * (spec.beard === 'none' ? shaven : 0.45))
  }
  return out
}
