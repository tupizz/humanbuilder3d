/** How big something is in the picture. */
import * as THREE from 'three/webgpu'

const eye = new THREE.Vector3()

/** Pixels that a meter of somebody covers, in a picture `tall` pixels high: `at` is a place on them in the world, and `matrix` belongs to anything of theirs, because their group may have a size of its own. The camera may hang in a group too. */
export function pixelsPerMeter(at: THREE.Vector3, matrix: THREE.Matrix4, camera: THREE.PerspectiveCamera, tall: number): number {
  return (matrix.getMaxScaleOnAxis() * camera.projectionMatrix.elements[5] * tall) / (2 * at.distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)))
}
