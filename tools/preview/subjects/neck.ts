/** The neck ring alone, as a short band: the smallest subject, and a template for new ones. */
import { measure } from '../../../src/person/measure.ts'
import { NECK_RING, neckRing } from '../../../src/person/neck.ts'
import type { Subject } from '../subject.ts'

const subject: Subject = (person) => {
  const ring = neckRing(measure(person))
  const positions = new Float32Array(NECK_RING * 6)
  const indices: number[] = []
  for (let i = 0; i < NECK_RING; i++) {
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = ring.positions[i * 3 + k]
      positions[(NECK_RING + i) * 3 + k] = ring.positions[i * 3 + k] + 0.03 * ring.tangents[i * 3 + k]
    }
    const j = (i + 1) % NECK_RING
    indices.push(i, j, NECK_RING + j, i, NECK_RING + j, NECK_RING + i)
  }
  return { meshes: [{ positions, indices: new Uint32Array(indices) }], frame: { target: [0, ring.positions[1], 0], span: 0.3 } }
}
export default subject
