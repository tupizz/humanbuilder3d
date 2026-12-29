/** How tall somebody is in the picture, which chooses the version and how much hair is drawn, wherever the camera hangs and however big their group is. */
import * as THREE from 'three/webgpu'
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { OnStage } from '../viewer/person/figure.ts'
import type { Human, People } from './people.ts'
import { unseen } from './testing.ts'

const TALL = 1080
let people: People, human: Human
const level = () => (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[7].level
beforeAll(async () => {
  people = await unseen()
  human = await people.add({ seed: 7, sex: 'female', height: 1.7, hair: { style: 'long', type: 'straight' } })
}, 240_000)
afterAll(() => people.dispose())

/** One picture as the renderer would take it: every mesh of the person is asked just before it is drawn. */
function picture(scene: THREE.Object3D, camera: THREE.PerspectiveCamera) {
  scene.updateMatrixWorld(true)
  const renderer = { getDrawingBufferSize: (to: THREE.Vector2) => to.set(TALL * camera.aspect, TALL) }
  human.object.traverse((o) => o instanceof THREE.Mesh && o.onBeforeRender(renderer as never, scene as never, camera, o.geometry, o.material as THREE.Material, undefined as never))
  people.step(0)
  const hair = human.object.getObjectByName('hair-head') as THREE.Mesh, head = human.object.getObjectByName('head')!
  // what the camera itself makes of a stick as tall as the person that stands up where the head is
  const size = head.getWorldScale(new THREE.Vector3()).y * human.person.height, at = head.getWorldPosition(new THREE.Vector3()), inView = at.clone().applyMatrix4(camera.matrixWorldInverse.copy(camera.matrixWorld).invert())
  const unit = 1 / camera.getWorldScale(new THREE.Vector3()).y, ends = [-0.5, 0.5].map((h) => new THREE.Vector3(0, h * size * unit, -inView.length()).applyMatrix4(camera.projectionMatrix).y)
  return { pixels: level().pixels, version: level().now, right: ((ends[1] - ends[0]) * TALL) / 2, hair: hair.geometry.drawRange.count }
}
/** Somebody in a group of some size, and a camera so many meters in front of their face, by itself or held by a player who has gone somewhere else. */
function seen({ size = 1, away = 2, player, held = 1 }: { size?: number; away?: number; player?: [number, number, number]; held?: number }) {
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
