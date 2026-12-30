/** The bones that hold each point of a mesh, as the graphics card gets them: 12 bytes a point, where whole numbers and shares of 32 bits take 32. */
import * as THREE from 'three/webgpu'

/** The largest whole number of 16 bits with a sign. In 8 bits the shares are too coarse: the leg of somebody who crouches would lie more than a millimetre from where the CPU takes it to be. */
const ONE = 32767

/**
 * Shares in steps of `1 / ONE`. The largest of the four takes what rounding leaves over, so that they still make one whole.
 * Some points of the neck have a share a little below nothing, and so another above one. More than one whole has no such step: then those below nothing give way.
 */
function inSteps(weights: ArrayLike<number>): Int16Array {
  const out = new Int16Array(weights.length)
  for (let v = 0; v < out.length; v += 4) {
    let most = v, left = ONE
    for (let k = v + 1; k < v + 4; k++) if (weights[k] > weights[most]) most = k
    for (let k = v; k < v + 4; k++) if (k !== most) left -= out[k] = Math.round(weights[k] * ONE)
    for (let k = v; left > ONE; k++) if (out[k] < 0) {
      const back = Math.min(left - ONE, -out[k])
      out[k] += back
      left -= back
    }
    out[most] = left
  }
  return out
}

/**
 * Lets bones hold the points of `geometry`: four of them a point, by number up to 255, with shares that sum to one. It copies both lists: what is worked out
 * on the CPU goes on with the full shares. How far that puts anybody's skin and clothes off is what tools/bones/places.ts measures: 0.04 mm at most.
 */
export function boned(geometry: THREE.BufferGeometry, skinIndex: ArrayLike<number>, skinWeight: ArrayLike<number>): void {
  // On the way to WebGPU three.js makes 32 bits of whole numbers of 8 and 16, unless they are interleaved or normalized, and its program key holds the type:
  // made wide on the first picture, they would have the second person compile again. In WebGL 2 the shader reads them as numbers and makes them whole again;
  // `gpuType` would only tell the shader of whole numbers and not the buffer, and then nothing is drawn.
  geometry.setAttribute('skinIndex', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(Uint8Array.from(skinIndex), 4), 4, 0))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(inSteps(skinWeight), 4, true))
}
