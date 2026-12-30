/**
 * Whoever no camera sees goes on as before, and is not worked out. Each test has two people with the same numbers and the same orders in the same place: `eva`, whom a camera of her own
 * watches all the time, and `ana`, whom nobody sees until it is said. Layers keep the two apart. What they do must be the same in every step, and what is drawn of them in the first picture that shows ana.
 *
 * What could go wrong: an order ends in another tick, or with another box in hand; the first picture shows the skin, the clothes or the lids of the last time she was seen; a shadow
 * lags behind its owner, or is left out because its owner is not in the picture; the wrong camera decides, or the last of several; a camera without perspective, a mirror, or one
 * of the six of a CubeCamera is not heard; a pause hides that she is late; an arm reaches into the picture while the rest is outside; clothes that learnt meanwhile, or a new body, start from the old pose;
 * a lamp or a camera of three.js looks in a way of its own, a mirror comes in between, a layer or the lack of a scene keeps the camera from asking.
 *
 * All of it goes on with the same two people, because it takes the workers longer to make somebody than all the steps here: they learn unseen before the first test, and ana gets another body in the last one.
 * They are one person to the workers, who make her once and are heard twice, and the new body is made while the other tests run.
 * Nobody waits for the clock, which goes on with the steps. Where many steps are the same a picture is taken after every fourth, eighth or sixteenth, as on a page that is slow; both live by ticks of a sixtieth all the same, and one that ends differently leaves all bones after it elsewhere.
 */
import { SunLight } from 'three/addons/lights/SunLight.js'
import { SunLightNode } from 'three/addons/lights/SunLightNode.js'
import { TileShadowNode } from 'three/addons/tsl/shadows/TileShadowNode.js'
import { reflector } from 'three/tsl'
import * as THREE from 'three/webgpu'
// what every picture of three.js begins with, taken from three.js itself
import StandardDrawingPipeline from 'three/src/renderers/common/StandardDrawingPipeline.js'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { blank, type Blank } from '../../tools/levels/blank.ts'
import type { Human, People } from './people.ts'
import { threaded, unseen, type Made } from './testing.ts'

