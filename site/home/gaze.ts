/** The person looks at the mouse or the finger, and goes back to their own thoughts once it rests. */
import type { Human, Studio } from 'humanbuilder3d/three'
import { Vector3 } from 'three/webgpu'

/** Meters before the face at which the pointer is taken to be: near enough for the head to turn and not only the eyes. */
const NEAR = 1.3
/** Milliseconds without a movement after which they stop following it. */
const REST = 3500
/** Where the eyes are, as a share of the height. */
const EYES = 0.93

export function createGaze(hero: HTMLElement, canvas: HTMLCanvasElement, { camera }: Studio, human: Human, tall: () => number): void {
  const face = new Vector3(), ray = new Vector3(), ahead = new Vector3()
  let tired = 0
  const follow = ({ clientX, clientY }: PointerEvent) => {
    const { left, top, width, height } = canvas.getBoundingClientRect()
    // the person stands in the middle of the stage, wherever they have walked to
    face.set(0, tall() * EYES, 0)
    camera.getWorldDirection(ahead)
    ray.set(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2, 0.5).unproject(camera).sub(camera.position).normalize()
    const far = (face.sub(camera.position).dot(ahead) - NEAR) / ray.dot(ahead)
    human.look({ at: ray.multiplyScalar(far).add(camera.position).toArray() })
    clearTimeout(tired)
    tired = window.setTimeout(() => human.look(null), REST)
  }
  hero.addEventListener('pointermove', follow)
  hero.addEventListener('pointerdown', follow)
}
