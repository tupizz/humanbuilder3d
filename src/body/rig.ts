/** Rest position of every bone for a measured person. */
import type { Measures } from '../person/measure.ts'
import type { Vec3 } from '../person/vec.ts'

export const restJoints = (m: Measures): Vec3[] => m.rest!.map((p) => [...p])