const TALL = 2000, FRAME = 1 / 60, FOUR = 4 * FRAME, EIGHT = 8 * FRAME, SIXTEEN = 16 * FRAME, WHO = { seed: 7, sex: 'female', height: 1.7, hair: { style: 'long', type: 'straight' } } as const
const made: Made[] = [], make = threaded(made)
/** What the workers say about the first one, of whom `twin` is the other, and everything they say while it waits in `later`. */
let first: number | undefined, twin: number | undefined, later: (() => void)[] | undefined
function worker(): Worker {
  const real = make(), send = real.postMessage.bind(real) as (message: object, transfer?: Transferable[]) => void
  let hear: Worker['onmessage'] = null
  const says = (data: object) => { const say = () => void hear?.call(real, { data } as MessageEvent); later ? later.push(say) : say() }
  return Object.defineProperty(Object.assign(real, {
    postMessage(message: object, transfer?: Transferable[]) {
      if (!('make' in message && 'id' in message)) return send(message, transfer)
      if (first !== undefined && twin === undefined) return void (twin = message.id as number)
      first ??= message.id as number
      send(message, transfer)
    },
  }), 'onmessage', {
    set: (to) => (hear = to),
    get: () => ({ data }: MessageEvent<{ id?: number }>) => {
      const copy = data.id === first && first !== undefined && structuredClone(data)
      says(data)
      if (copy) says({ ...copy, id: twin })
    },
  })
}
let changed: Promise<void> | undefined
let people: People, ana: Human, eva: Human, card: Blank, learnt: Both, twice: number
const scene = new THREE.Scene()
/** the layer that somebody and whoever looks at them are on */
const layer = (human: Human) => (human === ana ? 1 : 2)
const passes = (seconds: number) => { vi.advanceTimersByTime(seconds * 1000); people.step(seconds) }
/** Pictures without ana while the workers have something to say. Nobody moves until they said it, or how long that takes would decide what everybody does later. */
async function waits(what: () => boolean): Promise<void> {
  for (; !what(); await new Promise((next) => setTimeout(next, 20))) people.step(0), both(false)
}
/** Steps with ana out of the picture, in which the page takes over what the workers said, a little at a time. */
async function meanwhile(steps: number, seconds = FRAME): Promise<void> {
  for (let i = 0; i < steps; i++) {
    passes(seconds)
    both(false)
    await new Promise((next) => setTimeout(next, 2))
  }
}
/** for so many people the workers have said all there is to say */
const told = (people: number) => () => made.reduce((n, { said }) => n + said.filter(({ what }) => what === 'lap').length, 0) >= people
/** How often ana is worked out in the picture of a cut that shows her from far away, and in the step and the picture after it. */
function small(): number {
  const [far, away] = [facing(ana), facing(ana, true)].map((camera) => { camera.position.z += 17; return camera }), looksOn = (seconds: number, camera = far) => { passes(seconds); picture(facing(eva)); picture(camera) }
  // nobody was closer to her for a while
  for (const seconds of [2.1, 1.1, FRAME]) looksOn(seconds)
  for (let i = 0; i < 30; i++) looksOn(EIGHT, away)
  const was = worked(ana)
  picture(far)
  looksOn(FRAME)
  return worked(ana) - was
}
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['performance'] })
  card = await blank(1.5 * TALL, TALL)
  people = await unseen({ renderer: card.renderer, worker })
  scene.add(people.object)
  await Promise.all([people.bring('crouch'), people.bring('stairs')])
  ;[ana, eva] = await Promise.all([people.add(WHO), people.add(WHO)])
  // seen once before anything was learnt
  both(true)
  await meanwhile(10)
  await waits(told(1))
  await Promise.all([ana.ready, eva.ready])
  await meanwhile(10)
  twice = small()
  // the first walk takes their clothes over to how they learnt to move, seen or not
  tell((human) => human.do('walk', { heading: 0 }))
  await meanwhile(15, FOUR)
  tell((human) => human.stop())
  goes(19, false, undefined, EIGHT)
  both(true)
  learnt = structuredClone<Both>([now(ana), now(eva)])
  later = []
  changed = people.change(ana, { weight: 85 })
  // when the last test is not asked for nobody waits for it
  changed.catch(() => {})
}, 240_000)
afterAll(() => {
  vi.useRealTimers()
  people.dispose()
})

const renderer = { sortObjects: false, backend: {}, getDrawingBufferSize: (to: THREE.Vector2) => to.set(TALL, TALL), getRenderTarget: () => null }
type Item = { object: THREE.Mesh; group: unknown }
/** What three.js does first in a picture: the camera, or that of a lamp, looks through the scene. */
function looks(camera: THREE.Camera, lamp = false): Item[] {
  const pipeline = new StandardDrawingPipeline() as unknown as { renderer: unknown; project(...all: unknown[]): void }, list: Item[] = []
  scene.overrideMaterial = lamp ? Object.assign(new THREE.NodeMaterial(), { isShadowPassMaterial: true }) : null
  pipeline.renderer = renderer
  pipeline.project(scene, camera, 0, { push: (object: THREE.Mesh, _g: unknown, _m: unknown, _o: unknown, _z: unknown, group: unknown) => list.push({ object, group }), pushLight() {} }, { shadowPass: lamp })
  return list
}
const draws = (list: Item[], camera: THREE.Camera, each?: (object: THREE.Mesh) => void) => { for (const { object, group } of list) { each?.(object); object.onBeforeRender(renderer as never, scene, camera, object.geometry, object.material as THREE.Material, group as never) } }
/** A whole picture: the camera looks through the scene, then every lamp draws who throws a shadow, and then all is drawn. `shaded` is told when a mesh goes into the map of a lamp, and `mirror` is a camera that three.js draws with in between. */
function picture(camera: THREE.Camera, lamps: THREE.Light[] = [], shaded?: (object: THREE.Mesh) => void, mirror?: THREE.Camera): void {
  // a new body comes without layers, and a game may well put nothing but the meshes on one
  for (const human of [ana, eva]) for (const mesh of meshes(human)) mesh.layers.set(layer(human))
  scene.updateMatrixWorld(true)
  camera.updateMatrixWorld()
  const list = looks(camera)
  if (mirror) {
    mirror.updateMatrixWorld()
    looks(mirror)
  }
  for (const lamp of lamps) {
    const { shadow } = lamp as THREE.DirectionalLight, faces = lamp instanceof THREE.PointLight ? [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] : [undefined]
    for (const face of faces) {
      if (face) {
        // as PointShadowNode turns its one camera
        shadow.camera.position.setFromMatrixPosition(lamp.matrixWorld)
        shadow.camera.up.set(0, face[1] ? 0 : 1, face[1])
        shadow.camera.lookAt(shadow.camera.position.clone().add(new THREE.Vector3(...face)))
        shadow.camera.updateMatrixWorld()
      } else shadow.updateMatrices(lamp)
      shadow.camera.layers.mask = camera.layers.mask
      const cast = looks(shadow.camera, true).filter(({ object }) => object.castShadow)
      draws(cast, shadow.camera, (object) => { object.onBeforeShadow(renderer as never, object as never, shadow.camera, shadow.camera, object.geometry, scene.overrideMaterial!, null as never); shaded?.(object) })
      scene.overrideMaterial = null
    }
  }
  draws(list, camera)
}

