// Person record + head (+ the body it stands on) -> all the hair of that person, as plain arrays.
import { add, type V3 } from '../head/math.ts'
import type { Head } from '../head/head.ts'
import { vertexNormals } from '../person/part.ts'
import { measure } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import { zoneColor } from '../skin/tone/tone.ts'
import { amongDark, isLoose, type Rgb } from './color.ts'
import type { Mips } from './atlas.ts'
import { carry } from './carry.ts'
import { beard, brows, lashes } from './facial.ts'
import { placesOf, type Places } from './places.ts'
import { ribbons, depthOf, weightsBelow, type Depth, type Ribbons } from './geometry.ts'
import { growHead, hangs } from './grow.ts'
import { nape, scalpOf } from './scalp.ts'
import { spotsOf } from './shelter.ts'
import { hairSpec, type HairSpec } from './spec.ts'
import type { Strand } from './strand.ts'
import { CELL, closeTo, distanceField, scatter, type Close, type Ground, type Surface } from './surface.ts'

export interface HairData {
  spec: HairSpec
  /** the strands of the head, of the brows and lashes, and of the beard: the source of every drawing */
  strands: { head: Strand[]; brows: Strand[]; lashes: Strand[]; beard: Strand[] }
  parts: { head: Ribbons; brows: Ribbons; lashes: Ribbons; beard: Ribbons }
  /** the texture of the ribbons, sent along by a worker the first time so that the page need not bake it */
  atlas?: Mips
  colors: { head: Rgb; brows: Rgb; lashes: Rgb; beard: Rgb; white: Rgb; /** the white hairs of the beard */ grizzle: Rgb; root: Rgb }
}

/** triangles of head, brows and lashes together; a beard comes on top. Tied hair shows its whole outline and every lock's way, and needs more. */
const MOST = 40000, TIED = 49500

/** Share of its shine that hair drawn up from the nape loses. It lies at one slant there, all of it in the band of the shine at once, and brown hair looked nearly white from the side of the lamp. */
const NAPE = 0.7

const centreOf = (at: Places): V3 => add(at.origin, [0, 0.03, -0.008])

/** Every point is kept, so that the lashes of the same face with moved lids match these one for one. */
const lashRibbons = (at: Places, strands: Strand[], weights: ReturnType<typeof weightsBelow>) => ribbons(strands, { centre: centreOf(at), depth: depthOf([], undefined), weights, close: 0 })

/** Only the lashes, on a head whose lids may have moved. */
export function lashesOn(person: Person, head: Head): Ribbons {
  const at = placesOf(head)
  return lashRibbons(at, lashes(at, hairSpec(person), person.seed, vertexNormals(at.positions, at.indices)), weightsBelow(measure(person), at.chin[1]))
}

/** how far the grid goes on behind the back, metres: beyond it nothing is near enough to touch */
const ROOM = 0.015

