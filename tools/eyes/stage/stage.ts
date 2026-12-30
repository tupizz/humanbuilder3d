/** People under lights of a page's own, seen by the eyes. Driven by tools/eyes/look.ts. */
import * as THREE from 'three/webgpu'
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js'
import { People, type Human } from '../../../src/three/people.ts'
import type { PersonOptions } from '../../../src/human/fields.ts'

const asked = new URLSearchParams(location.search), WIDE = +(asked.get('width') ?? 900), HIGH = +(asked.get('height') ?? 480)
/** Four tones of skin, each with the darkest and the lightest eyes that the seed gives somebody of that tone. */
export const CAST: PersonOptions[] = [[0.1, 40, 32], [0.38, 105, 243], [0.62, 351, 349], [0.92, 217, 66]].flatMap(([melanin, dark, light]) => [dark, light].map((seed) => ({ seed, age: 32, skin: { melanin }, hair: { style: 'crop' } }) as PersonOptions))
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: asked.has('gl') })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = +(asked.get('shadow') ?? THREE.PCFShadowMap) as THREE.ShadowMapType
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.setPixelRatio(1)
renderer.setSize(WIDE, HIGH)
await renderer.init()
document.body.append(renderer.domElement)

const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, WIDE / HIGH, 0.05, 100), RAD = Math.PI / 180
const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#8f8b83', roughness: 1 }))
floor.receiveShadow = true
const lamp = <L extends THREE.DirectionalLight | THREE.SpotLight | THREE.HemisphereLight>(light: L, half = 0): L => {
  world.add(light)
  if ('target' in light) world.add(light.target)
  if (!half || light instanceof THREE.HemisphereLight) return light
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  if (light instanceof THREE.DirectionalLight) Object.assign(light.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 0.5, far: 20 })
  return light
}
// every light is there from the start and only its strength changes, so no program is made for a scene
const sun = lamp(new THREE.DirectionalLight('#fff4e2', 0), 1.2), second = lamp(new THREE.DirectionalLight('#dfe9ff', 0)), post = lamp(new THREE.SpotLight('#ffc27a', 0, 0, 0.9, 0.4), 1), sky = lamp(new THREE.HemisphereLight('#dfeaf2', '#8d8272', 0))
/** A bare bulb with a shadow, and a bright panel twice as wide as high: only for whoever asks for them, because each takes programs of its own. */
const bulb = asked.has('kinds') ? new THREE.PointLight('#fff1d8', 0) : undefined, panel = asked.has('kinds') ? new THREE.RectAreaLight('#ffffff', 0, 1.6, 0.8) : undefined
if (bulb && panel) {
  THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init())
  bulb.castShadow = true
  bulb.shadow.mapSize.set(1024, 1024)
  world.add(bulb, panel)
}
const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 0.2), new THREE.MeshStandardNodeMaterial({ color: '#a59a8c' }))
wall.castShadow = true
wall.visible = false
world.add(floor, wall)
/** A grey sky that is brighter above, with no sun in it. */
const cloudy = () => {
  const inside = new THREE.Scene(), size = 64, data = new Uint8Array(size * 4 * 2)
  for (let y = 0; y < size; y++) for (let x = 0; x < 2; x++) data.set([0, 1, 2].map((k) => 255 * (y < size / 2 ? [0.16, 0.15, 0.13][k] : 0.35 + 0.45 * (y / size - 0.5) * 2)).concat(255), (y * 2 + x) * 4)
  const map = new THREE.DataTexture(data, 2, size)
  map.needsUpdate = true
  inside.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 32), new THREE.MeshBasicNodeMaterial({ map, side: THREE.BackSide })))
  const made = new THREE.PMREMGenerator(renderer).fromScene(inside, 0.02)
  return made.texture
}
world.environment = cloudy()
world.environmentIntensity = 0

const people = await People.create({ renderer, camera })
world.add(people.object)
const wanted = (asked.get('who') ?? '0').split(',').map(Number), humans = new Map<number, Human>()
await Promise.all(wanted.map(async (who) => humans.set(who, await people.add(CAST[who]))))
await Promise.all([...humans.values()].map((h) => h.ready))

