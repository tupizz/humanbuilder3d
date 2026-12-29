/** Where a surface reads the shadow of a lamp, so that a coarse shadow map draws no stripes on it. */
import * as THREE from 'three/webgpu'
import { float, Fn, normalWorldGeometry, positionWorld, uniform } from 'three/tsl'

type F = THREE.Node<'float'>
type V3 = THREE.Node<'vec3'>

/** Texels of the shadow map that a point stands off its own surface, and the most in meters */
const TEXELS = 2, MOST = 0.06

/**
 * For `receivedShadowPositionNode`: the point moved along `out` by some texels of the coarsest map that falls on it.
 * What a light brings as `normalBias` counts, so a light that was set with care changes nothing.
 */
export const offSurface = (out: V3 = normalWorldGeometry as unknown as V3) => Fn((builder: THREE.NodeBuilder) => {
  let far = float(0) as F
  for (const light of (builder as unknown as { lightsNode: { getLights(): THREE.Light[] } }).lightsNode.getLights()) {
    const { shadow } = light as THREE.DirectionalLight
    if (!light.castShadow || !shadow) continue
    // meters a texel covers, for a lamp one meter away
    const texel = uniform(0).onRenderUpdate(() => 2 / (shadow.camera.projectionMatrix.elements[5] || 1) / shadow.mapSize.y), had = uniform(0).onRenderUpdate(() => shadow.normalBias)
    const at = uniform(new THREE.Vector3()).onRenderUpdate((_, self) => void self.value.setFromMatrixPosition(light.matrixWorld))
    const size = shadow.camera instanceof THREE.OrthographicCamera ? texel : texel.mul(positionWorld.distance(at))
    far = far.max(size.mul(TEXELS).sub(had)) as F
  }
  return positionWorld.add(out.mul(far.clamp(0, MOST)))
})() as unknown as V3
