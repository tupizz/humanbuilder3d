/** The page that shows and times the three versions of people. Driven by tools/levels/film.ts. */
import * as THREE from 'three/webgpu'
import { People, type Human } from '../../../src/three/people.ts'
import type { OnStage } from '../../../src/viewer/person/figure.ts'
import type { Level } from '../../../src/render/levels.ts'
import { CAST } from './cast.ts'

const asked = new URLSearchParams(location.search), WIDTH = +(asked.get('width') ?? 1170), HEIGHT = +(asked.get('height') ?? 2532), COUNT = +(asked.get('count') ?? 1), FIRST = +(asked.get('first') ?? 0), DARK = asked.has('dark')
const renderer = new THREE.WebGPURenderer({ antialias: true })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.setPixelRatio(1)
renderer.setSize(WIDTH, HEIGHT)
await renderer.init()
document.body.append(renderer.domElement)

const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, WIDTH / HEIGHT, 0.3, 300), TAN = Math.tan((20 * Math.PI) / 180)
world.background = new THREE.Color(DARK ? '#39424a' : '#b9cbd6')
const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#9b978f', roughness: 1 })), sun = new THREE.DirectionalLight('#fff0dc', 3)
floor.receiveShadow = true
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
const wide = COUNT > 1 ? 30 : 2.5
Object.assign(sun.shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 1, far: 120 })
world.add(floor, sun, sun.target, new THREE.HemisphereLight('#dfeaf2', '#8d8272', 1.7))
const lit = (x: number, z: number) => { sun.target.position.set(x, 0, z); sun.position.set(x + 20, 40, z + 30) }

const people = await People.create({ renderer, camera }), levels = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE, humans: Human[] = []
world.add(people.object)
// the same twelve again and again, each of them somebody else by the seed
const who = Array.from({ length: COUNT }, (_, i) => { const one = CAST[(FIRST + i) % CAST.length]; return { ...one, seed: one.seed! + 100 * Math.floor(i / CAST.length) } })
for (let i = 0; i < COUNT; i += 6) {
  await people.prepare(who.slice(i, i + 6))
  for (const [k, one] of who.slice(i, i + 6).entries()) {
    // a street: from 4 m on, further and further apart, as far as 62 m
    const at = i + k, away = 4 + 58 * (at / Math.max(1, COUNT - 1)) ** 1.6
    humans.push(await people.add(one, COUNT > 1 ? { at: [((at * 0.618) % 1 - 0.5) * 2 * away * TAN * camera.aspect * 0.85, 0, -away], facing: at % 2 ? 0 : Math.PI } : {}))
  }
}
const seeds = who.map((w) => w.seed), fix = (level?: Level) => { for (const s of seeds) levels[s].level.fixed = level }

/** Seen from `turn` degrees round, somebody of so many pixels; the eye is at the height of a phone in the hand. */
function eye(human: Human, pixels: number, turn: number) {
  const away = (human.person.height * HEIGHT) / (2 * TAN * pixels), [x, , z] = human.at, a = (turn * Math.PI) / 180
  camera.position.set(x + away * Math.sin(a), 1.5, z + away * Math.cos(a))
  camera.lookAt(x, human.person.height / 2, z)
  camera.updateMatrixWorld()
  lit(x, z)
}
const draw = () => renderer.render(world, camera)
/** where the person is in the picture, with some room around */
const around = (pixels: number) => { const w = Math.min(WIDTH, Math.round(pixels * 0.6)), h = Math.min(HEIGHT, Math.round(pixels * 1.16)); return { x: Math.round((WIDTH - w) / 2), y: Math.round((HEIGHT - h) / 2), width: w, height: h } }

