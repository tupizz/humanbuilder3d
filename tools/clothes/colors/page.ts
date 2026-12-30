/** The page that dresses ten people and counts the shader programs that takes. Driven by tools/clothes/colors.ts, which also puts it into older commits, so it uses only what `People` has had all along. */
import * as THREE from 'three/webgpu'
import { People, type Clothes, type Human } from '../../../src/three/people.ts'

const WIDTH = 1500, HEIGHT = 900, MANY = 10
/** ten shirts and ten pairs of trousers, no color twice */
const PAIRS: Required<Clothes>[] = [
  ['#7a2e2e', '#38445a'], ['#54677f', '#6e6252'], ['#2e7a4a', '#20242b'], ['#c4b69e', '#45464a'], ['navy', '#b9a77c'],
  ['#e0b23c', '#5b3a29'], ['white', '#1c3f5e'], ['black', '#8b8f94'], ['#d35f8d', '#3f4a2f'], ['#4b3a78', '#d9d4c7'],
].map(([shirt, trousers]) => ({ shirt, trousers }))
const ANA = { seed: 7, sex: 'female', height: 1.68, weight: 64 } as const

/** What the browser was asked to compile, counted by the driver before three.js is there, and what was sent to the workers. */
interface Asked { shaders: number; pipelines: number; sent: number }
const { ASKED } = globalThis as unknown as { ASKED: Asked }
/** What three.js holds: all programs, and the pipelines and fragment shaders of cloth, which alone has both of these attributes. */
interface Held { caches: Map<string, { vertexProgram?: { code: string }; fragmentProgram?: { code: string } }> }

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
const people = await People.create({ renderer, camera }), humans: Human[] = []
world.add(people.object)

const draw = () => renderer.render(world, camera)
const all = () => { camera.position.set(0, 1.9, 9.2); camera.lookAt(0, 0.95, 0); camera.updateMatrixWorld() }
/** from the chin to the knees of the two in the middle of the front row, so near that thread and seams show */
const near = () => { camera.position.set(0, 1.25, 3.2); camera.lookAt(0, 0.98, 0.7); camera.updateMatrixWorld() }
const count = () => {
  const cloth = [...(renderer as unknown as { _pipelines: Held })._pipelines.caches.values()].filter(({ vertexProgram: v }) => v && /\bcut\b/.test(v.code) && /\brest\b/.test(v.code))
  return { programs: renderer.info.memory.programs, cloth: cloth.length, clothFragments: new Set(cloth.map((p) => p.fragmentProgram)).size, ...ASKED }
}
export type Count = ReturnType<typeof count>
const board = document.createElement('canvas'), brush = board.getContext('2d', { willReadFrequently: true })!
async function shot() {
  draw()
  const picture = new Image()
  // a canvas of WebGPU copied straight onto another one is black where there is no graphics card
  picture.src = renderer.domElement.toDataURL()
  await picture.decode()
  Object.assign(board, { width: WIDTH, height: HEIGHT })
  brush.drawImage(picture, 0, 0)
  const { data } = brush.getImageData(0, 0, WIDTH, HEIGHT)
  let text = ''
  for (let i = 0; i < data.length; i += 32768) text += String.fromCharCode(...data.subarray(i, i + 32768))
  return btoa(text)
}

const stage = {
  ready: true, width: WIDTH, height: HEIGHT, backend: (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2',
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
      draw()
      counts.push(count())
    }
    return counts
  },
  /** Everybody in the colors of `ten`, from whatever they have on: what each change made the browser compile and the workers do, how long it took until it was drawn, and whether the body stayed. */
  async recolor() {
    const out: { before: Count; after: Count; ms: number; stayed: boolean }[] = []
    for (const [i, human] of humans.entries()) {
      const before = count(), body = human.object.children[0], begun = performance.now()
      await people.change(human, {}, PAIRS[i])
      draw()
      out.push({ before, ms: performance.now() - begun, after: count(), stayed: human.object.children[0] === body })
    }
    return out
  },
  /** Both views, once everybody's clothes have learnt and lie still. */
  async pictures() {
    await Promise.all(humans.map((human) => human.ready))
    for (let i = 0; i < 3; i++) {
      for (const view of [all, near]) { view(); people.step(1 / 60); draw() }
      await new Promise((next) => setTimeout(next, 500))
    }
    people.step(1 / 60)
    const out: Record<string, string> = {}
    for (const [name, view] of Object.entries({ all, near })) {
      view()
      draw()
      people.step(0)
      out[name] = await shot()
    }
    return out
  },
}
declare global { interface Window { colors: typeof stage } }
window.colors = stage