/** A camera three meters in front of somebody, who faces it or has it turned away. */
function facing(human: Human, away = false, camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 100)) {
  const [x, y, z] = human.at
  camera.layers.set(layer(human))
  camera.position.set(x, y + 1.4, z + 3)
  camera.lookAt(x, y + 0.9, z + (away ? 6 : 0))
  return camera
}
const flat = () => new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 50)
/** `see` says whether ana is in the picture; eva always is. */
const both = (see: boolean) => { picture(facing(eva)); picture(facing(ana, !see)) }
function goes(steps: number, see = false, each?: () => void, seconds = FRAME): void {
  for (let i = 0; i < steps; i++) {
    passes(seconds)
    both(see)
    each?.()
  }
}
/** From here on nobody sees her. That is known once a picture was taken without her, and then a step. */
const leaves = () => { both(false); goes(1) }
const meshes = (human: Human) => { const all: THREE.Mesh[] = []; human.object.traverse((o) => { if (o instanceof THREE.Mesh) all.push(o) }); return all }
/** What is worked out for a picture: skin, clothes, lids and the hair that lies on them, a list for each mesh. */
const drawn = (human: Human) => new Map(meshes(human).flatMap((mesh, i) => (['liveOffset', 'position', 'normal'] as const).flatMap((name) => {
  const all = mesh.geometry.getAttribute(name) as (THREE.BufferAttribute & { data?: THREE.InterleavedBuffer }) | undefined
  return all && (all.data ?? all).usage === THREE.DynamicDrawUsage || (all && /tear|caruncle|lashes/.test(mesh.name)) ? [[`${i} ${mesh.name} ${name}${mesh.geometry.hasAttribute('cut') ? ' of cloth' : ''}`, (all!.data ?? all!).array as Float32Array] as const] : []
})))
/** How far apart they are drawn, mm: the skin with its lids, and the clothes with the hair on them. */
function apart(one: ReturnType<typeof drawn>, other: ReturnType<typeof drawn>) {
  const off = { skin: 0, cloth: 0 }
  expect(one.size).toBeGreaterThan(6)
  expect([...one.keys()]).toEqual([...other.keys()])
  for (const [name, list] of one) {
    // the liveOffset has the normal beside it, so the skin is right to the last number of both
    if (/normal/.test(name)) continue
    const to = other.get(name)!, part = /cloth|hair-(head|beard)/.test(name) ? 'cloth' : 'skin'
    // most numbers are the same, and this is asked for every mesh that goes into a map
    for (let i = 0; i < list.length; i++) if (list[i] !== to[i]) off[part] = Math.max(off[part], Math.abs(list[i] - to[i]) * 1000)
  }
  return off
}
/** Every bone, both eyes and the place: what they do, whoever sees it. */
const stands = ({ object, at, facing, speed, doing, has }: Human) => { const all: number[] = [...at, facing, speed, ...(has ? [...has.at, ...has.turn] : [])]; object.traverse((o) => { if (o !== object) all.push(...o.position.toArray(), ...o.quaternion.toArray()) }); return { doing, all } }
/** how often the skin of somebody below the neck was worked out so far: that of the head also counts what the lids do */
const worked = (human: Human) => (meshes(human)[0].geometry.getAttribute('liveOffset') as unknown as THREE.InterleavedBufferAttribute).data.version
/** Clothes are fitted again once a joint has turned by a degree, so on eva they may be that much late: src/render/cloth.ts. Millimeters: the most in all of this is 1.8, and 0.1 when they are fitted in every pose. */
const DEGREE = 2
const now = (human: Human) => ({ does: stands(human), drawn: drawn(human) })
type Both = [ReturnType<typeof now>, ReturnType<typeof now>]
const alike = ([a, b]: Both = [now(ana), now(eva)]) => { together(a.does, b.does); const { skin, cloth } = apart(a.drawn, b.drawn); expect(skin, 'mm of skin').toBe(0); expect(cloth, 'mm of cloth').toBeLessThan(DEGREE) }
/** They do the same. A table of all bones for each step would take longer than the steps. */
const together = (a = stands(ana), b = stands(eva)) => { expect(a.doing).toBe(b.doing); expect(a.all.length).toBe(b.all.length); expect(a.all.findIndex((v, i) => v !== b.all[i]), 'the first number that differs').toBe(-1) }
/** Both do it. */
const tell = (order: (human: Human) => void) => [ana, eva].forEach(order)