const board = document.createElement('canvas'), brush = board.getContext('2d')!
const stage = {
  ready: true, cast: who,
  triangles: () => { draw(); return renderer.info.render.triangles },
  /** One moment in one version: the pixels around the person. `moved` seconds of walking come first. */
  async still(pixels: number, turn: number, level: Level) {
    fix(level)
    eye(humans[0], pixels, turn)
    people.step(0)
    draw()
    const { x, y, width, height } = around(pixels)
    Object.assign(board, { width, height })
    brush.drawImage(renderer.domElement, x, y, width, height, 0, 0, width, height)
    return { width, height, rgba: btoa(Array.from(brush.getImageData(0, 0, width, height).data, (c) => String.fromCharCode(c)).join('')) }
  },
  walk(turn = 0, seconds = 0) {
    humans[0].do('walk', { heading: ((180 + turn) * Math.PI) / 180, speed: 1.35 })
    for (let t = 0; t < seconds; t += 1 / 60) people.step(1 / 60)
  },
  /** One frame of somebody who gets smaller: the whole phone, and beside it the person always as tall. */
  film(step: number, pixels: number, turn: number) {
    people.step(step)
    eye(humans[0], pixels, turn)
    draw()
    const { x, y, width, height } = around(pixels), scale = 1350 / height
    Object.assign(board, { width: 1080, height: 1350 })
    if (!board.isConnected) { document.body.replaceChildren(renderer.domElement, board); Object.assign(board.style, { position: 'fixed', left: '0', top: '0' }) }
    brush.fillStyle = '#111'
    brush.fillRect(0, 0, 1080, 1350)
    brush.imageSmoothingQuality = 'high'
    brush.drawImage(renderer.domElement, 0, 0, WIDTH, HEIGHT, 0, 278, 368, 796)
    brush.drawImage(renderer.domElement, x, y, width, height, 376 + (704 - width * scale) / 2, 0, width * scale, 1350)
    return levels[seeds[0]].level.now
  },
  /** Everybody walks to and fro on the spot; ms of the processor for moving and for drawing, and of the graphics chip. */
  async time(frames: number, level?: Level) {
    camera.position.set(0, 2.2, 0)
    camera.lookAt(0, 0.9, COUNT > 1 ? -12 : -4)
    if (COUNT === 1) humans[0].place({ at: [0, 0, -4], facing: 0 })
    lit(0, -25)
    fix(level)
    humans.forEach((h, i) => h.do('walk', { heading: h.facing + (i % 2 ? Math.PI : 0), speed: 1.2 }))
    const gpu = new (THREE as unknown as { GPUTimer: new (r: unknown) => { begin(): void; end(): Promise<{ delta: number } | null> } }).GPUTimer(renderer), out = { move: [] as number[], render: [] as number[], gpu: [] as number[] }
    let triangles = 0, calls = 0
    for (let i = 0; i < frames + 20; i++) {
      await new Promise(requestAnimationFrame)
      if (i % 90 === 60) humans.forEach((h) => h.do('walk', { heading: h.facing + Math.PI, speed: 1.2 }))
      const begun = performance.now()
      people.step(1 / 60)
      const moved = performance.now()
      gpu.begin()
      draw()
      ;({ triangles, drawCalls: calls } = renderer.info.render)
      const drawn = performance.now(), took = await gpu.end()
      if (i >= 20) { out.move.push(moved - begun); out.render.push(drawn - moved); if (took) out.gpu.push(took.delta) }
    }
    const half = (a: number[]) => +([...a].sort((x, y) => x - y)[a.length >> 1] ?? NaN).toFixed(2), now = seeds.map((s) => levels[s].level.now)
    return { people: COUNT, versions: [0, 1, 2].map((l) => now.filter((n) => n === l).length), triangles, calls, move: half(out.move), render: half(out.render), gpu: half(out.gpu) }
  },
  /** How far folds and cloth that wait lie from where they belong, in millimeters: the most and the 99th of 100, while walking. */
  lag(seconds: number, level: Level) {
    const { body } = levels[seeds[0]], cloth = (body as unknown as { moved: Float32Array }).moved, all = () => [body.live.array.slice() as Float32Array, cloth.slice()]
    fix(0)
    stage.walk(0, 2)
    const exact: Float32Array[][] = [], poses: number[][] = []
    for (let t = 0; t < seconds; t += 1 / 60) { people.step(1 / 60); exact.push(all()); poses.push(body.mesh.skeleton.bones.flatMap((b) => b.quaternion.toArray())) }
    const loose = Math.cos(([1, 3, 8][level] * Math.PI) / 360), far: number[] = []
    let from = 0, fits = 0
    for (let i = 0; i < exact.length; i++) {
      let holds = true
      for (let b = 0; b < poses[i].length; b += 4) if (Math.abs([0, 1, 2, 3].reduce((s, k) => s + poses[i][b + k] * poses[from][b + k], 0)) <= loose) holds = false
      if (!holds) from = i, fits++
      for (const [k, step] of [[0, 6], [1, 3]]) for (let v = 0, a = exact[i][k], b = exact[from][k]; v < a.length; v += step * 7) far.push(1000 * Math.hypot(a[v] - b[v], a[v + 1] - b[v + 1], a[v + 2] - b[v + 2]))
    }
    far.sort((a, b) => a - b)
    return { level, frames: exact.length, fits, most: +far.at(-1)!.toFixed(1), of99: +far[Math.floor(far.length * 0.99)].toFixed(1) }
  },
}
declare global { interface Window { levels: typeof stage } }
window.levels = stage
