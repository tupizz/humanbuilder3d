// Where hair finds its places on a head. The one file to change when the head is built another way:
// the rest of src/hair knows no landmark name, no zone number and no shape value of the head.
import type { V3 } from '../head/math.ts'
import { Region } from '../head/cage.ts'
import type { Head } from '../head/head.ts'

/** Metres, the person facing +z, x > 0 on the left side of the body. Places given once are in the middle or on one side. */
export interface Places {
  positions: Float32Array
  indices: Uint32Array
  /** between the ear canals */
  origin: V3
  /** middle of the hairline over the forehead */
  hairline: V3
  /** the outermost points of the ear on the left side */
  ear: { top: number; bottom: number; front: number; back: number }
  /** size of the skull above the ears, from the origin: half its breadth, and how far it reaches up, forward and back */
  skull: { half: number; top: number; front: number; back: number }
  eye: { inner: V3; outer: V3; centres: V3[] }
  /** the edges the lashes grow from, inner corner first: upper left, lower left, upper right, lower right */
  lids: V3[][]
  noseBase: V3
  mouth: V3
  mouthCorner: V3
  chin: V3
  /** the middle of the brow, from the nose outwards */
  brow: V3[]
  /** by vertex: skin of the ear, where no hair of the head grows */
  isEar(vertex: number): boolean
  /** by vertex: skin that may carry a beard */
  isFace(vertex: number): boolean
}

function extents({ positions: P, zone, origin }: Head): Pick<Places, 'ear' | 'skull'> {
  const ear = { top: -Infinity, bottom: Infinity, front: -Infinity, back: Infinity }, skull = { half: 0, top: 0, front: 0, back: 0 }
  for (let v = 0; v < zone.length; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]
    if (zone[v] === Region.ear) {
      if (x < 0) continue
      ear.top = Math.max(ear.top, y)
      ear.bottom = Math.min(ear.bottom, y)
      ear.front = Math.max(ear.front, z)
      ear.back = Math.min(ear.back, z)
    } else if (y > origin[1] + 0.05) {
      skull.half = Math.max(skull.half, Math.abs(x - origin[0]))
      skull.top = Math.max(skull.top, y - origin[1])
      skull.front = Math.max(skull.front, z - origin[2])
      skull.back = Math.max(skull.back, origin[2] - z)
    }
  }
  return { ear, skull }
}

/** On a head without marks along the brow: from the eye below it. */
function browOf({ landmarks: { en, ex }, shape }: Head): V3[] {
  const y = (en[1] + ex[1]) / 2 + (2 + shape.browHeight * 0.62) / 1000
  return [0, 0.25, 0.5, 0.75, 1].map((t) => [en[0] - 0.0055 + t * (ex[0] - en[0] + 0.015), y + (shape.browArch * 0.0032) * (t < 0.65 ? Math.sin((t / 0.65) * (Math.PI / 2)) : 1 - ((t - 0.65) / 0.35) ** 2 * 0.75), en[2]])
}

export function placesOf(head: Head): Places {
  const l = head.landmarks
  const { ear, skull } = extents(head)
  const bare: number[] = [Region.lip, Region.mouth, Region.nostril, Region.ear, Region.scalp]
  return {
    positions: head.positions,
    indices: head.indices,
    origin: head.origin,
    hairline: l.tr,
    ear,
    skull,
    eye: { inner: l.en, outer: l.ex, centres: head.eyes },
    lids: head.lashes,
    noseBase: l.sn,
    mouth: l.sto,
    mouthCorner: l.ch,
    chin: l.gn,
    brow: l.b0 ? [l.b0, l.b1, l.b2, l.b3, l.b4] : browOf(head),
    isEar: (v) => head.zone[v] === Region.ear,
    isFace: (v) => !bare.includes(head.zone[v]),
  }
}
