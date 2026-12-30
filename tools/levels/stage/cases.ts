/**
 * What pages do around people whom no camera sees, in the studio of the library: a picture before the first of the studio, a scene that is turned, meshes that have no bones, somebody else in the place of one of twelve,
 * a mirror, and a bundle. `?gl` draws with WebGL 2. Driven by tools/levels/cases.ts.
 */
import * as THREE from 'three/webgpu'
import { reflector } from 'three/tsl'
import { createPerson } from '../../../src/human/fields.ts'
import { People, type Human } from '../../../src/three/people.ts'
import { createStudio } from '../../../src/three/studio.ts'
import type { Level } from '../../../src/render/levels.ts'
import type { OnStage } from '../../../src/viewer/person/figure.ts'
import { BUILDS, CAST } from './cast.ts'

const gl = new URLSearchParams(location.search).has('gl'), canvas = document.querySelector('canvas')!, studio = await createStudio(canvas, { forceWebGL: gl }), { renderer, scene, camera } = studio
// the pictures of the studio are asked for one by one, each a sixtieth of a second after the last, so that two versions of the library draw the same
const loop = renderer.getAnimationLoop()!
await renderer.setAnimationLoop(null)
let clock = 1000
performance.now = () => clock
const people = await People.create({ renderer }), levels = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE
studio.onFrame((ms) => people.update(ms))
const shot = () => canvas.toDataURL('image/png')
/** how often the skin of somebody was worked out so far */
const worked = (human: Human) => (levels[human.person.seed].body.live as THREE.InterleavedBuffer).version
const eye = new THREE.Vector3(), at = new THREE.Vector3()
/** The next pictures of the studio, from `from` towards `to`, both in the world, and wide enough for whole people. The controls would bring the camera back, so it is set after them. */
let from: [number, number, number] = [0, 1.5, 4], to: [number, number, number] = [0, 0.9, 0]
const place = () => { camera.fov = 52; camera.updateProjectionMatrix(); camera.position.copy(eye.set(...from)); camera.lookAt(at.set(...to)); camera.updateMatrixWorld() }
const render = renderer.render.bind(renderer)
renderer.render = (what, by) => { if (by === camera) place(); return render(what, by) }
const goes = (pictures: number) => { for (let i = 0; i < pictures; i++) loop((clock += 1000 / 60)) }
const said: Record<string, unknown> = { backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2' }
/** How often each was worked out while something went on. */
const counts = (all: Human[], act: () => void) => { const was = all.map(worked); act(); return all.map((human, i) => worked(human) - was[i]) }
const adds = async (who: (typeof CAST)[number], spot: [number, number, number], facing = 0) => { const human = await people.add(who, { at: spot, facing }); await human.ready; levels[human.person.seed].level.fixed = 0 as Level; return human }
const BEHIND: [number, number, number] = [0, 0, 6.2]

const cases: Record<string, (all: Record<string, string>) => Promise<void> | void> = {
  /** The page draws the scene itself before the studio has drawn anything: empty, then with somebody in the picture and somebody behind the camera, then the other way round. */
  async first(all) {
    renderer.render(scene, camera)
    all['first-empty'] = shot()
    scene.add(people.object)
    const [ana, ben] = await Promise.all([adds(CAST[1], [0, 0, 0]), adds(CAST[0], BEHIND, Math.PI)])
    ana.do('walk', { heading: 0.5 })
    ben.do('walk', { heading: Math.PI })
    for (let i = 0; i < 40; i++) people.step(1 / 60)
    renderer.render(scene, camera)
    all['first-front'] = shot()
    for (let i = 0; i < 20; i++) people.step(1 / 60)
    to = [0, 0.9, 8]
    renderer.render(scene, camera)
    all['first-back'] = shot()
    goes(3)
    all['first-studio'] = shot()
    for (const human of [ana, ben]) human.stop()
  },
  /** The whole scene lies somewhere else, and turns: who is in the picture is asked in the world. */
  turned(all) {
    const [ana, ben] = people.humans.values()
    scene.position.set(1.5, 0.25, -1)
    scene.rotation.y = 2.4
    ana.place({ at: [0, 0, 0], facing: 0 })
    ben.place({ at: [0, 0, 5], facing: 0 })
    scene.updateMatrixWorld()
    const where = (human: Human): [number, number, number] => { const p = scene.localToWorld(new THREE.Vector3(...human.at)); return [p.x, p.y + 0.9, p.z] }
    const near = (human: Human): void => { const [x, y, z] = where(human); from = [x + 2.6, y + 0.5, z + 2.2]; to = [x, y, z] }
    for (const human of [ana, ben]) human.do('walk', { heading: 0 })
    near(ana)
    goes(3)
    said.turned = counts([ana, ben], () => goes(12))
    near(ana)
    goes(1)
    all['turned-one'] = shot()
    near(ben)
    goes(1)
    all['turned-other'] = shot()
    scene.rotation.y = 0.7
    scene.updateMatrixWorld()
    near(ana)
    goes(1)
    all['turned-further'] = shot()
    scene.position.set(0, 0, 0)
    scene.rotation.y = 0
    for (const human of [ana, ben]) human.stop()
    from = [0, 1.5, 4]
    to = [0, 0.9, 0]
  },
  /** Meshes without bones that nobody sees, in the scene, among the people, in somebody and on a hand; one of them throws a shadow once it is shown. */
  hidden(all) {
    const [ana, ben] = people.humans.values(), box = () => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardNodeMaterial({ color: '#b8956a' })); mesh.visible = false; mesh.castShadow = true; return mesh }
    const boxes = [box(), box(), box(), box(), box()]
    ana.place({ at: [0, 0, 0], facing: 0 })
    ben.place({ at: BEHIND, facing: Math.PI })
    scene.children.unshift(...[boxes[0]].map((mesh) => { scene.add(mesh); return scene.children.pop()! }))
    people.object.add(boxes[1])
    ana.object.add(boxes[2])
    ben.object.getObjectByName('hand_r')!.add(boxes[3])
    ana.object.children[0].add(boxes[4])
    ana.do('walk', { heading: 0.4 })
    ben.do('walk', { heading: Math.PI - 0.4 })
    goes(3)
    said.hidden = counts([ana, ben], () => goes(12))
    all['hidden-front'] = shot()
    to = [0, 0.9, 8]
    goes(1)
    all['hidden-back'] = shot()
    boxes[3].visible = true
    goes(1)
    all['hidden-shown'] = shot()
    for (const mesh of boxes) mesh.removeFromParent()
    to = [0, 0.9, 0]
    for (const human of [ana, ben]) human.stop()
  },
  /** A mirror in front of the camera shows who walks behind it. */
  mirror(all) {
    const [ana, ben] = people.humans.values(), glass = reflector(), wall = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.4), new THREE.MeshBasicNodeMaterial({ colorNode: glass }))
    wall.position.set(0, 1.2, -0.6)
    wall.add(glass.target)
    scene.add(wall)
    ana.place({ at: [1.3, 0, 0.6], facing: 0.4 })
    ben.place({ at: [-0.6, 0, 5.6], facing: Math.PI })
    ben.do('walk', { heading: Math.PI + 0.9 })
    goes(3)
    said.mirror = counts([ana, ben], () => goes(12))
    all.mirror = shot()
    wall.removeFromParent()
    wall.geometry.dispose()
    ben.stop()
  },
  /** One of twelve becomes somebody else in the picture and one behind the camera; another is taken out and somebody new comes in. */
  async swapped(all) {
    const spots = CAST.map((_, i): [number, number, number] => (i % 2 ? [((i >> 1) - 2.5) * 0.75, 0, 8.4] : [((i >> 1) - 2.5) * 0.75, 0, -0.6])), humans = [...people.humans.values()].reverse()
    humans.forEach((human, i) => human.place({ at: spots[i], facing: i % 2 ? Math.PI : 0 }))
    humans.push(...await Promise.all(CAST.slice(2).map((one, i) => adds(one, spots[i + 2], i % 2 ? Math.PI : 0))))
    goes(4)
    said.twelve = counts(humans, () => goes(4))
    for (const i of [4, 5]) {
      await people.change(humans[i], createPerson(BUILDS[i]))
      await humans[i].ready
      levels[humans[i].person.seed].level.fixed = 0 as Level
    }
    for (const i of [6, 7]) {
      people.remove(humans[i])
      humans[i] = await adds(BUILDS[i - 6], spots[i], i % 2 ? Math.PI : 0)
    }
    for (const i of [4, 5, 6, 7]) humans[i].do('walk', { heading: i % 2 ? Math.PI : 0 })
    goes(4)
    said.swapped = counts(humans, () => goes(10))
    all['swapped-front'] = shot()
    to = [0, 0.9, 8]
    goes(1)
    all['swapped-back'] = shot()
    to = [0, 0.9, 0]
    for (const human of humans.slice(2)) people.remove(human)
  },
  /** Somebody in a bundle, which three.js draws again without asking anybody. */
  bundle(all) {
    const [ana, ben] = people.humans.values(), bundle = new THREE.BundleGroup()
    scene.add(bundle)
    bundle.add(ben.object)
    ana.place({ at: [0, 0, 0], facing: 0 })
    ben.place({ at: BEHIND, facing: Math.PI })
    ben.do('walk', { heading: Math.PI - 0.4 })
    goes(3)
    said.bundle = counts([ana, ben], () => goes(12))
    to = [0, 0.9, 8]
    goes(1)
    all.bundle = shot()
    people.object.add(ben.object)
    bundle.removeFromParent()
  },
}
const stage = {
  ready: true, names: Object.keys(cases), said,
  async show(name: string) { const all: Record<string, string> = {}; await cases[name](all); return all },
}
declare global { interface Window { cases: typeof stage } }
window.cases = stage
