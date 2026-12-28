/** Hair that lies on the skin or on a shirt goes along with the folds of the neck and with the cloth, which no bone carries. */
import * as THREE from 'three/webgpu'
import type { Roots } from '../person/whole.ts'

/** Less than this is not worth sending to the graphics card, metres. */
const STILL = 0.0001

/** `offset` is how far each point it lies on has moved, 3 per vertex; `follow` goes after that has taken its pose. */
export function rooted(mesh: THREE.Mesh, { on, share }: Roots, offset: Float32Array): { follow(): void; reshape(positions: Float32Array): void } {
  const { geometry } = mesh, rest = (geometry.getAttribute('position').array as Float32Array).slice(), place = new THREE.BufferAttribute(rest.slice(), 3), now = place.array
  place.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', place)
  const moving = [...on.keys()].filter((v) => share[v] > 0)
  const follow = () => {
    let most = 0
    for (const v of moving) for (let k = 0; k < 3; k++) most = Math.max(most, Math.abs(rest[v * 3 + k] + share[v] * offset[on[v] * 3 + k] - now[v * 3 + k]))
    if (most < STILL) return
    for (const v of moving) for (let k = 0; k < 3; k++) now[v * 3 + k] = rest[v * 3 + k] + share[v] * offset[on[v] * 3 + k]
    place.needsUpdate = true
  }
  return {
    follow,
    reshape(positions) {
      rest.set(positions)
      now.set(positions)
      place.needsUpdate = true
      follow()
    },
  }
}
