// Person record + head (+ the body it stands on) -> all the hair of that person, as plain arrays.
import { add, type V3 } from '../head/math.ts'
import type { Head } from '../head/head.ts'
import { vertexNormals } from '../person/part.ts'
import { measure } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import { layers, type LayerPlan, type Layers } from './cap.ts'
import type { Rgb } from './color.ts'
import { beard, brows, lashes } from './facial.ts'
import { ribbons, shadeOf, weightsBelow, type Ribbons } from './geometry.ts'
import { growHead } from './grow.ts'
import { scalpOf } from './scalp.ts'
import { hairSpec, type HairSpec } from './spec.ts'
import type { Strand } from './strand.ts'
import { distanceField, scatter, type Surface } from './surface.ts'

export interface HairData {
  spec: HairSpec
  /** the strands of the head, of the brows and lashes, and of the beard: the source of every drawing */
  strands: { head: Strand[]; brows: Strand[]; lashes: Strand[]; beard: Strand[] }
  parts: { head: Ribbons; brows: Ribbons; lashes: Ribbons; beard: Ribbons }
  colors: { head: Rgb; brows: Rgb; lashes: Rgb; beard: Rgb; white: Rgb }
  layers?: Layers
  /** how the layers are drawn: the closed cap under long hair, grain of coils, or stubble */
  grain: 'cap' | 'coil' | 'stubble'
}

export interface HairOptions {
  /** share of the ribbons to spend, 1 is the close view */
  detail?: number
}

function planOf(spec: HairSpec): { plan: LayerPlan; grain: HairData['grain'] } | undefined {
  if (spec.cut === 'bald') return { plan: { heights: [0.3], margin: 6 }, grain: 'stubble' }
  if (spec.cut === 'shaved') return { plan: { heights: [0.2, 0.2 + spec.top * 0.6], margin: 6 }, grain: 'stubble' }
  if (spec.curl === 'coily' && spec.cut !== 'braids' && spec.cut !== 'locs' && spec.cut !== 'tied') {
    const reach = Math.min(spec.top * 0.42, 20)
    const count = 6
    return { plan: { heights: Array.from({ length: count }, (_, k) => 0.2 + (reach * k) / (count - 1)), margin: 7 }, grain: 'coil' }
  }
  return { plan: { heights: [0.4], margin: spec.cut === 'braids' || spec.cut === 'locs' ? 5 : 16 }, grain: 'cap' }
}

export function buildHair(person: Person, head: Head, body: Surface, options: HairOptions = {}): HairData {
  const spec = hairSpec(person)
  const measures = measure(person)
  const scalp = scalpOf(head, spec, person.seed)
  const normals = vertexNormals(head.positions, head.indices)
  const skin: Surface = { positions: head.positions, indices: head.indices, normals }
  const [, oy] = head.origin
  const long = spec.top > 120
  const field = distanceField(body, [-0.24, oy - (long ? 0.55 : 0.2), head.origin[2] - 0.24], [0.24, oy + 0.21, head.origin[2] + 0.2])

  const scalpSkin = scatter(skin, (c, t) => {
    const zone = head.zone[head.indices[t * 3]]
    return zone !== 4 && scalp.inside(scalp.local(c)) > -6
  })
  const grown = growHead({ head, spec, scalp, field, draw: scalpSkin.draw, seed: person.seed, detail: options.detail ?? 1 })
  const strands = {
    head: grown,
    brows: brows(head, spec, person.seed, normals),
    lashes: lashes(head, spec, person.seed),
    beard: beard(head, spec, person.seed, skin, field),
  }
  const centre: V3 = add(head.origin, [0, 0.03, -0.008])
  const weights = weightsBelow(measures)
  const open = () => 1
  const parts = {
    head: ribbons(strands.head, { centre, shade: shadeOf(strands.head), weights }),
    brows: ribbons(strands.brows, { centre, shade: open, weights }),
    lashes: ribbons(strands.lashes, { centre, shade: open, weights }),
    beard: ribbons(strands.beard, { centre, shade: strands.beard.length && spec.beardLength > 4 ? shadeOf(strands.beard) : open, weights }),
  }
  const darker = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k]
  const plan = planOf(spec)
  return {
    spec,
    strands,
    parts,
    colors: { head: spec.color, brows: darker(spec.color, 0.85), lashes: darker(spec.color, 0.45), beard: darker(spec.color, 1.1), white: spec.white },
    layers: plan && layers(head, normals, scalp, plan.plan),
    grain: plan?.grain ?? 'cap',
  }
}