export function buildHair(person: Person, head: Head, body: Ground): HairData {
  const spec = hairSpec(person)
  const measures = measure(person)
  // The hair of the head and the beard are drawn on the skin below them; brows and lashes on the face that is seen.
  const at = placesOf(body.head ?? head), seen = placesOf(head), face = vertexNormals(seen.positions, seen.indices)
  const scalp = scalpOf(at, spec, person.seed)
  const normals = vertexNormals(at.positions, at.indices)
  const skin: Surface = { positions: at.positions, indices: at.indices, normals }
  const [, oy] = at.origin
  const long = hangs(spec)
  const low = oy - (long ? 0.55 : 0.2), rear = at.origin[2] - 0.24
  // A back that age has bent or that is heavy stands out further than the head: left out of the grid, long hair would fall through it. Whole cells, so nobody else's hair moves.
  let back = rear + ROOM
  if (long) for (let i = 0, P = body.positions; i < P.length; i += 3) if (P[i + 2] < back && P[i + 1] > low && Math.abs(P[i]) < 0.24) back = P[i + 2]
  const field = distanceField(body, [-0.24, low, rear - CELL * Math.ceil((rear + ROOM - back) / CELL)], [0.24, oy + 0.21, at.origin[2] + 0.2])

  let touch: Close | undefined
  const scalpSkin = scatter(skin, (c, t) => {
    return !at.isEar(at.indices[t * 3]) && scalp.inside(scalp.local(c)) > -6
  })
  const edge = scatter(skin, (c, t) => {
    const d = at.isEar(at.indices[t * 3]) ? -99 : scalp.inside(scalp.local(c))
    return d > -7 && d < 18
  })
  const ear = scatter(skin, (c, t) => {
    const q = scalp.local(c)
    return !at.isEar(at.indices[t * 3]) && Math.abs(q[0]) > 40 && Math.abs(scalp.inside(q)) < 26
  })
  const grown = growHead({ at, spec, scalp, field, close: () => (touch ??= closeTo(body, at.ear.bottom, low)), skin: scalpSkin, edge, ear, seed: person.seed })
  if (body.shaped) carry(grown, at.positions, body.shaped.positions)
  const strands = {
    head: grown,
    brows: brows(seen, spec, person.seed, face),
    lashes: lashes(seen, spec, person.seed, face),
    beard: beard(at, spec, person.seed, skin, field, seen.positions),
  }
  const centre = centreOf(at)
  const weights = weightsBelow(measures, at.chin[1])
  const open = depthOf([], undefined)
  // Too thin for the grid; hairs of a brow lie half in the shade of their neighbours.
  const among: Depth = (_x, _y, _z, out) => void (out.fill(0), (out[0] = 1.7))
  // A beard lies as close as a brow; lit from outside its hairs would all shine grey.
  const inBeard = spec.beardLength > 4 ? depthOf(strands.beard, field) : open
  const close: Depth = (x, y, z, out) => (inBeard(x, y, z, out), void (out[0] = Math.max(out[0], 1.7)))
  const browParts = ribbons(strands.brows, { centre, depth: among, weights, close: 0.00008 }), lashParts = lashRibbons(at, strands.lashes, weights)
  const parts = {
    head: ribbons(strands.head, { most: (spec.cut === 'tied' ? TIED : MOST) - (browParts.indices.length + lashParts.indices.length) / 3, centre, depth: depthOf(strands.head, field), weights, close: spec.cut === 'long' && spec.curl !== 'curly' ? (spec.curl === 'wavy' ? 0.0024 : 0.0012) : spec.cut === 'short' && spec.curl === 'curly' ? 0.0005 : spec.style === 'rounded' ? 0.0022 : spec.cut === 'tied' ? 0.0006 : 0.0008, sleek: spec.curl === 'straight' || spec.curl === 'wavy', combed: spec.cut !== 'short' && (spec.curl === 'straight' || spec.curl === 'wavy'), loose: isLoose(spec), dull: spec.cut === 'tied' ? (p) => NAPE * nape(scalp.local(p)) : undefined, taut: spec.cut === 'tied' ? 0.16 : 0, covers: (spec.cut === 'long' || spec.cut === 'tied') && spec.curl !== 'coily', hides: spec.cut === 'short' || spec.cut === 'medium' ? centre : undefined, ears: (spec.cut === 'medium' || spec.cut === 'long') && spec.curl !== 'coily' ? spotsOf(at.positions, normals, at.isEar) : undefined }),
    brows: browParts,
    lashes: lashParts,
    beard: ribbons(strands.beard, { centre, depth: close, weights, mixed: true }),
  }
  const darker = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k]
  const white = amongDark(spec, spec.grey)
  return {
    spec,
    strands,
    parts,
    colors: { head: spec.color, brows: darker(spec.natural, 0.6), lashes: darker(spec.natural, 0.25), beard: darker(spec.natural, 1.1), white, grizzle: spec.beardLength < 2 ? (zoneColor(person.skin, 'face').map((c, k) => 0.62 * c ** 0.8 * spec.white[k] ** 0.2) as Rgb) : white, root: spec.natural },
  }
}
