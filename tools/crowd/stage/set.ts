/** What the page of `Crowd` and the one with a WebGLRenderer have in common: light, floor and camera. */
import type * as Three from 'three'
import type { View } from './plan.ts'

/** `THREE` is the one of the page: `three` and `three/webgpu` do not know each other's lights. */
export function set(THREE: Pick<typeof Three, 'Scene' | 'PerspectiveCamera' | 'DirectionalLight' | 'HemisphereLight' | 'Color' | 'Mesh' | 'PlaneGeometry' | 'MeshStandardMaterial'>, scene: string, view: View, aspect: number, shadow = 4096): { world: Three.Scene; camera: Three.PerspectiveCamera } {
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(view.fov, aspect, 0.5, 400), sun = new THREE.DirectionalLight(0xfff0dc, 3.2)
  world.background = new THREE.Color(0xb9cbd6)
  sun.castShadow = true
  sun.shadow.mapSize.set(shadow, shadow)
  sun.shadow.bias = -0.0008
  if (scene === 'street') { sun.position.set(-50, 90, -30); sun.target.position.set(0, 0, -75); Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 10, far: 220 }) }
  else { sun.position.set(-6, 12, 9); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }) }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 500), new THREE.MeshStandardMaterial({ color: 0x9b978f, roughness: 1 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  world.add(new THREE.HemisphereLight(0xdfeaf2, 0x8d8272, 1.9), sun, sun.target, ground)
  camera.position.set(...view.at)
  camera.lookAt(...view.to)
  return { world, camera }
}