export interface Scene {
  who: number
  /** `day` has a sun and a sky, `night` the lamp of a street, `cloudy` nothing but the sky around, `dark` only a light from everywhere, `two` a second sun at 60 degrees to the other side */
  light: 'day' | 'night' | 'cloudy' | 'dark' | 'two' | 'bulb' | 'panel'
  /** degrees from the way the person faces, to their left, and above the horizon */
  turn: number
  up?: number
  /** how strong the second one of `two` is, where the first has 3; `day` may have it as well */
  second?: number
  /** a wall in the way of the light, or how far aside it stands, meters */
  wall?: boolean | number
  /** height of the world in the picture and how far away the camera is, meters, and degrees round the person */
  tall?: number
  away?: number
  azimuth?: number
  /** turns the scene as a whole, degrees */
  whole?: number
}
const around = (turn: number, up: number) => new THREE.Vector3(Math.sin(turn * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), Math.cos(turn * RAD) * Math.cos(up * RAD))
/** Where the eyes are, from the meshes. */
function eyesOf(human: Human): THREE.Vector3 {
  const both: THREE.Vector3[] = []
  human.object.updateWorldMatrix(true, true)
  human.object.traverse((o) => { if (/^eye\d$/.test(o.name) && o.userData.part === 'cornea') both.push(o.getWorldPosition(new THREE.Vector3())) })
  return both[0].add(both[1]).multiplyScalar(0.5)
}
let last = -1
/** Somebody who looks straight ahead and does not blink. */
function settle(who: number) {
  const human = humans.get(who)!
  for (const [one, { object }] of humans) object.visible = one === who
  if (last === who) return human
  last = who
  human.look([0, eyesOf(human).y, 40])
  for (let i = 0; i < 24; i++) people.step(1 / 12)
  return human
}
function put({ who, light, turn, up = 35, second: other = 0, wall: blocked = false, tall = 0.075, away = 0.9, azimuth = 0, whole = 0 }: Scene) {
  const human = settle(who)
  world.rotation.y = 0
  world.updateMatrixWorld(true)
  const eyes = eyesOf(human), from = around(turn, up)
  sun.intensity = light === 'day' || light === 'two' ? 3 : 0
  second.intensity = light === 'two' || light === 'day' ? other : 0
  post.intensity = light === 'night' ? 60 : 0
  // the map of a lamp that is out is not drawn again
  if (bulb && panel) {
    bulb.intensity = light === 'bulb' ? 12 : 0
    bulb.position.copy(eyes).addScaledVector(from, 2)
    panel.intensity = light === 'panel' ? 8 : 0
    panel.position.copy(eyes).addScaledVector(from, 2)
    panel.lookAt(eyes)
  }
  for (const one of [sun, post, ...(bulb ? [bulb] : [])]) one.shadow.autoUpdate = one.intensity > 0
  sky.intensity = { day: 1.3, two: 0.8, night: 0.05, cloudy: 0, dark: 1.3, bulb: 0.3, panel: 0.3 }[light]
  world.environmentIntensity = light === 'cloudy' ? 1.4 : 0
  world.background = new THREE.Color({ day: '#a9c3d6', two: '#8b949c', night: '#0b0e14', cloudy: '#b4b8ba', dark: '#5d6468', bulb: '#3a3d40', panel: '#3a3d40' }[light])
  sun.target.position.copy(eyes)
  sun.position.copy(eyes).addScaledVector(from, 8)
  second.target.position.copy(eyes)
  second.position.copy(eyes).addScaledVector(around(turn - 120, up), 8)
  post.position.copy(eyes).addScaledVector(from, 3)
  post.target.position.copy(eyes).setY(0.4)
  wall.visible = blocked !== false
  wall.position.copy(eyes).addScaledVector(from, light === 'bulb' ? 1 : 2.5)
  if (typeof blocked === 'number') wall.position.addScaledVector(around(turn + 90, 0), blocked)
  wall.rotation.y = turn * RAD
  camera.fov = (2 * Math.atan(tall / 2 / away)) / RAD
  camera.near = Math.min(0.3, away / 2)
  camera.updateProjectionMatrix()
  camera.position.copy(eyes).addScaledVector(around(azimuth, 0), away)
  camera.lookAt(eyes)
  if (whole) {
    world.rotation.y = whole * RAD
    camera.position.sub(world.position).applyAxisAngle(new THREE.Vector3(0, 1, 0), whole * RAD)
    camera.lookAt(eyes.applyAxisAngle(new THREE.Vector3(0, 1, 0), whole * RAD))
  }
  camera.updateMatrixWorld()
}
const stage = {
  ready: true, cast: CAST, renderer, world, people, humans, lights: { sun, second, post, sky }, put,
  draw: () => renderer.render(world, camera),
  /** One picture as a data address. */
  shot(scene: Scene): string {
    put(scene)
    renderer.render(world, camera)
    return renderer.domElement.toDataURL()
  },
  /**
   * The same picture, with where the window lies in each eye, as a share of the iris from its middle, right eye of the person first, the brightest and the mean tone of its two halves out of 765, and how much lighter their left side of the nose is than the right one.
   * The window is whatever is nearly white inside a dark iris.
   */
  async sides(scene: Scene) {
    const data = stage.shot(scene), pixels = async (from: string) => { const picture = new Image(); picture.src = from; await picture.decode(); const c = new OffscreenCanvas(WIDE, HIGH), to = c.getContext('2d')!; to.drawImage(picture, 0, 0); return to.getImageData(0, 0, WIDE, HIGH).data }
    const seen = await pixels(data), human = humans.get(scene.who)!, places: THREE.Vector3[] = []
    human.object.traverse((o) => { if (/^eye\d$/.test(o.name) && o.userData.part === 'cornea') places.push(o.getWorldPosition(new THREE.Vector3())) })
    const on = (p: THREE.Vector3) => { const q = p.clone().project(camera); return [((q.x + 1) / 2) * WIDE, ((1 - q.y) / 2) * HIGH] }, meter = HIGH / (scene.tall ?? 0.075), tone = (x: number, y: number) => { const i = (Math.round(y) * WIDE + Math.round(x)) * 4; return seen[i] + seen[i + 1] + seen[i + 2] }
    const peaks: number[][] = [], means: number[][] = [], at = places.sort((a, b) => a.x - b.x).map((place) => {
      const [x, y] = on(place), wide = 0.006 * meter, most = [0, 0], light = [0, 0], many = [0, 0]
      let sum = 0, all = 0
      for (let j = -wide * 0.8; j <= wide * 0.8; j++) for (let i = -wide * 0.8; i <= wide * 0.8; i++) if (i * i + j * j < wide * wide * 0.64) { const t = tone(x + i, y + j), half = +(i > 0); most[half] = Math.max(most[half], t); light[half] += t; many[half]++ }
      peaks.push(most)
      means.push(light.map((l, k) => l / many[k]))
      for (let j = -wide; j <= wide; j++) for (let i = -wide; i <= wide; i++) if (i * i + j * j < wide * wide && tone(x + i, y + j) > 540) (sum += i), all++
      return all > 12 ? sum / all / wide : undefined
    })
    const [x, y] = on(places[0].clone().add(places[1]).multiplyScalar(0.5)), patch = (side: number) => { let sum = 0; for (let j = 0; j < 20; j++) for (let i = 0; i < 6; i++) sum += tone(x + side * (0.011 + i * 0.001) * meter, y + (0.016 + j * 0.001) * meter); return sum }
    const [right, left] = [patch(-1), patch(1)]
    return { data, window: at, peaks, means, nose: (left - right) / (left + right), programs: stage.programs() }
  },
  programs: () => (renderer.info.memory as unknown as { programs: number }).programs,
  backend: () => ((renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2'),
}
declare global { interface Window { eyes: typeof stage } }
window.eyes = stage
