/** The page that dresses ten people and counts the shader programs that takes. Driven by tools/clothes/colors.ts, which also puts it into older commits, so it uses only what `People` has had all along. */
import * as THREE from 'three/webgpu'
import { People, type Human } from '../../../src/three/people.ts'
import type { Figure } from '../../../src/viewer/person/figure.ts'
import { ANA, backendOf, counted, PAIRS, picture, versionOf, type Count, type Pictures } from './look.ts'

const WIDTH = 1500, HEIGHT = 900, MANY = 10
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: new URLSearchParams(location.search).has('gl') })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.setPixelRatio(1)
renderer.setSize(WIDTH, HEIGHT)
await renderer.init()
document.body.append(renderer.domElement)

const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, WIDTH / HEIGHT, 0.3, 60), sun = new THREE.DirectionalLight('#fff0dc', 3), floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#9b978f', roughness: 1 }))
world.background = new THREE.Color('#b9cbd6')
floor.receiveShadow = sun.castShadow = true
sun.position.set(3, 7, 6)
sun.shadow.mapSize.setScalar(2048)
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 })
world.add(floor, sun, new THREE.HemisphereLight('#dfeaf2', '#8d8272', 1.7))
const people = await People.create({ renderer, camera }), humans: Human[] = [], versions: Figure['level'][] = []
world.add(people.object)

const draw = () => renderer.render(world, camera)
const all = () => { camera.position.set(0, 1.9, 9.2); camera.lookAt(0, 0.95, 0); camera.updateMatrixWorld() }
/** from the chin to the knees of the two in the middle of the front row, so near that thread and seams show */
const near = () => { camera.position.set(0, 1.25, 3.2); camera.lookAt(0, 0.98, 0.7); camera.updateMatrixWorld() }
const count = () => counted(renderer)

const stage = {
  ready: true, backend: backendOf(renderer),
  /**
   * Ten people one after the other, each drawn before the next comes, with what there is to count after each. `alike`: ten times the same person in the same clothes.
   * `ten`: the same person in ten pairs of colors. `seeds`: ten seeds in what each took from the wardrobe.
   */
  async dress(how: 'alike' | 'ten' | 'seeds', shift = 0) {
    all()
    draw()
    const counts = [count()]
    for (let i = 0; i < MANY; i++) {
      const clothes = how === 'alike' ? PAIRS[0] : how === 'ten' ? PAIRS[(i + shift) % MANY] : undefined, row = i < 5 ? 0 : 1
      humans.push(await people.add(how === 'seeds' ? { seed: i + 1 } : ANA, { at: [((i % 5) - 2 + (row ? 0.25 : -0.25)) * 0.95, 0, row ? -0.8 : 0.7], clothes }))
      versions.push(versionOf(humans[i].person.seed))
      draw()
      counts.push(count())
    }
    return counts
  },
  /** Everybody in the colors of `ten`, from whatever they have on: what each change made the browser compile and the workers do, how long `change` took, and whether the body stayed. */
  async recolor() {
    const out: { before: Count; after: Count; ms: number; stayed: boolean }[] = []
    for (const [i, human] of humans.entries()) {
      const before = count(), body = human.object.children[0], begun = performance.now()
      await people.change(human, {}, PAIRS[i])
      const ms = performance.now() - begun, stayed = human.object.children[0] === body
      if (!stayed) versions[i] = versionOf(human.person.seed)
      draw()
      out.push({ before, ms, after: count(), stayed })
      // what is left of drawing belongs to no change
      await new Promise((next) => setTimeout(next))
    }
    return out
  },
  /** Both views, everybody in the nearest version, once everybody's clothes have learnt and lie still. */
  async pictures() {
    await Promise.all(humans.map((human) => human.ready))
    for (const version of versions) version.fixed = 0
    for (let i = 0; i < 3; i++) {
      for (const view of [all, near]) { view(); people.step(1 / 60); draw() }
      await new Promise((next) => setTimeout(next, 500))
    }
    people.step(1 / 60)
    const out: Pictures = {}
    for (const [name, view] of Object.entries({ all, near })) {
      view()
      draw()
      people.step(0)
      draw()
      out[name] = await picture(renderer.domElement)
    }
    return out
  },
}
export type Dressing = typeof stage
Object.assign(window, { colors: stage })
