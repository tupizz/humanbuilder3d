/** The ball on the page: a painted sphere made here, that turns as it rolls. */
import * as THREE from 'three/webgpu'
import { color, float, mix, positionLocal, smoothstep } from 'three/tsl'
import { RADIUS } from '../../life/ball.ts'

export function ballMesh() {
  const geometry = new THREE.SphereGeometry(RADIUS, 40, 28)
  const material = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4 })
  // one light band, so that turning is seen
  const band = smoothstep(float(0.024), float(0.027), positionLocal.y.abs())
  material.colorNode = mix(color(0xf2ead9), color(0xc23b22), band)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.rotation.set(0.5, 0, 0.35)
  const axis = new THREE.Vector3(), turn = new THREE.Quaternion()
  let last: [number, number] | undefined
  return {
    object: mesh,
    move(x: number, z: number) {
      if (last) {
        const dx = x - last[0], dz = z - last[1], far = Math.hypot(dx, dz)
        if (far > 1e-7) mesh.quaternion.premultiply(turn.setFromAxisAngle(axis.set(dz / far, 0, -dx / far), far / RADIUS))
      }
      last = [x, z]
      mesh.position.set(x, RADIUS, z)
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
