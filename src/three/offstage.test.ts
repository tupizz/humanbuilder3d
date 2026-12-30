/**
 * Whoever no camera sees goes on as before, and is not worked out. Each test has two people with the same numbers and the same orders in the same place: `eva`, whom a camera of her own
 * watches all the time, and `ana`, whom nobody sees until it is said. Layers keep the two apart. What they do must be the same in every step, and what is drawn of them in the first picture that shows ana.
 *
 * What could go wrong: an order ends in another tick, or with another box in hand; the first picture shows the skin, the clothes or the lids of the last time she was seen; a shadow
 * lags behind its owner, or is left out because its owner is not in the picture; the wrong camera decides, or the last of several; a camera without perspective, a mirror, or one
 * of the six of a CubeCamera is not heard; a pause hides that she is late; an arm reaches into the picture while the rest is outside; clothes that learnt meanwhile, or a new body, start from the old pose.
 */
import * as THREE from 'three/webgpu'
// what every picture of three.js begins with, taken from three.js itself
import StandardDrawingPipeline from 'three/src/renderers/common/StandardDrawingPipeline.js'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import type { Human, People } from './people.ts'
import { threaded, unseen, type Made } from './testing.ts'

const TALL = 2000, FRAME = 1000 / 60, WHO = { seed: 7, sex: 'female', height: 1.7, hair: { style: 'long', type: 'straight' } } as const
const made: Made[] = []
let people: People, ana: Human, eva: Human
const scene = new THREE.Scene(), pair = (who = WHO as object) => Promise.all([people.add(who), people.add(who)])
/** the layer that somebody and whoever looks at them are on */
const layer = (human: Human) => (human === ana ? 1 : 2)
beforeAll(async () => {
  people = await unseen({ worker: threaded(made) })
  scene.add(people.object)
  await Promise.all([people.bring('crouch'), people.bring('stairs')])
  ;[ana, eva] = await pair()
  await Promise.all([ana.ready, eva.ready])
  // the first walk takes their clothes over to how they learnt to move, seen or not
  tell((human) => human.do('walk', { heading: 0 }))
  for (let i = 0; i < 60; i++) people.step(1 / 60)
  vi.useFakeTimers({ toFake: ['performance'] })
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
function goes(steps: number, see = false, each?: () => void): void {
  for (let i = 0; i < steps; i++) {
    vi.advanceTimersByTime(FRAME)
    people.step(1 / 60)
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
    for (let i = 0; i < list.length; i++) off[part] = Math.max(off[part], Math.abs(list[i] - to[i]) * 1000)
  }
  return off
}
/** Every bone, both eyes and the place: what they do, whoever sees it. */
const stands = ({ object, at, facing, speed, doing, has }: Human) => { const all: number[] = [...at, facing, speed, ...(has ? [...has.at, ...has.turn] : [])]; object.traverse((o) => { if (o !== object) all.push(...o.position.toArray(), ...o.quaternion.toArray()) }); return { doing, all } }
/** how often the skin of somebody was worked out so far */
const worked = (human: Human) => meshes(human).reduce((n, { geometry }) => n + ((geometry.getAttribute('liveOffset') as unknown as { data?: THREE.InterleavedBuffer } | undefined)?.data?.version ?? 0), 0)
/** Clothes are fitted again once a joint has turned by a degree, so on eva they may be that much late: src/render/cloth.ts. */
const DEGREE = 1.5
const alike = () => { together(); const { skin, cloth } = apart(drawn(ana), drawn(eva)); expect(skin, 'mm of skin').toBe(0); expect(cloth, 'mm of cloth').toBeLessThan(DEGREE) }
/** They do the same. A table of all bones for each step would take longer than the steps. */
const together = () => { const [a, b] = [stands(ana), stands(eva)]; expect(a.doing).toBe(b.doing); expect(a.all.length).toBe(b.all.length); expect(a.all.findIndex((v, i) => v !== b.all[i]), 'the first number that differs').toBe(-1) }
/** Both do it. */
const tell = (order: (human: Human) => void) => [ana, eva].forEach(order)

beforeEach(() => {
  people.object.scale.setScalar(1)
  tell((human) => {
    human.object.visible = true
    if (human.has) human.do('put')
    else human.stop()
  })
  for (let i = 0; i < 40 || ((ana.has || eva.has) && i < 200); i++) people.step(1 / 15)
  tell((human) => human.place({ at: [0, 0, 0], facing: 0 }))
  vi.advanceTimersByTime(5000)
  goes(3, true)
  alike()
  leaves()
})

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

const BOX = { size: [0.34, 0.28, 0.28], mass: 8 } as const, CUP = { size: [0.07, 0.1, 0.07], mass: 0.3 } as const
type Acts = (human: Human) => { action: string; status: string }
/** goes on until both are done with it, which has to be in the same step */
const until = (act: Acts, see: () => boolean) => {
  const jobs = [ana, eva].map(act)
  for (let i = 0; i < 1500 && jobs.some(({ status }) => status === 'running'); i++) {
    goes(1, see())
    expect(jobs[0].status).toBe(jobs[1].status)
    together()
  }
  expect(jobs.map(({ status }) => status)).toEqual(['done', 'done'])
}
test.each<[string, Acts[]]>([
  ['takes a box, carries it and puts it down', [(h) => h.do('take', { thing: BOX }), (h) => h.do('walk', { to: [0.8, 0, 1.2] }), (h) => h.do('put')]],
  ['takes a box to the shoulder', [(h) => h.do('take', { thing: BOX, to: 'shoulder' }), (h) => h.do('put')]],
  ['takes something light in the left hand, up some stairs and down', [(h) => h.do('take', { thing: CUP, to: 'hand', side: 'left' }), (h) => h.do('stairs', { direction: 'up', count: 4 }), (h) => h.do('walk', { to: [h.at[0], h.at[1], h.at[2] + 1] }), (h) => h.do('put')]],
  ['goes down some stairs', [(h) => h.do('stairs', { direction: 'down', count: 4 })]],
])('whoever nobody sees does the same in the same steps, and is right in the first picture afterwards: %s', { timeout: 120_000 }, (_, acts) => {
  for (const act of acts) {
    const was = worked(ana)
    until(act, () => false)
    expect(worked(ana)).toBe(was)
    both(true)
    alike()
    leaves()
  }
})

test('a camera that turns while everybody is paused shows them as they are now', () => {
  tell((human) => human.do('crouch'))
  goes(50)
  expect(ana.doing).toBe('crouch')
  picture(facing(ana))
  alike()
})
test('in the middle of a blink the lids are where they should be', () => {
  let shut: number | undefined, i = 0
  const lids = () => { const [, list] = [...drawn(eva)].find(([name]) => /lashes position/.test(name))!; return list.slice() }, open = lids()
  // her lids are far from open
  for (; i < 900 && shut === undefined; i++) { goes(1); if (lids().reduce((most, v, k) => Math.max(most, Math.abs(v - open[k])), 0) > 0.004) shut = i }
  expect(shut).toBeDefined()
  both(true)
  alike()
})
test('one camera is enough, whichever is asked first, also one without perspective, or one that comes round only now and then', () => {
  tell((human) => human.do('walk', { heading: 0 }))
  const away = () => picture(facing(ana, true)), seen = [() => { away(); picture(facing(ana)) }, () => { picture(facing(ana)); away() }, () => { away(); picture(facing(ana, false, flat())) }, () => { picture(facing(ana, false, flat())); away() }]
  for (const show of seen) {
    goes(12)
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(FRAME)
      people.step(1 / 60)
      picture(facing(eva))
      show()
      alike()
    }
  }
  for (let i = 1; i <= 100; i++) {
    vi.advanceTimersByTime(FRAME)
    people.step(1 / 60)
    picture(facing(eva))
    away()
    if (i % 50) continue
    picture(facing(ana))
    alike()
  }
})
test('a camera without perspective that looks elsewhere does not have them worked out', () => {
  goes(2, true)
  for (let i = 0; i < 2; i++) picture(facing(ana, true, flat())), people.step(1 / 60)
  const was = worked(ana)
  tell((human) => human.do('walk', { heading: 0 }))
  for (let i = 0; i < 20; i++) people.step(1 / 60), picture(facing(ana, true, flat()))
  expect(worked(ana)).toBe(was)
})
test('a picture all around has whoever stands behind the camera', () => {
  const cube = new THREE.CubeCamera(0.1, 100, new THREE.CubeRenderTarget(TALL))
  cube.coordinateSystem = THREE.WebGPUCoordinateSystem
  cube.updateCoordinateSystem()
  tell((human) => human.do('walk', { heading: 0 }))
  goes(30)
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
  goes(40, true)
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
      vi.advanceTimersByTime(FRAME)
      people.step(1 / 60)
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
  for (let i = 0; i < 20; i++) people.step(1 / 60)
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
  goes(30)
  for (let i = 0; i < 4; i++) {
    vi.advanceTimersByTime(FRAME)
    people.step(1 / 60)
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
    people.step(1 / 60)
    for (const lamp of [sun(45, false), sun(60, true), sun(40, false, 12)]) {
      scene.add(lamp, lamp.target)
      picture(facing(ana, true), [lamp])
      lamp.removeFromParent()
      lamp.target.removeFromParent()
    }
  }
  expect(worked(ana)).toBe(was)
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
test.each<[string, number, (human: Human) => void, number]>([
  ['standing', 1, () => {}, 10],
  ['with a box on the shoulder', 1, (h) => void h.do('take', { thing: BOX, to: 'shoulder' }), 420],
  ['running', 1, (h) => void h.do('run', { heading: 0 }), 90],
  ['down on the floor', 1, (h) => void h.do('crouch'), 60],
  ['twice as big as people are', 2, (h) => void h.do('walk', { heading: 0 }), 50],
])('a hand or a lock of hair that is all there is of them in the picture is enough: %s', (_, size, order, steps) => {
  people.object.scale.setScalar(size)
  tell(order)
  for (let i = 0; i < steps; i++) people.step(1 / 60)
  const { min, max } = reach(eva), middle = min.clone().add(max).multiplyScalar(0.5), EDGE = 0.002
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
})

test('clothes and lids that learnt while nobody saw them, and a new body, are right in the first picture', { timeout: 240_000 }, async () => {
  const old = [ana, eva]
  vi.useRealTimers()
  try {
    ;[ana, eva] = await pair({ ...WHO, seed: 8 })
    // seen once before anything was learnt
    both(true)
    const goesOn = async (n: number, what?: () => boolean) => { for (let i = 0; i < n || (what && !what()); i++) { people.step(1 / 60); both(false); await new Promise((next) => setTimeout(next, i % 5 ? 0 : 5)) } }
    /** for so many people the workers have said all there is to say */
    const told = (people: number) => () => made.reduce((n, { said }) => n + said.filter(({ what }) => what === 'lap').length, 0) >= people
    await goesOn(10, told(4))
    await goesOn(10)
    tell((human) => human.do('walk', { heading: 0 }))
    await goesOn(60)
    tell((human) => human.stop())
    await goesOn(150)
    both(true)
    alike()
    const changed = Promise.all([ana, eva].map((human) => people.change(human, { weight: 85 })))
    await goesOn(10, told(6))
    await changed
    await goesOn(10)
    tell((human) => human.do('walk', { heading: 0 }))
    await goesOn(90)
    both(true)
    // each has had their new body for another while, so ana is held against herself: what comes little by little is over, and a second later the same pose looks the same
    const first = new Map([...drawn(ana)].map(([name, list]) => [name, list.slice()]))
    await new Promise((next) => setTimeout(next, 1000))
    people.step(0)
    both(true)
    expect(apart(first, drawn(ana))).toEqual({ skin: 0, cloth: 0 })
  } finally {
    people.remove(ana)
    people.remove(eva)
    ;[ana, eva] = old
    vi.useFakeTimers({ toFake: ['performance'] })
  }
})
