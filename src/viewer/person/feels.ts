/** The face of a figure while it moves: skin, what grows on it, and the mouth behind the lips. There is none of it for whoever does not move their face. */
import * as THREE from 'three/webgpu'
import type { Expression } from '../../head/base/face.ts'
import { INNER, type Inner } from '../../head/base/mouth.ts'
import type { V3 } from '../../head/math.ts'
import type { Shape } from '../../person/whole.ts'
import { faced, rootsOf } from '../../render/faced.ts'
import type { HeadMesh } from '../../render/headMesh.ts'
import type { Carried } from '../../render/lidded.ts'
import type { Lips } from '../../render/mouth.ts'
import type { Feeling } from '../../three/workshop.ts'
import { geometry, inMouth } from '../face/look.ts'

export type Head = Pick<Shape, 'head' | 'worn' | 'size'>
interface Stage {
  /** the triangles of the worn skin */
  indices: Uint32Array
  /** as they were built, which is where the hair grew and the mouth was fitted, and as they are now */
  whole: Head; now: Head
  skull: THREE.Object3D
  lips: Lips
  wear(points?: Uint32Array, by?: Float32Array): void
  lidded: HeadMesh['lidded']
}
/** Goes over to the next figure of the same person, whose own mouth is still to be fitted. */
export interface Felt { at(next: Head): Feeling }

/** Millimetres the upper lid goes up for the whole of its muscle. */
const RAISES = 3.45
const EVEN = 1e-4
/** Lips that are this much farther apart than at rest let something be seen between them, metres. */
const PARTED = 0.00005

/** The mouth goes with the lips when head and face change. */
const placed = ({ muscles, mouth }: Feeling, from: Head, to: Head): Feeling => {
  const grow = to.size / from.size, a = from.head.landmarks.sto, b = to.head.landmarks.sto
  return { muscles, mouth: { ...mouth, origin: [...to.head.origin] as V3, size: to.size, lining: { at: mouth.lining.at, by: mouth.lining.by.map((v) => v * grow) }, parts: Object.fromEntries(INNER.map((name) => [name, { ...mouth.parts[name], positions: mouth.parts[name].positions.map((v, i) => b[i % 3] + (v - a[i % 3]) * grow) }])) as Feeling['mouth']['parts'] } }
}

export function feels(feeling: Feeling, { indices, whole, now, skull, lips, wear, lidded }: Stage) {
  let own = now === whole ? feeling : placed(feeling, whole, now), begun = false, last: Float32Array | undefined, at = now, jaw = 0, up = 0, down = 0, stirs = false, parted = false
  const { muscles } = feeling, { names } = muscles, skin = faced(muscles, feeling.mouth, indices, whole.worn.positions, whole.size), hung = new Map<string, { carry(): Carried; on: { carry(by?: Carried): void } }>()
  if (now !== whole) skin.rest(now.worn.positions, now.size)
  const meshes = Object.fromEntries(INNER.map((name) => [name, skull.children.find((part) => part.name === name) as THREE.Mesh])) as Record<Inner, THREE.Mesh>
  const dress = () => {
    begun = true
    for (const name of INNER) {
      const part = own.mouth.parts[name], mesh = meshes[name]
      mesh.geometry.dispose()
      mesh.geometry = geometry({ positions: part.positions.slice(), indices: part.indices }, inMouth(name, part))
      mesh.userData.fitted = true
    }
    jaw = 0
  }
  /** the lower row, its gum and the tongue hang on the jaw */
  const drop = (weight: number) => {
    if (weight === jaw) return
    jaw = weight
    for (const name of INNER) if (name !== 'upper') {
      const place = meshes[name].geometry.getAttribute('position') as THREE.BufferAttribute, from = own.mouth.parts[name].positions, by = muscles.jaw[name], share = weight * at.size
      for (let i = 0; i < from.length; i++) place.array[i] = from[i] + share * by[i]
      place.needsUpdate = true
    }
  }
  const both = (moves: Expression, name: string) => Math.max(moves[`${name}_l`] ?? 0, moves[`${name}_r`] ?? 0)
  return {
    /** how much of a deep fall the lids take part in */
    lids: feeling.mouth.lids,
    /** The mouth takes its place, for a face that was made ready beside another one. */
    begin: dress,
    /** Says whether anything changed. `shut` is how far the lids are down: a lid that is shut is not held up as well. `stirred`: the lids have moved since. */
    show(moves: Expression, shut: number, stirred: boolean): boolean {
      const next = Float32Array.from(names, (name) => (moves[name] ?? 0) * (name.startsWith('upper_lid_raiser') ? 1 - shut : 1))
      if (last && next.every((v, i) => Math.abs(v - last![i]) < EVEN) && ((shut === down && !stirred) || !stirs)) return false
      last = next
      down = shut
      stirs = next.some((v) => v > EVEN)
      up = RAISES * both(moves, 'upper_lid_raiser') * (1 - shut)
      wear(skin.points, skin.mix(next, shut, stirs ? lidded() : undefined))
      drop(moves.jaw_drop ?? 0)
      parted = skin.parted() > PARTED
      lips.tell(skin.rim())
      for (const { carry, on } of hung.values()) on.carry(carry())
      return true
    },
    /** whether something is to be seen between the lips */
    open: () => parted,
    raised: () => up,
    /** From now on these points go along with the skin under the root of each. */
    carry(name: string, { positions, indices }: { positions: Float32Array; indices?: Uint32Array }, on: { carry(by?: Carried): void }) {
      const { carry } = skin.carrier(positions, indices ? rootsOf(positions.length / 3, indices) : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i), name === 'hair-lashes')
      hung.set(name, { carry, on })
      last = undefined
    },
    /** What hung on the skin is where it was: all of it, or only these. */
    release(names = [...hung.keys()]) {
      for (const name of names) {
        hung.get(name)?.on.carry()
        hung.delete(name)
      }
      last = undefined
    },
    reshape(next: Head) {
      own = placed(own, at, next)
      at = next
      skin.rest(next.worn.positions, next.size)
      if (begun) dress()
      last = undefined
    },
    handOver: (): Felt => ({ at: (next) => placed(own, at, next) }),
  }
}