/** Nobody has to be worked out in steps that only lead to where something begins, so both are put away for them. */
function until(steps: number, more = () => false): void {
  tell((human) => (human.object.visible = false))
  for (let i = 0; i < steps || (more() && i < 200); i++) people.step(FOUR)
  tell((human) => (human.object.visible = true))
}
beforeEach(() => {
  people.object.scale.setScalar(1)
  tell((human) => (human.has ? human.do('put') : human.stop()))
  // only a box has to be put down first: whoever is placed somewhere stands there
  until(0, () => !!(ana.has || eva.has))
  tell((human) => human.place({ at: [0, 0, 0], facing: 0 }))
  vi.advanceTimersByTime(5000)
  goes(1, true)
  alike()
  leaves()
}, 60_000)

test('clothes and lids that learnt while nobody saw them are right in the first picture', () => alike(learnt))
test('a cut to somebody small who only ever stood has them worked out once, and not again in the next picture', () => expect(twice).toBeLessThan(2))
test('whoever walks behind the camera gets there, and is not worked out on the way', () => {
  const was = worked(ana), hers = worked(eva), from = ana.at
  tell((human) => human.do('walk', { heading: 0.4 }))
  goes(60, false, () => together())
  expect(Math.hypot(ana.at[0] - from[0], ana.at[2] - from[2])).toBeGreaterThan(0.5)
  expect(worked(ana)).toBe(was)
  expect(worked(eva)).toBeGreaterThan(hers + 55)
  both(true)
  alike()
})

const at = new THREE.Vector3()
/** The last bit of somebody to every side: from the skin, the clothes and the hair as they are drawn. */
function reach(human: Human) {
  const most = new THREE.Box3()
  human.object.updateMatrixWorld(true)
  for (const mesh of meshes(human)) {
    const { position, liveOffset } = mesh.geometry.attributes, skin = mesh instanceof THREE.SkinnedMesh ? mesh : undefined
    skin?.skeleton.update()
    for (let i = 0; i < position.count; i += 3) {
      at.fromBufferAttribute(position as THREE.BufferAttribute, i)
      if (liveOffset) at.add(new THREE.Vector3(liveOffset.getX(i), liveOffset.getY(i), liveOffset.getZ(i)))
      skin?.applyBoneTransform(i, at)
      most.expandByPoint(at.applyMatrix4(mesh.matrixWorld))
    }
  }
  return most
}
/** A camera that has nothing in its picture but the last two millimeters of ana, to each side, is enough for her to be worked out. */
function edges(): void {
  picture(facing(ana))
  const { min, max } = reach(ana), middle = min.clone().add(max).multiplyScalar(0.5), EDGE = 0.002
  for (const [axis, end, way] of [['x', max, 1], ['x', min, -1], ['y', max, 1], ['y', min, -1]] as const) {
    const elsewhere = facing(ana, true, flat())
    elsewhere.position.z += 10
    people.step(0)
    picture(elsewhere)
    people.step(1 / 600)
    const was = worked(ana), camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 50)
    camera.layers.set(layer(ana))
    camera.position.copy(middle).setZ(max.z + 5)
    camera.position[axis] = end[axis] + way * (4 - EDGE)
    picture(camera)
    expect(worked(ana), `${axis} ${way}`).toBeGreaterThan(was)
  }
}

