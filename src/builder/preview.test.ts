/** The preview on the real studio, which draws on a card in Node. Only the people are played: they need workers and a browser. */
import { canvas, picture } from '../render/testing.ts'
import { Object3D } from 'three/webgpu'
import { beforeEach, expect, test, vi } from 'vitest'
import { changePerson, createCharacter, personOf, type Character, type Person } from '../index.ts'
import type { Studio } from '../three/index.ts'
import { preview } from './preview.ts'

/** Whoever stands there, and the body that is still on its way. */
const scene = vi.hoisted(() => ({ human: undefined as any, arrive: undefined as undefined | (() => void) }))
vi.mock('../three/index.ts', async (original) => ({
  ...await original<typeof import('../three/index.ts')>(),
  People: { create: async () => ({
    object: new Object3D(), hold() {}, step() {}, dispose() {}, prepare: async () => {},
    add: async (character: Character) => (scene.human = Object.assign(standing(personOf(character)), { character })),
    change: (human: { shown: Person }, person: Person) => new Promise<void>((done) => (scene.arrive = () => { human.shown = person; done() })),
  }) },
}))
const standing = (shown: Person) => {
  const object = new Object3D(), head = new Object3D()
  head.name = 'head'
  object.add(head)
  return { shown, object, center: [0, 0, 0], speed: 0, feel() {}, do() {}, stop() {}, reconsiderDetail() {} }
}

const observers = new Set<() => void>()
let now = 0
beforeEach(() => {
  observers.clear()
  Object.assign(globalThis, {
    matchMedia: () => ({ matches: false }),
    ResizeObserver: function (told: () => void) { return { observe: () => observers.add(told), disconnect: () => observers.delete(told) } },
  })
})
const pictures = (many: number) => { for (let i = 0; i < many; i++) picture((now += 1000 / 60)) }

test.each([
  ['face', 0, 0, 0.13], ['face', 0, 600, 0.13], ['hair', 0, 0, 0.1], ['mood', 600, 0, 0.13], ['body', 0, 0, undefined],
] as const)('a page that hides the builder on %s, at %i by %i, while somebody grows finds them where the visitor left the camera', async (part, width, height, below) => {
  const page = canvas(), sized = (clientWidth: number, clientHeight: number) => {
    Object.assign(page, { clientWidth, clientHeight })
    observers.forEach((told) => told())
  }
  const small = createCharacter({ person: { seed: 7, height: 1.6 } }), tall = createCharacter({ ...small, person: changePerson(personOf(small), { height: 1.9 }) })
  let studio!: Studio
  const view = preview(page, small, part, { parts: [part], onReady: (made) => void (studio = made) }, (why) => { throw why })
  sized(800, 600)
  await vi.waitFor(() => { pictures(1); expect(studio).toBeDefined() }, 30_000)
  const { camera, controls } = studio
  controls.dispatchEvent({ type: 'start' } as never)
  camera.position.sub(controls.target).applyAxisAngle(camera.up, 1).add(controls.target)
  pictures(3)
  const side = controls.getAzimuthalAngle(), far = camera.position.distanceTo(controls.target)

  void view.change(small, tall)
  sized(width, height)
  scene.arrive!()
  pictures(3)
  expect(camera.position.toArray().every(Number.isFinite), 'while nobody sees it').toBe(true)
  sized(800, 600)
  pictures(60)
  expect(controls.getAzimuthalAngle()).toBeCloseTo(side, 3)
  expect(controls.target.y).toBeCloseTo(below ? 1.9 - below : 1.9 * 0.535, 3)
  // a head is as large as before, and a whole person who grew is seen from as much further away
  expect(camera.position.distanceTo(controls.target) / far).toBeCloseTo(below ? 1 : 1.9 / 1.6, 2)
  view.dispose()
})
