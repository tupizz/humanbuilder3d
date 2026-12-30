/** The page that shows and times the three versions of people. Driven by tools/levels/film.ts. */
import * as THREE from 'three/webgpu'
import { People, type Human } from '../../../src/three/people.ts'
import type { OnStage } from '../../../src/viewer/person/figure.ts'
import type { Level } from '../../../src/render/levels.ts'
import { BUILDS, CAST as TWELVE } from './cast.ts'

const asked = new URLSearchParams(location.search), WIDTH = +(asked.get('width') ?? 1170), HEIGHT = +(asked.get('height') ?? 2532), COUNT = +(asked.get('count') ?? 1), FIRST = +(asked.get('first') ?? 0), DARK = asked.has('dark'), NEAREST = +(asked.get('nearest') ?? 4), CAST = asked.has('builds') ? BUILDS : TWELVE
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
const wide = COUNT > 1 && !asked.has('builds') ? 30 : 2.5, fine = asked.has('fine')
// over a whole street a point of the shadow is 3 cm wide, which draws stripes on cloth that the light grazes
sun.shadow.mapSize.setScalar(fine ? 8192 : 2048)
sun.shadow.normalBias = fine ? 0.03 : 0.02
Object.assign(sun.shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 1, far: 120 })
world.add(floor, sun, sun.target, new THREE.HemisphereLight('#dfeaf2', '#8d8272', 1.7))
const lit = (x: number, z: number) => { sun.target.position.set(x, 0, z); sun.position.set(x + 20, 40, z + 30) }

const people = await People.create({ renderer, camera }), levels = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE, humans: Human[] = []
world.add(people.object)
// the same ones again and again, each of them somebody else by the seed
const who = Array.from({ length: COUNT }, (_, i) => { const one = CAST[(FIRST + i) % CAST.length]; return { ...one, seed: one.seed! + 100 * Math.floor(i / CAST.length) } })
for (let i = 0; i < COUNT; i += 6) {
  await people.prepare(who.slice(i, i + 6))
  for (const [k, one] of who.slice(i, i + 6).entries()) {
    // a street: from 4 m on, or `nearest`, further and further apart, as far as 62 m
    const at = i + k, away = NEAREST + (62 - NEAREST) * (at / Math.max(1, COUNT - 1)) ** 1.6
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
/** What was just drawn. A canvas of WebGPU copied straight onto another one is black where there is no graphics card. */
const shot = async () => { const picture = new Image(); picture.src = renderer.domElement.toDataURL(); await picture.decode(); return picture }
const stage = {
  ready: true, cast: who,
  triangles: () => { draw(); return renderer.info.render.triangles },
  /** One moment of one of them in one version, alone in the picture: the pixels around the person. */
  async still(pixels: number, turn: number, level: Level, who = 0) {
    humans.forEach((human, i) => (human.object.visible = i === who))
    fix(level)
    eye(humans[who], pixels, turn)
    people.step(0)
    draw()
    const { x, y, width, height } = around(pixels), picture = await shot()
    Object.assign(board, { width, height })
    brush.drawImage(picture, x, y, width, height, 0, 0, width, height)
    return { width, height, rgba: btoa(Array.from(brush.getImageData(0, 0, width, height).data, (c) => String.fromCharCode(c)).join('')) }
  },
  /** Everybody goes down. Without the movement at hand they would stand there as if nothing had been said. */
  async crouch() {
    await people.bring('crouch')
    humans.forEach((human) => human.do('crouch'))
    for (let t = 0; t < 3; t += 0.1) people.step(0.1)
    return humans.map(({ doing }) => doing)
  },
  /** What one of them costs in each version, alone in a picture: triangles there and again in the shadow, draw calls, and all shader programs so far. */
  costs(who = 0) {
    const count = () => { renderer.info.reset(); draw(); return { ...renderer.info.render } }
    humans.forEach(({ object }) => (object.visible = false))
    const empty = count()
    humans[who].object.visible = true
    eye(humans[who], 560, 0)
    return ([0, 1, 2] as Level[]).map((level) => {
      fix(level)
      people.step(0)
      const { triangles, drawCalls } = count()
      return { seed: seeds[who], level, triangles: triangles - empty.triangles, calls: drawCalls - empty.drawCalls, programs: renderer.info.memory.programs }
    })
  },
  /** The street as somebody on it sees it: a few stand, the others walk; who is drawn in which version. */
  street() {
    camera.position.set(0, 1.6, 0)
    camera.lookAt(0, 1.1, -12)
    camera.updateMatrixWorld()
    lit(0, -25)
    fix()
    humans.forEach((h, i) => i % 3 && h.do('walk', { heading: h.facing, speed: 1.2 }))
    for (let t = 0; t < 1.5; t += 1 / 30) people.step(1 / 30)
    for (let i = 0; i < 2; i++) draw(), people.step(1 / 30)
    draw()
    return seeds.map((s) => ({ seed: s, version: levels[s].level.now, pixels: Math.round(levels[s].level.pixels) }))
  },
  walk(turn = 0, seconds = 0) {
    humans[0].do('walk', { heading: ((180 + turn) * Math.PI) / 180, speed: 1.35 })
    for (let t = 0; t < seconds; t += 1 / 60) people.step(1 / 60)
  },
  /** One frame of somebody who gets smaller: the whole phone, and beside it the person always as tall. */
  async film(step: number, pixels: number, turn: number) {
    people.step(step)
    eye(humans[0], pixels, turn)
    draw()
    const { x, y, width, height } = around(pixels), scale = 1350 / height, picture = await shot()
    Object.assign(board, { width: 1080, height: 1350 })
    if (!board.isConnected) { document.body.replaceChildren(renderer.domElement, board); Object.assign(board.style, { position: 'fixed', left: '0', top: '0' }) }
    brush.fillStyle = '#111'
    brush.fillRect(0, 0, 1080, 1350)
    brush.imageSmoothingQuality = 'high'
    brush.drawImage(picture, 0, 0, WIDTH, HEIGHT, 0, 278, 368, 796)
    brush.drawImage(picture, x, y, width, height, 376 + (704 - width * scale) / 2, 0, width * scale, 1350)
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
    const both = out.move.map((m, i) => m + out.render[i]).sort((a, b) => a - b)
    return { people: COUNT, processor: { median: half(both), of95: +both[Math.floor(both.length * 0.95)].toFixed(2), longest: +both.at(-1)!.toFixed(2), over50: both.filter((m) => m > 50).length, frames: both.length }, versions: [0, 1, 2].map((l) => now.filter((n) => n === l).length), triangles, calls, move: half(out.move), render: half(out.render), gpu: half(out.gpu) }
  },
}
declare global { interface Window { levels: typeof stage } }
window.levels = stage
