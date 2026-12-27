// What long hair rests on: the head with the body moved under it, wherever the head stands.
import { vertexNormals, type SkinnedPart } from '../person/part.ts'
import { neckPlane } from '../person/neck.ts'
import { measure } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import { smoothstep, type V3 } from '../head/math.ts'
import type { Places } from './places.ts'
import type { Surface } from './surface.ts'

/** How far a body has to move so that its head would stand where this one does. */
export function bodyShift(person: Person, at: Places): V3 {
  const { head } = measure(person)
  return [at.origin[0], at.origin[1] - head.tragionY, at.origin[2] + (at.skull.front - at.skull.back) / 2 - head.centreZ]
}

/** A head that comes with a longer and wider neck than the body leaves room for, brought in to the body's own. */
export function fitted(person: Person, at: Places): { positions: Float32Array; indices: Uint32Array } {
  const m = measure(person), [, dy, dz] = bodyShift(person, at), { front, back, z } = neckPlane(m)
  const positions = at.positions.slice(), reach = m.girth.neck / (2 * Math.PI), under = new Uint8Array(positions.length / 3)
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1], deep = positions[i + 2] - dz
    const over = y - dy - front - (back - front) * Math.max(0, Math.min(1, 0.5 - deep / (2 * reach)))
    under[i / 3] = over < -0.012 ? 1 : 0
    const far = Math.hypot(positions[i], deep - z) / reach
    const pull = 1 + (Math.min(1, 1.03 / far) - 1) * smoothstep(0.05, 0, over)
    positions[i] *= pull
    positions[i + 2] = dz + z + (deep - z) * pull
  }
  return { positions, indices: at.indices.filter((_, i, all) => ![0, 1, 2].every((k) => under[all[i - (i % 3) + k]])) }
}

export function withBody(person: Person, at: Places, body: Pick<SkinnedPart, 'positions' | 'indices'>): Surface {
  const own = fitted(person, at), shift = bodyShift(person, at), count = at.positions.length
  const positions = new Float32Array(count + body.positions.length)
  positions.set(own.positions)
  for (let i = 0; i < body.positions.length; i++) positions[count + i] = body.positions[i] + shift[i % 3]
  const indices = new Uint32Array(own.indices.length + body.indices.length)
  indices.set(own.indices)
  for (let i = 0; i < body.indices.length; i++) indices[own.indices.length + i] = body.indices[i] + count / 3
  return { positions, indices, normals: vertexNormals(positions, indices) }
}
