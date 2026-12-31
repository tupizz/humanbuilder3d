/** Somebody of the page made in Node, for tests: what the worker sends of them, and the points of what is drawn. */
import type { Mesh } from 'three/webgpu'
import { base, data, folds, mark, plan } from '../../../tools/levels/people.ts'
import { breaths } from '../../body/breath.ts'
import { restJoints } from '../../body/rig.ts'
import type { Mips } from '../../hair/atlas.ts'
import { buildHair } from '../../hair/build.ts'
import { muscles } from '../../head/base/muscles.ts'
import type { Person } from '../../person/person.ts'
import { mouthOf, painted, rootOn, shapeWhole, underHair } from '../../person/whole.ts'
import type { Built, Feeling } from '../../three/workshop.ts'
import type { Figure } from './figure.ts'

const table = muscles(base, plan), atlas = { width: 1, height: 1, levels: [{ data: new Uint8Array(4), width: 1, height: 1 }] } as unknown as Mips

/** What the worker sends of somebody without clothes. A figure writes into it, so each has one of its own. */
export function built(person: Person): Built {
  const shape = shapeWhole(data, base, plan, person), { strands, ...hair } = buildHair(person, shape.head, underHair(plan, shape, undefined)), whole = painted(data, plan, person, shape, strands.head)
  return { id: 0, person, whole, breaths: breaths(shape.body, restJoints(shape.measures), person), hair, roots: { beard: rootOn({ ...plan, positions: whole.worn.positions }, hair.parts.beard) }, buildMs: 0, hairMs: 0, clothesMs: 0, plan, mark, folds, atlas, levels: [] } as Built
}
export const mouth = (person: Person): Feeling => { const { head, size } = shapeWhole(data, base, plan, person); return { muscles: table, mouth: mouthOf(base, plan, person, { origin: head.origin, size }) } }
export const points = (who: Figure, name: string) => Float32Array.from((who.object.getObjectByName(name) as Mesh).geometry.getAttribute('position').array)
