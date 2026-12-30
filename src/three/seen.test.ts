/** How tall somebody is in the picture, which chooses the version and how much hair is drawn, wherever the camera hangs and however big their group is. */
import * as THREE from 'three/webgpu'
// what every picture of three.js begins with, taken from three.js itself
import StandardDrawingPipeline from 'three/src/renderers/common/StandardDrawingPipeline.js'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import type { OnStage } from '../viewer/person/figure.ts'
import type { Human, People } from './people.ts'
import { unseen } from './testing.ts'

const TALL = 1080
let people: People, human: Human
const level = () => (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[7].level
beforeAll(async () => {
  people = await unseen()
  human = await people.add({ seed: 7, sex: 'female', height: 1.7, hair: { style: 'long', type: 'straight' } })
  vi.useFakeTimers({ toFake: ['performance'] })
}, 240_000)
afterAll(() => {
  vi.useRealTimers()
  people.dispose()
})

const renderer = { sortObjects: false }
/** Says what a picture of so many pixels draws of the skin below the neck. Three.js looks through the scene once for every camera, and asks each mesh again just before it draws it. */
function drawn(scene: THREE.Scene, camera: THREE.PerspectiveCamera, { tall = TALL, target = null as { width: number; height: number } | null, shadow = false } = {}) {
  scene.updateMatrixWorld(true)
  camera.updateMatrixWorld()
  Object.assign(renderer, { getDrawingBufferSize: (to: THREE.Vector2) => to.set(tall * camera.aspect, tall), getRenderTarget: () => target })
  const pipeline = new StandardDrawingPipeline() as unknown as { renderer: unknown; project(...all: unknown[]): void }
  const list: { object: THREE.Mesh; group: { count: number } | null }[] = [], items = { push: (object: THREE.Mesh, _g: unknown, _m: unknown, _o: unknown, _z: unknown, group: { count: number } | null) => list.push({ object, group }), pushLight() {} }
  scene.overrideMaterial = shadow ? Object.assign(new THREE.NodeMaterial(), { isShadowPassMaterial: true }) : null
  pipeline.renderer = renderer
  human.object.traverse((o) => (o.frustumCulled = false))
  pipeline.project(scene, camera, 0, items, { shadowPass: shadow })
  for (const { object, group } of list) object.onBeforeRender(renderer as never, scene, camera, object.geometry, object.material as THREE.Material, group as never)
  scene.overrideMaterial = null
  return list.filter(({ object, group }) => group && object.material instanceof Array && object instanceof THREE.SkinnedMesh && object.material.length > 2).reduce((sum, { group }) => sum + group!.count / 3, 0)
}
/** One picture, and one step of everybody after it. */
function picture(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  drawn(scene, camera)
  people.step(0)
  const hair = human.object.getObjectByName('hair-head') as THREE.Mesh, head = human.object.getObjectByName('head')!
  // what the camera itself makes of a stick as tall as the person that stands up where the head is
  const size = head.getWorldScale(new THREE.Vector3()).y * human.person.height, at = head.getWorldPosition(new THREE.Vector3()), inView = at.clone().applyMatrix4(camera.matrixWorldInverse.copy(camera.matrixWorld).invert())
  const unit = 1 / camera.getWorldScale(new THREE.Vector3()).y, ends = [-0.5, 0.5].map((h) => new THREE.Vector3(0, h * size * unit, -inView.length()).applyMatrix4(camera.projectionMatrix).y)
  return { pixels: level().pixels, version: level().now, right: ((ends[1] - ends[0]) * TALL) / 2, hair: hair.geometry.drawRange.count }
}
/** Somebody in a group of some size, and a camera so many meters in front of their face, by itself or held by a player who has gone somewhere else. */
function seen({ size = 1, away = 2, player, held = 1 }: { size?: number; away?: number; player?: [number, number, number]; held?: number }) {
  vi.advanceTimersByTime(5000)
  const scene = new THREE.Scene(), group = new THREE.Group(), camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 500), place = player ?? [0, 0, 0]
  group.position.set(...place)
  group.scale.setScalar(size)
  group.add(people.object)
  scene.add(group)
  if (player) {
    const body = new THREE.Group()
    body.position.set(place[0] + away, 1.55 * size, place[2])
    body.rotation.y = Math.PI / 2
    body.scale.setScalar(held)
    body.add(camera)
    scene.add(body)
  } else {
    camera.position.set(0, 1.55 * size, away)
    scene.add(camera)
  }
  return picture(scene, camera)
}

