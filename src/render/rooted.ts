/** Hair that lies on the skin or on a shirt goes along with the folds of the neck and with the cloth, which no bone carries. */
import * as THREE from 'three/webgpu'
import type { Roots } from '../person/whole.ts'
import type { Carried } from './lidded.ts'

/** Less than this is not worth sending to the graphics card, metres. */
const STILL = 0.0001

/** `offset` is how far each point it lies on has moved, 3 per vertex; `follow` goes after that has taken its pose. `carry` tells what the moves of the face add. */
export function rooted(mesh: THREE.Mesh, { on, share }: Roots, offset: Float32Array): { follow(): void; carry(by?: Carried): void; reshape(positions: Float32Array): void } {
  const { geometry } = mesh, rest = (geometry.getAttribute('position').array as Float32Array).slice(), place = new THREE.BufferAttribute(rest.slice(), 3), now = place.array
  place.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', place)
  const folding = [...on.keys()].filter((v) => share[v] > 0)
  let moving = Uint32Array.from(folding), next = new Float32Array(moving.length * 3), carried: Carried | undefined, slots: Int32Array | undefined
  const follow = () => {
    let most = 0
    for (let i = 0, n = 0; i < moving.length; i++) for (let k = 0, v = moving[i], from = on[v] * 3, slot = slots ? slots[v] : -1; k < 3; k++, n++) {
      next[n] = rest[v * 3 + k] + share[v] * offset[from + k] + (slot < 0 ? 0 : carried!.by[slot * 3 + k])
      const by = Math.abs(next[n] - now[v * 3 + k])
      if (by > most) most = by
    }
    if (most < STILL) return
    for (let i = 0, n = 0; i < moving.length; i++) for (let k = moving[i] * 3; k < moving[i] * 3 + 3; k++) now[k] = next[n++]
    place.needsUpdate = true
  }
  return {
    follow,
    carry(by) {
      if (by && by.points !== carried?.points) {
        slots = new Int32Array(share.length).fill(-1)
        by.points.forEach((v, i) => (slots![v] = i))
        moving = Uint32Array.from(new Set([...folding, ...by.points]))
        next = new Float32Array(moving.length * 3)
      }
      if (by) carried = by
      else carried?.by.fill(0)
      follow()
    },
    reshape(positions) {
      rest.set(positions)
      now.set(positions)
      place.needsUpdate = true
      follow()
    },
  }
}
