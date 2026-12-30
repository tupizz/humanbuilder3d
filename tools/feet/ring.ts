/** Twelve people in a ring, seen from above, and a camera that cuts to their other side. Driven by tools/feet/handover.ts. */
import { createStage } from '../../src/render/stage.ts'
import { People } from '../../src/three/people.ts'

const stage = await createStage(document.querySelector('canvas')!), { renderer, scene, camera, controls } = stage, COUNT = 12, WIDE = 1.75
// the light stays where it is in the room, so that nothing but the two shades can change
stage.look([0, 0.7, 0], 3.4, 0)
stage.rig.lock(true)
const from = (degrees: number) => {
  const turn = (degrees * Math.PI) / 180
  camera.position.set(Math.sin(turn) * 11, 8, Math.cos(turn) * 11)
  controls.update()
}
from(0)
const people = await People.create({ renderer, camera })
scene.add(people.object)
await Promise.all(Array.from({ length: COUNT }, (_, i) => {
  const turn = ((i + 0.5) / COUNT) * 2 * Math.PI
  return people.add({ seed: 40 + i, height: 1.7 }, { at: [Math.sin(turn) * WIDE, 0, Math.cos(turn) * WIDE], facing: turn })
}))

let film: string[] | undefined, left = 0, drawn = 0, inside = false, done: ((pictures: string[]) => void) | undefined
const draw = renderer.render.bind(renderer)
renderer.render = (...all) => {
  // the shadow map is drawn by a render within the render: one picture
  if (inside) return draw(...all)
  inside = true
  try { draw(...all) } finally { inside = false }
  drawn++
  if (!film || !left) return
  // a canvas can be read only right after it was drawn
  film.push(renderer.domElement.toDataURL())
  if (!--left) done!(film), (film = undefined)
}
drawn = 0
Object.assign(window, { RING: {
  /** pictures drawn since everybody stands in the ring */
  drawn: () => drawn,
  /** So many pictures in a row from the cut on, by a camera that then stands still. */
  cut: (degrees: number, pictures: number) => new Promise<string[]>((yes) => { [film, left, done] = [[], pictures, yes]; from(degrees) }),
} })