const BOX = { size: [0.34, 0.28, 0.28], mass: 8 } as const, CUP = { size: [0.07, 0.1, 0.07], mass: 0.3 } as const
type Acts = (human: Human) => { action: string; status: string }
/** goes on until both are done with it, which has to be in the same step */
const does = (act: Acts) => {
  const jobs = [ana, eva].map(act)
  for (let i = 0; i < 1500 && jobs.some(({ status }) => status === 'running'); i++) {
    goes(1, false, undefined, SIXTEEN)
    expect(jobs[0].status).toBe(jobs[1].status)
    together()
  }
  expect(jobs.map(({ status }) => status)).toEqual(['done', 'done'])
}
test.each<[string, Acts[], boolean?]>([
  ['takes a box, carries it and puts it down', [(h) => h.do('take', { thing: BOX }), (h) => h.do('walk', { to: [0.4, 0, 0.7] }), (h) => h.do('put')]],
  ['takes a box to the shoulder, where a corner of them is enough', [(h) => h.do('take', { thing: BOX, to: 'shoulder' }), (h) => h.do('put')], true],
  ['takes something light in the left hand, up some stairs and down', [(h) => h.do('take', { thing: CUP, to: 'hand', side: 'left' }), (h) => h.do('stairs', { direction: 'up', count: 3 }), (h) => h.do('walk', { to: [h.at[0], h.at[1], h.at[2] + 0.5] }), (h) => h.do('put')]],
  ['goes down some stairs', [(h) => h.do('stairs', { direction: 'down', count: 3 })]],
])('whoever nobody sees does the same in the same steps, and is right in the first picture afterwards: %s', { timeout: 120_000 }, (_, acts, corners) => {
  for (const act of acts) {
    const was = worked(ana)
    does(act)
    expect(worked(ana)).toBe(was)
    both(true)
    alike()
    if (corners && ana.has) edges()
    leaves()
  }
})