test('a camera that a player carries far from the middle of the world sees somebody near as near', () => {
  const free = seen({}), carried = seen({ player: [40, 0, 0] })
  expect(free.right).toBeGreaterThan(1000)
  expect(free.pixels / free.right).toBeCloseTo(1, 2)
  expect(carried.pixels / carried.right).toBeCloseTo(1, 2)
  expect(carried.version).toBe(0)
  expect(carried.hair / free.hair).toBeCloseTo(1, 1)
})
test('and so does a camera in a group of another size', () => {
  const free = seen({}), carried = seen({ player: [40, 0, 0], held: 3 })
  expect(carried.pixels / carried.right).toBeCloseTo(1, 2)
  expect(carried.hair / free.hair).toBeCloseTo(1, 1)
})
// the same picture: half as big and half as far away
test.each([[0.5, 5, 1], [2, 5, 0], [0.5, 1.5, 0], [2, 16, 1]])('somebody in a group of %s times the size, %s m away, is as tall as they look: version %s', (size, away, version) => {
  const scaled = seen({ size, away }), alike = seen({ away: away / size })
  expect(scaled.pixels / scaled.right).toBeCloseTo(1, 2)
  expect(alike.pixels / alike.right).toBeCloseTo(1, 2)
  expect(scaled.version).toBe(version)
  expect(scaled.version).toBe(alike.version)
  expect(scaled.hair / alike.hair).toBeCloseTo(1, 1)
})

/** A camera so many meters in front of the face. */
const facing = (away: number) => { const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 500); camera.position.set(0, 1.55, away); return camera }
const placed = () => { vi.advanceTimersByTime(5000); const scene = new THREE.Scene(); people.object.removeFromParent(); scene.add(people.object); return scene }
const FRAME = 1000 / 60
/** triangles of the skin below the neck that each version draws */
const whole = { near: 0, reduced: 0, far: 0 }
test('each version draws less of the skin than the one before', () => {
  for (const [name, away] of [['near', 2], ['reduced', 8], ['far', 60]] as const) { const scene = placed(); drawn(scene, facing(away)); people.step(0); whole[name] = drawn(scene, facing(away)) }
  expect(whole.near).toBeGreaterThan(whole.reduced * 2)
  expect(whole.reduced).toBeGreaterThan(whole.far * 2)
})
test.each([4, 50])('a portrait that is drawn in one picture of %s is near, and the view from afar beside it does not flicker', (every) => {
  const scene = placed(), street = facing(60), portrait = facing(1.5), versions: number[] = [], portraits: number[] = []
  for (let i = 0; i < every * 5; i++) {
    vi.advanceTimersByTime(FRAME)
    people.step(1 / 60)
    drawn(scene, street)
    if (i % every === 0) portraits.push(drawn(scene, portrait, { tall: 700 }))
    if (i >= every) versions.push(level().now)
  }
  expect(new Set(portraits)).toEqual(new Set([whole.near]))
  expect(new Set(versions)).toEqual(new Set([0]))
})
test('somebody who gets smaller goes over once nobody has seen them near for a while', () => {
  const scene = placed()
  drawn(scene, facing(1.5))
  const versions = Array.from({ length: 150 }, () => { vi.advanceTimersByTime(FRAME); people.step(1 / 60); drawn(scene, facing(60)); return level().now }), change = versions.indexOf(2)
  expect(change * FRAME).toBeGreaterThan(900)
  expect(change * FRAME).toBeLessThan(2100)
  expect(new Set(versions.slice(change))).toEqual(new Set([2]))
})
test('a camera that comes closer while everybody is paused has them near in the same picture, with their clothes and folds worked out for it', () => {
  const scene = placed()
  human.do('walk', { heading: 0 })
  for (let i = 0; i < 40; i++) { vi.advanceTimersByTime(FRAME * 4); people.step(1 / 15); drawn(scene, facing(60)) }
  expect(level().now).toBe(2)
  const face = facing(60)
  face.position.z = human.at[2] + 1.5
  expect(drawn(scene, face)).toBe(whole.near)
  const lists = () => human.object.children[0].children.filter((c) => c instanceof THREE.SkinnedMesh).flatMap(({ geometry }) => ['normal', 'position', 'liveOffset'].map((n) => geometry.getAttribute(n) as unknown as { array: Float32Array; data?: { array: Float32Array } } | undefined).map((a) => (a?.data?.array ?? a?.array ?? new Float32Array()).slice()))
  const paused = lists()
  people.step(0)
  // counted, because a table of that many numbers takes minutes to print
  expect(lists().reduce((n, list, l) => n + list.reduce((m, v, i) => m + +(v !== paused[l][i]), 0), 0)).toBe(0)
  human.stop()
  for (let i = 0; i < 60; i++) people.step(1 / 15)
  human.place({ at: [0, 0, 0], facing: 0 })
  people.step(1 / 15)
})
test('the lamp of a street with a shadow is no viewer', () => {
  const scene = placed(), lamp = new THREE.SpotLight(), { camera } = lamp.shadow
  lamp.position.set(0, 4, 1)
  scene.add(lamp, lamp.target)
  for (let i = 0; i < 5; i++) {
    people.step(1 / 60)
    scene.updateMatrixWorld(true)
    lamp.shadow.updateMatrices(lamp)
    drawn(scene, camera, { shadow: true, target: { width: 512, height: 512 } })
    drawn(scene, facing(60))
  }
  expect(camera).toBeInstanceOf(THREE.PerspectiveCamera)
  expect(level().now).toBe(2)
})
test('a poster larger than the screen is drawn for its own size', () => {
  const scene = placed(), camera = facing(4)
  for (let i = 0; i < 3; i++) people.step(1 / 60), drawn(scene, camera, { tall: 300 })
  expect(level().now).toBe(1)
  expect(drawn(scene, camera, { tall: 300, target: { width: 2048, height: 2048 } })).toBe(whole.near)
})

