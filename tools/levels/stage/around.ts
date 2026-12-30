/** Eight people around a camera that turns once in the middle of them, while those behind it take a box, climb some stairs or crouch. The sun stands low, so shadows of people out of the picture fall into it. Driven by tools/levels/around.ts. */
import * as THREE from 'three/webgpu'
import type { Job } from '../../../src/human/act.ts'
import { People, type Human } from '../../../src/three/people.ts'
import type { OnStage } from '../../../src/viewer/person/figure.ts'
import type { Level } from '../../../src/render/levels.ts'
import { CAST } from './cast.ts'

const asked = new URLSearchParams(location.search), WIDTH = 960, HEIGHT = 540, near = asked.has('near')
const renderer = new THREE.WebGPURenderer({ antialias: true })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.setPixelRatio(1)
renderer.setSize(WIDTH, HEIGHT)
await renderer.init()
document.body.append(renderer.domElement)

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, WIDTH / HEIGHT, 0.1, 100), grey = new THREE.MeshStandardNodeMaterial({ color: '#9b978f', roughness: 1 }), wood = new THREE.MeshStandardNodeMaterial({ color: '#b8956a', roughness: 0.8 })
scene.background = new THREE.Color('#b9cbd6')
const block = (material: THREE.Material, size: readonly [number, number, number]) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); return mesh }
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), grey), sun = new THREE.DirectionalLight('#fff0dc', 3)
floor.receiveShadow = true
sun.position.set(-14, 9, -10)
sun.castShadow = true
sun.shadow.mapSize.setScalar(2048)
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 })
scene.add(floor, sun, new THREE.HemisphereLight('#dfeaf2', '#8d8272', 1.7))

const people = await People.create({ renderer, camera }), levels = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE
scene.add(people.object)
await Promise.all([people.bring('crouch'), people.bring('stairs')])
const RING = 3.4, spot = (i: number, r = RING, aside = 0): [number, number, number] => { const a = (i * Math.PI) / 4 + aside; return [r * Math.sin(a), 0, r * Math.cos(a)] }
await people.prepare(CAST.slice(0, 8), { scene })
const humans: Human[] = await Promise.all(CAST.slice(0, 8).map((one, i) => people.add(one, { at: spot(i), facing: (i * Math.PI) / 4 + Math.PI })))
if (near) for (const human of humans) levels[human.person.seed].level.fixed = 0 as Level

const BOX = { size: [0.34, 0.28, 0.28], mass: 6 } as const, CUP = { size: [0.07, 0.1, 0.07], mass: 0.3 } as const
type Acts = (() => Job)[]
/** What each of them does, one after the other, seen or not. */
const acts = humans.map((human, i): Acts => {
  const to = (r: number, aside = 0) => () => human.do('walk', { to: spot(i, r, aside) }), round: Acts = [to(RING, 0.3), to(RING, -0.3)]
  return [
    [], [...round, ...round],
    [() => human.do('take', { thing: BOX }), to(RING - 0.7), () => human.do('put')],
    [() => human.do('stairs', { direction: 'up', count: 4 })],
    [() => human.do('crouch')],
    [() => human.do('take', { thing: BOX, to: 'shoulder' }), to(RING + 0.6)],
    [() => human.do('take', { thing: CUP, to: 'hand' }), ...round],
    [() => human.do('turn', { to: 0 }), ...round],
  ][i]
}), jobs: (Job | undefined)[] = humans.map(() => undefined), things = humans.map(() => undefined as THREE.Mesh | undefined), flights: THREE.Mesh[] = []
function go(seconds: number) {
  people.step(seconds)
  humans.forEach((human, i) => {
    if (jobs[i]?.status !== 'running' && acts[i].length) jobs[i] = acts[i].shift()!()
    const { has } = human
    if (has) {
      const thing = (things[i] ??= block(wood, has.thing.size as unknown as [number, number, number]))
      thing.position.set(...has.at)
      thing.quaternion.set(...has.turn)
    }
    if (human.stairs.length && !flights.length) for (const { at: [x, y, z], facing, riser, tread, count } of human.stairs) for (let k = 0; k < count; k++) {
      const step = block(grey, [1, riser, tread])
      step.position.set(x + Math.sin(facing) * tread * (k + 0.5), y + riser * (k + 0.5), z + Math.cos(facing) * tread * (k + 0.5))
      step.rotation.y = facing
      flights.push(step)
    }
  })
}
const look = (turn: number, up = 0.9) => { camera.position.set(0, 1.6, 0); camera.lookAt(5 * Math.sin(turn), up, 5 * Math.cos(turn)) }
/** how often the skin of each was worked out so far */
const worked = () => humans.map((h) => (levels[h.person.seed].body.live as THREE.InterleavedBuffer).version)
const shot = () => renderer.domElement.toDataURL('image/png')
/** what a picture into a target of its own shows */
async function printed(eye: THREE.Camera, width: number, height: number): Promise<string> {
  const target = new THREE.RenderTarget(width, height, { samples: 4 }), board = document.createElement('canvas')
  target.texture.colorSpace = THREE.SRGBColorSpace
  renderer.setRenderTarget(target)
  renderer.render(scene, eye)
  renderer.setRenderTarget(null)
  const points = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height) as Uint8Array
  Object.assign(board, { width, height })
  board.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(points.subarray(0, width * height * 4)), width, height), 0, 0)
  target.dispose()
  return board.toDataURL('image/png')
}
const front = (human: Human, away: number, eye: THREE.Camera) => { const [x, y, z] = human.at, a = human.facing; eye.position.set(x + away * Math.sin(a), y + 1.5, z + away * Math.cos(a)); eye.lookAt(x, y + (away > 1.5 ? 0.9 : 1.5), z); return eye }

