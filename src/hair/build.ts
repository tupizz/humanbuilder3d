// Person record + head (+ the body it stands on) -> all the hair of that person, as plain arrays.
import { add, type V3 } from '../head/math.ts'
import type { Head } from '../head/head.ts'
import { vertexNormals } from '../person/part.ts'
import { measure } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import type { Rgb } from './color.ts'
import type { Mips } from './atlas.ts'
import { beard, brows, lashes } from './facial.ts'
import { ribbons, depthOf, weightsBelow, type Ribbons } from './geometry.ts'
import { growHead, HANGS } from './grow.ts'
import { scalpOf } from './scalp.ts'
import { hairSpec, type HairSpec } from './spec.ts'
import type { Strand } from './strand.ts'
import { distanceField, scatter, type Surface } from './surface.ts'

export interface HairData {
  spec: HairSpec
  /** the strands of the head, of the brows and lashes, and of the beard: the source of every drawing */
  strands: { head: Strand[]; brows: Strand[]; lashes: Strand[]; beard: Strand[] }
  parts: { head: Ribbons; brows: Ribbons; lashes: Ribbons; beard: Ribbons }
  /** the texture of the ribbons, sent along by a worker the first time so that the page need not bake it */
  atlas?: Mips
  colors: { head: Rgb; brows: Rgb; lashes: Rgb; beard: Rgb; white: Rgb }
}

export function buildHair(person: Person, head: Head, body: Surface, change?: (locks: Strand[]) => Strand[]): HairData {
  const spec = hairSpec(person)
  const measures = measure(person)
  const scalp = scalpOf(head, spec, person.seed)
  const normals = vertexNormals(head.positions, head.indices)
  const skin: Surface = { positions: head.positions, indices: head.indices, normals }
  const [, oy] = head.origin
  const long = spec.top > HANGS
  const field = distanceField(body, [-0.24, oy - (long ? 0.55 : 0.2), head.origin[2] - 0.24], [0.24, oy + 0.21, head.origin[2] + 0.2])

  const scalpSkin = scatter(skin, (c, t) => {
    const zone = head.zone[head.indices[t * 3]]
    return zone !== 4 && scalp.inside(scalp.local(c)) > -6
  })
  const edge = scatter(skin, (c, t) => {
    const d = head.zone[head.indices[t * 3]] === 4 ? -99 : scalp.inside(scalp.local(c))
    return d > -7 && d < 18
  })
  const grown = growHead({ head, spec, scalp, field, skin: scalpSkin, edge, seed: person.seed })
  const strands = {
    head: change ? change(grown) : grown,
    brows: brows(head, spec, person.seed, normals),
    lashes: lashes(head, spec, person.seed),
    beard: beard(head, spec, person.seed, skin, field),
  }
  const centre: V3 = add(head.origin, [0, 0.03, -0.008])
  const weights = weightsBelow(measures)
  const open = depthOf([], undefined)
  const parts = {
    head: ribbons(strands.head, { centre, depth: depthOf(strands.head, field), weights }),
    brows: ribbons(strands.brows, { centre, depth: open, weights }),
    lashes: ribbons(strands.lashes, { centre, depth: open, weights }),
    beard: ribbons(strands.beard, { centre, depth: spec.beardLength > 4 ? depthOf(strands.beard, field) : open, weights }),
  }
  const darker = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k]
  return {
    spec,
    strands,
    parts,
    colors: { head: spec.color, brows: darker(spec.color, 0.7), lashes: darker(spec.color, 0.45), beard: darker(spec.color, 1.1), white: spec.white },
  }
}