// a game may turn a bone by itself after everybody has moved, to point or to aim
test.each(['walking', 'paused'])('a bone that somebody else turned stays as it is while cameras come and go: %s', (how) => {
  const scene = placed(), side = facing(8), close = facing(20), arm = human.object.getObjectByName('upperarm_l')!, hand = human.object.getObjectByName('hand_l')!, seen = new Set<number>()
  if (how === 'walking') human.do('walk', { heading: 0 })
  const turn = () => {
    vi.advanceTimersByTime(FRAME * 8)
    people.step(1 / 15)
    arm.rotateZ(1.2)
  }
  for (let i = 0; i < 20; i++) turn(), drawn(scene, close)
  expect(level().now).toBe(1)
  /** every place and turn of the person, with the eyes; what the scene does is not the person */
  const held = () => { scene.updateMatrixWorld(true); const all: number[] = [...hand.getWorldPosition(new THREE.Vector3()).toArray()]; human.object.traverse((o) => all.push(...o.quaternion.toArray(), ...o.position.toArray())); return all }
  for (let i = 0; i <= 30; i++) {
    if (how === 'walking') turn()
    const before = held()
    close.position.z = human.at[2] + 20 * (1.3 / 20) ** (i / 30)
    drawn(scene, side)
    drawn(scene, close)
    seen.add(level().now)
    expect(held()).toEqual(before)
  }
  expect(seen).toEqual(new Set([1, 0]))
  human.stop()
  for (let i = 0; i < 60; i++) people.step(1 / 15)
  human.place({ at: [0, 0, 0], facing: 0 })
  people.step(1 / 15)
})
test('a picture all around, by a CubeCamera, has whoever stands beside it near, with all their hair', () => {
  const scene = placed(), target = new THREE.CubeRenderTarget(2048), cube = new THREE.CubeCamera(0.1, 100, target), hair = human.object.getObjectByName('hair-head') as THREE.Mesh
  cube.position.set(0, 1.5, 1.5)
  cube.coordinateSystem = THREE.WebGPUCoordinateSystem
  cube.updateCoordinateSystem()
  scene.add(cube)
  drawn(scene, facing(60))
  expect(level().now).toBe(2)
  for (const camera of cube.children as THREE.PerspectiveCamera[]) expect(drawn(scene, camera, { target })).toBe(whole.near)
  const all = hair.geometry.drawRange.count
  // a camera of the same width that stands upright
  const upright = facing(1.5)
  upright.position.y = 1.5
  upright.fov = 90
  upright.updateProjectionMatrix()
  drawn(scene, upright, { target })
  expect(all).toBeGreaterThan(0)
  expect(all).toBe(hair.geometry.drawRange.count)
})