let turn = 0
const stage = {
  ready: true,
  /** One picture of the turn. `ms` is what the page needed to move everybody and to draw, and `worked` how often the skin of each was worked out for it. */
  async frame(share: number, seconds: number) {
    await new Promise(requestAnimationFrame)
    const before = worked(), begun = performance.now()
    go(seconds)
    const moved = performance.now()
    look((turn = 2 * Math.PI * share))
    renderer.render(scene, camera)
    const drawn = performance.now()
    return { png: shot(), move: moved - begun, render: drawn - moved, worked: worked().map((n, i) => n - before[i]), doing: humans.map((h) => h.doing + (h.has ? '+' : '')) }
  },
  /** Everybody goes on for a while that the camera sees one side only, and then the others are seen in some other way, one picture for each. */
  async cuts() {
    const all: Record<string, string> = {}, next = () => new Promise(requestAnimationFrame)
    const away = async () => { for (const steps of [1, 14]) { for (let i = 0; i < steps; i++) go(1 / 30); await next(); look(turn); renderer.render(scene, camera) } go(1 / 30) }
    const behind = humans[Math.round(((turn / Math.PI) * 4 + 4) % 8) % 8], other = humans[Math.round(((turn / Math.PI) * 4 + 3) % 8) % 8]
    await away()
    all.portrait = await printed(front(behind, 1.1, new THREE.PerspectiveCamera(40, 0.8, 0.1, 50)), 480, 600)
    await away()
    all.flat = await printed(front(other, 1.4, new THREE.OrthographicCamera(-1, 1, 1.25, -1.25, 0.1, 50)), 480, 600)
    await away()
    // paused, and the camera turns
    await next()
    look(turn + Math.PI)
    renderer.render(scene, camera)
    all.paused = shot()
    behind.object.visible = false
    await away()
    behind.object.visible = true
    await next()
    look(turn + Math.PI)
    renderer.render(scene, camera)
    all.shown = shot()
    await away()
    // the sun is behind the camera, and nobody who throws the shadows is in the picture
    for (const human of humans) if (human !== behind && human !== other) human.object.visible = false
    await next()
    camera.position.set(behind.at[0], 1.6, behind.at[2])
    camera.position.x += 1.2 * (14 / Math.hypot(14, 10))
    camera.position.z += 1.2 * (10 / Math.hypot(14, 10))
    camera.lookAt(camera.position.x + 1.4, 0, camera.position.z + 1)
    renderer.render(scene, camera)
    all.shadow = shot()
    for (const human of humans) human.object.visible = true
    return all
  },
}
declare global { interface Window { around: typeof stage } }
window.around = stage
