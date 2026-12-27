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
  ear: { top: V3; bottom: V3; front: V3; back: V3 }
  eye: { inner: V3; outer: V3; centres: V3[] }
  /** the edges the lashes grow from, inner corner first: upper left, lower left, upper right, lower right */
  lids: V3[][]
  noseBase: V3
  mouth: V3
  mouthCorner: V3
  chin: V3
  /** height of the brow over the eye in mm, and how much it arches (0 is the mean) */
  brow: { height: number; arch: number }
  /** by vertex: skin of the ear, where no hair of the head grows */
  isEar(vertex: number): boolean
  /** by vertex: skin that may carry a beard */
  isFace(vertex: number): boolean
}

export function placesOf(head: Head): Places {
  const l = head.landmarks
  const bare: number[] = [Region.lip, Region.mouth, Region.nostril, Region.ear, Region.scalp]
  return {
    positions: head.positions,
    indices: head.indices,
    origin: head.origin,
    hairline: l.tr,
    ear: { top: l.earTop, bottom: l.earBottom, front: l.earFront, back: l.earBack },
    eye: { inner: l.en, outer: l.ex, centres: head.eyes },
    lids: head.lashes,
    noseBase: l.sn,
    mouth: l.sto,
    mouthCorner: l.ch,
    chin: l.gn,
    brow: { height: head.shape.browHeight, arch: head.shape.browArch },
    isEar: (v) => head.zone[v] === Region.ear,
    isFace: (v) => !bare.includes(head.zone[v]),
  }
}
