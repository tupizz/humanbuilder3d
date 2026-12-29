/** How big something is in the picture. */
import * as THREE from 'three/webgpu'

const eye = new THREE.Vector3(), screen = new THREE.Vector2()

/** How many pixels high the picture is that is being drawn: a poster, a mirror or a portrait has a size of its own. */
export const tallOf = (renderer: Pick<THREE.WebGPURenderer, 'getRenderTarget' | 'getDrawingBufferSize'>): number => renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(screen).y
/** Whether this is the map of a lamp and no picture. The camera of a spot light would pass for somebody who stands there. */
export const isShadow = (scene: THREE.Object3D): boolean => !!((scene as THREE.Scene).overrideMaterial as { isShadowPassMaterial?: boolean } | null | undefined)?.isShadowPassMaterial

/** Pixels that a meter of somebody covers, in a picture `tall` pixels high: `at` is a place on them in the world, and `matrix` belongs to anything of theirs, because their group may have a size of its own. The camera may hang in a group too. */
export function pixelsPerMeter(at: THREE.Vector3, matrix: THREE.Matrix4, camera: THREE.PerspectiveCamera, tall: number): number {
  // a CubeCamera looks at a world that is upside down, so its height comes negative
  return (matrix.getMaxScaleOnAxis() * Math.abs(camera.projectionMatrix.elements[5]) * tall) / (2 * at.distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)))
}