test('a camera that turns while everybody is paused shows them as they are now', () => {
  tell((human) => human.do('crouch'))
  goes(13, false, undefined, FOUR)
  expect(ana.doing).toBe('crouch')
  picture(facing(ana))
  alike()
})
test('in the middle of a blink the lids are where they should be', () => {
  let shut: number | undefined, i = 0
  const lids = () => { const [, list] = [...drawn(eva)].find(([name]) => /lashes position/.test(name))!; return list.slice() }, open = lids()
  // her lids are far from open
  for (; i < 900 && shut === undefined; i++) { passes(FOUR); if (lids().reduce((most, v, k) => Math.max(most, Math.abs(v - open[k])), 0) > 0.004) shut = i }
  expect(shut).toBeDefined()
  both(true)
  alike()
})
test('one camera is enough, whichever is asked first, also one without perspective, or one that comes round only now and then', () => {
  tell((human) => human.do('walk', { heading: 0 }))
  const away = () => picture(facing(ana, true)), seen = [() => { away(); picture(facing(ana)) }, () => { picture(facing(ana)); away() }, () => { away(); picture(facing(ana, false, flat())) }, () => { picture(facing(ana, false, flat())); away() }]
  for (const show of seen) {
    goes(3, false, undefined, FOUR)
    for (let i = 0; i < 4; i++) {
      passes(FRAME)
      picture(facing(eva))
      show()
      alike()
    }
  }
  for (let i = 1; i <= 26; i++) {
    passes(FOUR)
    picture(facing(eva))
    away()
    if (i % 13) continue
    picture(facing(ana))
    alike()
  }
})
test('a camera without perspective that looks elsewhere does not have them worked out', () => {
  goes(2, true)
  for (let i = 0; i < 2; i++) picture(facing(ana, true, flat())), people.step(FRAME)
  const was = worked(ana)
  tell((human) => human.do('walk', { heading: 0 }))
  for (let i = 0; i < 20; i++) people.step(FRAME), picture(facing(ana, true, flat()))
  expect(worked(ana)).toBe(was)
})
test('somebody on a layer that no camera draws is not worked out, and is right in the first picture of one that does', () => {
  const was = worked(ana)
  tell((human) => human.do('walk', { heading: 0 }))
  for (let i = 0; i < 10; i++) passes(FOUR), picture(facing(eva)), together()
  expect(worked(ana)).toBe(was)
  picture(facing(ana))
  alike()
})
test('a picture all around has whoever stands behind the camera', () => {
  const cube = new THREE.CubeCamera(0.1, 100, new THREE.CubeRenderTarget(TALL))
  cube.coordinateSystem = THREE.WebGPUCoordinateSystem
  cube.updateCoordinateSystem()
  tell((human) => human.do('walk', { heading: 0 }))
  goes(8, false, undefined, FOUR)
  cube.position.set(ana.at[0], 1.2, ana.at[2] + 2)
  scene.add(cube)
  for (const face of cube.children as THREE.PerspectiveCamera[]) {
    face.layers.set(layer(ana))
    picture(face)
  }
  cube.removeFromParent()
  alike()
})
test('somebody who is hidden is not worked out, and is right in the picture in which they come back', () => {
  tell((human) => human.do('walk', { heading: 0 }))
  goes(5, true)
  ana.object.visible = false
  const was = worked(ana)
  goes(10, true, undefined, FOUR)
  expect(worked(ana)).toBe(was)
  ana.object.visible = true
  picture(facing(ana))
  alike()
})
test('somebody in a bundle, which three.js records once and then draws without asking, goes on being worked out', () => {
  const bundle = new THREE.BundleGroup(), { parent } = ana.object
  scene.add(bundle)
  bundle.add(ana.object)
  try {
    tell((human) => human.do('walk', { heading: 0 }))
    goes(2)
    for (let i = 0; i < 20; i++) {
      passes(FRAME)
      picture(facing(eva))
      alike()
    }
  } finally {
    parent!.add(ana.object)
    bundle.removeFromParent()
  }
})
test('people that no picture was ever taken of are worked out, for whoever reads them without drawing', async () => {
  const was = worked(ana)
  // without a picture in between nothing new is known: she was seen last
  both(true)
  for (let i = 0; i < 20; i++) people.step(FRAME)
  expect(worked(ana)).toBeGreaterThan(was + 15)
})

/** A sun that stands so many degrees high, behind the camera that has its back to ana, or ahead of it. */
function sun(up: number, behind: boolean, side = 0) {
  const lamp = new THREE.DirectionalLight(), a = (up * Math.PI) / 180
  // the camera looks along +Z, away from her
  lamp.position.set(ana.at[0] + side, 20 * Math.sin(a), ana.at[2] + (behind ? -20 : 20) * Math.cos(a))
  lamp.target.position.set(ana.at[0], 0, ana.at[2])
  Object.assign(lamp.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 60 })
  lamp.shadow.camera.updateProjectionMatrix()
  return lamp
}
const lampAt = <L extends THREE.SpotLight | THREE.PointLight>(lamp: L, height: number, z: number): L => {
  lamp.position.set(ana.at[0], height, ana.at[2] + z)
  if (lamp instanceof THREE.SpotLight) lamp.target.position.set(ana.at[0], 0, ana.at[2] + 1.5)
  return lamp
}
test.each<[string, () => THREE.Light, boolean?]>([
  ['the sun', () => sun(22, true)],
  ['the sun, beside a mirror that shows neither them nor their shadow', () => sun(22, true), true],
  ['a street lamp', () => lampAt(new THREE.SpotLight('#fff', 9, 0, 1), 3, -2.5)],
  ['a bulb', () => lampAt(new THREE.PointLight(), 2.2, -2)],
])('a shadow that falls into the picture is that of the pose its owner has now, though they stand behind the camera: %s', (_, make, mirrored) => {
  const mirror = mirrored ? facing(ana, true) : undefined
  mirror?.lookAt(mirror.position.x, 50, mirror.position.z + 20)
  tell((human) => human.do('walk', { heading: 0 }))
  goes(8, false, undefined, FOUR)
  for (let i = 0; i < 4; i++) {
    passes(FRAME)
    picture(facing(eva))
    const lamp = make(), hers = new Set(meshes(ana)), maps: string[] = []
    scene.add(lamp)
    if (lamp instanceof THREE.DirectionalLight || lamp instanceof THREE.SpotLight) scene.add(lamp.target)
    picture(facing(ana, true), [lamp], (mesh) => { if (hers.has(mesh)) { maps.push(mesh.name); alike() } }, mirror)
    // skin, head, shirt, trousers and hair at the least, whether they are in the picture or not
    expect(maps.length).toBeGreaterThan(4)
    lamp.removeFromParent()
  }
})
test('a shadow that nobody can see costs nothing', () => {
  tell((human) => human.do('walk', { heading: 0 }))
  goes(3)
  const was = worked(ana)
  for (let i = 0; i < 30; i++) {
    people.step(FRAME)
    for (const lamp of [sun(45, false), sun(60, true), sun(40, false, 12)]) {
      scene.add(lamp, lamp.target)
      picture(facing(ana, true), [lamp])
      lamp.removeFromParent()
      lamp.target.removeFromParent()
    }
  }
  expect(worked(ana)).toBe(was)
})

