/** What the page in WebGPU and the one in WebGL 2 have in common: light, floor, camera, and who is drawn with which net. */
import type * as Three from 'three'
import type { Actor, Eye } from './plan.ts'

/** `THREE` is the one of the page: `three` and `three/webgpu` do not know each other's lights. */
export function set(THREE: Pick<typeof Three, 'Scene' | 'PerspectiveCamera' | 'DirectionalLight' | 'HemisphereLight' | 'Color' | 'Mesh' | 'PlaneGeometry' | 'MeshStandardMaterial'>, scene: string, eye: Eye, aspect: number): { world: Three.Scene; camera: Three.PerspectiveCamera } {
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(eye.fov, aspect, 0.5, 400), sun = new THREE.DirectionalLight(0xfff0dc, 3.2)
  world.background = new THREE.Color(0xb9cbd6)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.bias = -0.0008
  if (scene === 'street') { sun.position.set(-50, 90, -30); sun.target.position.set(0, 0, -75); Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 10, far: 220 }) }
  else { sun.position.set(-6, 12, 9); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }) }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 500), new THREE.MeshStandardMaterial({ color: 0x9b978f, roughness: 1 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  world.add(new THREE.HemisphereLight(0xdfeaf2, 0x8d8272, 1.9), sun, sun.target, ground)
  camera.position.set(...eye.at)
  camera.lookAt(...eye.to)
  return { world, camera }
}

/** Writes the bones of everybody at one moment, `size` numbers each, and says for each net who is drawn with it: the line of the bones and the person, one pair after the other. `swap` is how many pixels tall somebody of 1.70 m is where the simple net takes over. */
export function directed(actors: Actor[], eye: Eye, height: number, swap: number, bones: Float32Array, size: number): (seconds: number) => number[][] {
  const simple = actors.map(() => false), scale = (1.7 * height) / (2 * Math.tan((eye.fov * Math.PI) / 360))
  return (seconds) => {
    const lists: number[][] = [[], []]
    actors.forEach(({ player, person, shift }, i) => {
      player.write(seconds + shift, bones, i * size)
      const pixels = scale / Math.hypot(bones[i * size + 3] - eye.at[0], 0.9 - eye.at[1], bones[i * size + 11] - eye.at[2])
      // a little further out than in, so that nobody flickers between the two
      simple[i] = pixels < swap * (simple[i] ? 1.06 : 1)
      lists[+simple[i]].push(i, person)
    })
    return lists
  }
}
