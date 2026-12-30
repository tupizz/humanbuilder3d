/** The bones that hold each point of a mesh, as the graphics card gets them: 12 bytes a point, where whole numbers and shares of 32 bits take 32. */
import * as THREE from 'three/webgpu'

/** The largest whole number of 16 bits. In 8 bits the shares are too coarse: the leg of somebody who crouches would lie up to 1.2 mm from where the CPU takes it to be. */
const ONE = 65535

/** Shares in steps of `1 / ONE`. What rounding leaves over goes to the largest of the four, so that they still make one whole. Some points of the neck come with a share a hair below nothing, which has no such step: they get none. */
function inSteps(weights: ArrayLike<number>): Uint16Array {
  const out = new Uint16Array(weights.length)
  for (let v = 0; v < out.length; v += 4) {
    let left = ONE, most = v
    for (let k = v; k < v + 4; k++) {
      left -= out[k] = Math.round(Math.max(0, weights[k]) * ONE)
      if (weights[k] > weights[most]) most = k
    }
    out[most] += left
  }
  return out
}

/**
 * Lets bones hold the points of `geometry`: four of them a point, by number, with shares that sum to one. Skin, head, clothes and hair all go through this, so
 * that everybody is drawn by the same programs. It copies both lists: what is worked out on the CPU goes on with the full shares.
 */
export function boned(geometry: THREE.BufferGeometry, skinIndex: ArrayLike<number>, skinWeight: ArrayLike<number>): void {
  // On the way to WebGPU three.js makes 32 bits of whole numbers of 8 and 16, unless they are interleaved or normalized. WebGL 2 is told that these stay whole numbers.
  const bones = new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(Uint8Array.from(skinIndex), 4), 4, 0)
  geometry.setAttribute('skinIndex', Object.assign(bones, { gpuType: THREE.IntType }))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(inSteps(skinWeight), 4, true))
}