test.each<[string, number, (human: Human) => void, number]>([
  ['standing', 1, () => {}, 3],
  ['running', 1, (h) => void h.do('run', { heading: 0 }), 23],
  ['down on the floor', 1, (h) => void h.do('crouch'), 15],
  ['twice as big as people are', 2, (h) => void h.do('walk', { heading: 0 }), 13],
])('a hand or a lock of hair that is all there is of them in the picture is enough: %s', (_, size, order, steps) => {
  people.object.scale.setScalar(size)
  order(ana)
  until(steps)
  edges()
})

type V = [number, number, number]
const cam = (at: V, to: V, on = 1) => { const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 100); camera.position.set(...at); camera.lookAt(...to); camera.layers.set(on); return camera }
/** the camera with its back to her, in whose picture the shadow of a low sun falls */
const ahead = (on = 1) => cam([0, 1.4, 1.7], [0, 0.4, 3.4], on)
const low = <L extends THREE.Light>(lamp: L, x = 0, z = -1): L => { lamp.castShadow = true; lamp.position.set(19 * x, 5, 19 * z); return lamp }
const wide = () => { const lamp = low(sun(0, true)); lamp.shadow.camera.left = lamp.shadow.camera.bottom = -12; lamp.shadow.camera.right = lamp.shadow.camera.top = 12; return lamp }
/** The shaders of everybody are made anew for another lamp or floor, and that takes longer than all the pictures. */
let plain: ReturnType<typeof wide> | undefined
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial())
floor.receiveShadow = true
/** Each says what else is in the scene, the camera whose picture counts, and what is drawn before it. */
const REAL: [string, () => { things: THREE.Object3D[]; camera: THREE.Camera; before?: () => void; alone?: boolean }][] = [
  ['she, by a camera that sees so far that the plane at its end cannot be worked out', () => ({ things: [], camera: facing(ana, false, new THREE.PerspectiveCamera(50, 1.5, 1e-6, 1e27)) })],
  ['she, drawn without a scene', () => ({ things: [], camera: facing(ana), alone: true })],
  ['her shadow, by a SunLight, which draws with other cameras than that of its shadow', () => {
    SunLight.registerNode(SunLightNode)
    const lamp = low(new SunLight('#fff', 3))
    for (let i = 0; i < lamp.shadow.getViewportCount(); i++) lamp.shadow.getCamera(i).layers.enable(1)
    return { things: [lamp], camera: ahead() }
  }],
  ['her shadow, in a map of four tiles', () => {
    const lamp = wide()
    lamp.position.add(new THREE.Vector3(-4, 0, -5))
    lamp.target.position.set(-4, 0, -5)
    ;(lamp.shadow as unknown as { shadowNode: unknown }).shadowNode = new TileShadowNode(lamp, { tilesX: 2, tilesY: 2 })
    return { things: [lamp, lamp.target], camera: ahead() }
  }],
  ['her shadow, beside a small mirror that is drawn first and shows neither', () => {
    const lamp = low((plain ??= wide()), 1, 0), glass = reflector(), mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicNodeMaterial({ colorNode: glass }))
    mirror.add(glass.target)
    mirror.position.set(-5.5, 1, 2.5)
    mirror.renderOrder = -1
    return { things: [lamp, lamp.target, mirror], camera: cam([-4.8, 1.2, 4], [-4.8, 0.6, 0]) }
  }],
  ['the shadow of a player, whom their own camera does not draw, after a portrait of somebody else', () => {
    const lamp = low((plain ??= wide())), portrait = cam([30, 1.5, 0], [35, 1.5, 0])
    lamp.shadow.camera.layers.enable(1)
    return { things: [lamp, lamp.target], camera: ahead(3), before: () => card.renderer.render(scene, portrait) }
  }],
]
test.each(REAL)('what three.js itself draws of somebody who comes back is that of now: %s', (_, set) => {
  const { things, camera, before, alone } = set(), hers = new Set<THREE.Object3D>(meshes(ana))
  // a lamp too is on a layer
  for (const thing of [floor, ...things]) thing.layers.enableAll(), scene.add(thing)
  if (alone) people.object.removeFromParent()
  /** how far each mesh of hers was off when it last went into a map, and when the picture showed it, or the floor with its shadow */
  const cast = new Map<THREE.Object3D, ReturnType<typeof apart>>(), shown: ReturnType<typeof apart>[] = []
  try {
    tell((human) => human.do('crouch'))
    for (let i = 0; i < 11; i++) passes(FOUR)
    for (let left = 2; left--; ) {
      passes(FOUR)
      // three.js makes the map of a lamp once for each camera in a frame
      card.renderer.updateFrame(FOUR)
      if (!left) card.drew = (object, by, map) => {
        if (hers.has(object) && map) cast.set(object, apart(drawn(ana), drawn(eva)))
        else if (by === camera && object === floor && things.length) shown.push(...cast.values())
        else if (by === camera && hers.has(object) && !things.length) shown.push(apart(drawn(ana), drawn(eva)))
      }
      before?.()
      card.renderer.render(alone ? people.object : scene, camera)
      card.drew = undefined
      // Eva is worked out in the next step because of this one. It comes last: a lamp whose first picture asks nobody about ana has her worked out to be safe.
      if (!alone) picture(facing(eva))
    }
    together()
    // skin, head, shirt, trousers and hair at the least
    expect(shown.length).toBeGreaterThan(4)
    expect(Math.max(...shown.map(({ skin }) => skin)), 'mm of skin').toBe(0)
    expect(Math.max(...shown.map(({ cloth }) => cloth)), 'mm of cloth').toBeLessThan(DEGREE)
  } finally {
    card.drew = undefined
    scene.add(people.object)
    for (const thing of [floor, ...things]) thing.removeFromParent()
  }
})
test('a layer that everything of somebody is moved to takes all of them along', () => {
  const by = (on: number) => { const camera = facing(ana); camera.layers.set(on); camera.updateMatrixWorld(); return looks(camera).map(({ object }) => all.indexOf(object)).filter((i) => i >= 0) }
  const all = meshes(ana)
  both(true)
  const before = by(1)
  expect(before.length).toBeGreaterThan(4)
  try {
    // what is not a mesh is on layer 0 until now, and all of it is toggled
    ana.object.traverse((part) => part.layers.toggle(5))
    ana.object.traverse((part) => part.layers.toggle(1))
    expect(by(5)).toEqual(before)
    expect(by(1)).toEqual([])
  } finally {
    ana.object.traverse((part) => part.layers.set(0))
  }
})

test('a new body that nobody saw come is right in the first picture', { timeout: 240_000 }, async () => {
  // it is a while before it is all told, so ana is held against herself: what comes little by little is over, and a second later the same pose looks the same
  eva.object.visible = false
  await waits(told(2))
  const said = later!
  later = undefined
  for (const say of said) say()
  await changed
  await meanwhile(10)
  ana.do('walk', { heading: 0 })
  await meanwhile(23, FOUR)
  both(true)
  const first = structuredClone(drawn(ana))
  vi.advanceTimersByTime(1000)
  people.step(0)
  both(true)
  expect(apart(first, drawn(ana))).toEqual({ skin: 0, cloth: 0 })
})
