/** The studio of the library with people in it, drawn only when asked. Driven by tools/eyes/same.ts and tools/eyes/look.ts. */
import * as THREE from 'three/webgpu'
import { createStudio } from '../../../src/three/studio.ts'
import { People, type Human } from '../../../src/three/people.ts'
import type { PersonOptions } from '../../../src/human/fields.ts'

const asked = new URLSearchParams(location.search), COUNT = +(asked.get('count') ?? 2)
const studio = await createStudio(document.querySelector('canvas')!, { forceWebGL: asked.has('gl') }), { renderer, scene, camera } = studio
renderer.setPixelRatio(1)
// a page may draw before the studio has drawn its first picture
renderer.render(scene, camera)
renderer.setAnimationLoop(null)
const people = await People.create({ renderer, camera }), RAD = Math.PI / 180
scene.add(people.object)
/** Somebody small, and somebody tall between them and the lamp of the studio; from the third on they stand in rows behind. */
const WHO: PersonOptions[] = [{ seed: 40, sex: 'female', height: 1.42, age: 30, skin: { melanin: 0.1 }, hair: { style: 'crop' } }, { seed: 105, sex: 'male', height: 2.0, age: 30, skin: { melanin: 0.38 }, hair: { style: 'crop' } }]
const humans: Human[] = []
for (let i = 0; i < COUNT; i++) humans.push(await people.add(WHO[i] ?? { seed: 300 + i, skin: { melanin: (i * 0.29) % 1 } }, { at: i === 0 ? [0, 0, 0] : i === 1 ? [-0.386, 0, 0.46] : [((i - 2) % 5) * 0.7 - 1.4, 0, -0.8 - 0.8 * Math.floor((i - 2) / 5)] }))
await Promise.all(humans.map((h) => h.ready))
const still = () => { for (let i = 0; i < 60; i++) people.step(1 / 60) }
still()
export interface View { tall: number; azimuth: number; light: number; who?: number }
const eyeOf = (human: Human) => { human.object.updateWorldMatrix(true, true); let eye!: THREE.Object3D; human.object.traverse((o) => { if (o.name === 'eye0') eye = o }); return eye.getWorldPosition(new THREE.Vector3()) }
const stage = {
  ready: true, studio, people, humans, still, eyeOf, THREE,
  draw: () => renderer.render(scene, camera),
  show({ tall, azimuth, who = 0 }: View): string {
    const at = eyeOf(humans[who])
    studio.look([at.x, at.y, at.z], tall, azimuth)
    stage.draw()
    return renderer.domElement.toDataURL()
  },
  /** The scene as a whole turned and moved by the page, and the camera with it. */
  turned(view: View, degrees: number, by: [number, number, number]): string {
    stage.show(view)
    const was = camera.matrixWorld.clone(), whole = new THREE.Matrix4().makeRotationY(degrees * RAD).setPosition(...by), had = { at: camera.position.clone(), turn: camera.quaternion.clone() }
    scene.position.set(...by)
    scene.rotation.y = degrees * RAD
    camera.position.setFromMatrixPosition(was.premultiply(whole))
    camera.quaternion.setFromRotationMatrix(was)
    stage.draw()
    const picture = renderer.domElement.toDataURL()
    scene.position.set(0, 0, 0)
    scene.rotation.y = 0
    camera.position.copy(had.at)
    camera.quaternion.copy(had.turn)
    return picture
  },
  programs: () => (renderer.info.memory as unknown as { programs: number }).programs,
}
declare global { interface Window { studio: typeof stage } }
window.studio = stage
