/** The preview on the real studio, which draws on a card in Node. Only the people are played: they need workers and a browser. */
import { canvas, picture } from '../render/testing.ts'
import { DirectionalLight, Object3D, Vector3 } from 'three/webgpu'
import { beforeEach, expect, test, vi } from 'vitest'
import { changePerson, createCharacter, personOf, type Character, type Person } from '../index.ts'
import type { Studio } from '../three/index.ts'
import type { Part } from './edit.ts'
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

/** A page on which the builder stands and the visitor has turned the camera and come a fifth closer. */
async function visited(part: Part, character: Character, width = 800, height = 600) {
  const page = canvas(), told = () => observers.forEach((one) => one())
  /** `tell` is off where a browser says nothing: the page is as large as it was when the observer last looked. */
  const sized = (clientWidth: number, clientHeight: number, tell = true) => {
    Object.assign(page, { clientWidth, clientHeight })
    if (tell) told()
  }
  let studio!: Studio
  const view = preview(page, character, part, { parts: [part], onReady: (made) => void (studio = made) }, (why) => { throw why })
  sized(width, height)
  await vi.waitFor(() => { pictures(1); expect(studio).toBeDefined() }, 30_000)
  const { camera, controls } = studio, far = () => camera.position.distanceTo(controls.target), opened = far()
  controls.dispatchEvent({ type: 'start' } as never)
  camera.position.sub(controls.target).applyAxisAngle(camera.up, 1).multiplyScalar(0.8).add(controls.target)
  pictures(3)
  expect(far() / opened).toBeCloseTo(0.8, 3)
  return { studio, view, sized, far, side: () => controls.getAzimuthalAngle() }
}

test.each([
  ['face', 0, 0, 0.13], ['face', 0, 600, 0.13], ['hair', 0, 0, 0.1], ['mood', 600, 0, 0.13], ['body', 0, 0, undefined],
] as const)('a page that hides the builder on %s, at %i by %i, while somebody grows finds them from the side and as near as the visitor left the camera', async (part, width, height, below) => {
  const small = createCharacter({ person: { seed: 7, height: 1.6 } }), tall = createCharacter({ ...small, person: changePerson(personOf(small), { height: 1.9 }) })
  const { studio: { camera, controls }, view, sized, far, side } = await visited(part, small), turned = side(), near = far()

  void view.change(small, tall)
  sized(width, height)
  scene.arrive!()
  pictures(3)
  expect(camera.position.toArray().every(Number.isFinite), 'while nobody sees it').toBe(true)
  sized(800, 600)
  pictures(60)
  expect(side()).toBeCloseTo(turned, 3)
  expect(controls.target.y).toBeCloseTo(below ? 1.9 - below : 1.9 * 0.535, 3)
  // a head is as large as before, and a whole person who grew is seen from as much further away
  expect(far() / near).toBeCloseTo(below ? 1 : 1.9 / 1.6, 2)
  view.dispose()
})

/** How far away a lens of 14 degrees shows so many meters from top to bottom, for a camera that stands 7 cm higher with each meter. */
const shows = (meters: number) => meters * Math.hypot(1, 0.07) / 2 / Math.tan(7 * Math.PI / 180)
/** The lens, and how far the shadow reaches. */
const light = ({ scene, camera }: Studio) => {
  const { shadow } = scene.children.find((one) => one instanceof DirectionalLight && one.castShadow) as DirectionalLight
  return [camera.fov, shadow.camera.right, shadow.normalBias, shadow.bias]
}

test.each(['face', 'hair', 'mood'] as const)('a window that takes another shape on %s keeps the side and the zoom of the visitor, in the light of its new shape', async (part) => {
  const person = createCharacter({ person: { seed: 7, height: 1.6 } })
  const { studio, view, sized, far, side } = await visited(part, person), turned = side()
  // the bar of a phone browser goes away, a window on a desk becomes narrow, a tablet is turned, and all come back
  for (const [width, height] of [[800, 660], [800, 600], [382, 787], [800, 600], [390, 956], [646, 700]]) {
    sized(width, height)
    pictures(3)
    // as large as for somebody who has had this window all along
    const all = await visited(part, person, width, height)
    expect(far(), `${width} x ${height}`).toBeCloseTo(all.far(), 3)
    expect(side()).toBeCloseTo(turned, 3)
    expect(light(studio), `${width} x ${height}`).toEqual(light(all.studio))
    all.view.dispose()
  }
  view.dispose()
})

// A head needs 0.4 m from top to bottom and 0.32 m from side to side, and with the hair 0.56 and 0.48 m.
test.each([['face', 0.4, 0.32], ['hair', 0.56, 0.48], ['mood', 0.4, 0.32]] as const)('%s is as large as the window has room for, in the narrowest too', async (part, tall, wide) => {
  for (const [width, height] of [[1400, 787], [466, 322], [390, 417], [500, 1000], [382, 787], [390, 956], [300, 1200]]) {
    const { view, far } = await visited(part, createCharacter({ person: { seed: 7, height: 1.6 } }), width, height)
    expect(far(), `${width} x ${height}`).toBeCloseTo(0.8 * shows(Math.max(tall, wide * height / width)), 3)
    view.dispose()
  }
})

// Measured on the finished cuts from the head bone: a ponytail reaches 0.15 m back with nearly all of its hair, and the nose of the largest head 0.16 m forward.
test.each(['face', 'mood'] as const)('in a window under half as wide as tall, %s has room for hair that is tied back when the head is turned aside, and nothing moves from the front', async (part) => {
  const person = createCharacter({ person: { seed: 7, height: 1.6 } })
  for (const [width, height] of [[390, 956], [366, 1065], [500, 1000], [800, 600]]) {
    const { studio: { camera, controls }, view, far } = await visited(part, person, width, height)
    // as near as the tab opens, and then from this side
    const from = (degrees: number) => {
      camera.position.sub(controls.target).applyAxisAngle(camera.up, degrees * Math.PI / 180 - controls.getAzimuthalAngle()).setLength(shows(Math.max(0.4, 0.32 * height / width))).add(controls.target)
      pictures(3)
      camera.updateMatrixWorld()
      return (z: number) => Math.abs(new Vector3(0, 1.45, z).project(camera).x)
    }
    from(0)
    const near = far(), narrow = width / height < 0.5
    expect(controls.target.z, `${width} x ${height}`).toBeCloseTo(0.035, 6)
    for (const side of [90, -90]) {
      const across = from(side)
      expect(far()).toBeCloseTo(near, 6)
      if (narrow) expect([across(-0.15) < 1, across(0.16) < 1], `${width} x ${height}`).toEqual([true, true])
      else expect(controls.target.z, `${width} x ${height}`).toBeCloseTo(0.035, 6)
    }
    from(180)
    expect(controls.target.z).toBeCloseTo(0.035, 6)
    view.dispose()
  }
})

test.each([[true, 800, 600], [false, 800, 600], [true, 600, 800]])('another tab while the page hides the builder is in the first picture after it (the browser tells: %s, %i x %i)', async (tell, width, height) => {
  const person = createCharacter({ person: { seed: 7, height: 1.6 } })
  for (const [from, to, tall, wide, below] of [['body', 'face', 0.4, 0.32, 0.13], ['face', 'hair', 0.56, 0.48, 0.1], ['move', 'mood', 0.4, 0.32, 0.13]] as const) {
    const { studio: { controls, renderer }, view, sized, far } = await visited(from, person), drawn: number[][] = []
    sized(0, 0, tell)
    if (tell) pictures(3)
    view.focus(to)
    sized(width, height, tell)
    const draw = renderer.render
    renderer.render = function (...of) { drawn.push([controls.target.y, far()]); return draw.apply(this, of) }
    pictures(3)
    expect(drawn.length).toBeGreaterThanOrEqual(3)
    for (const [y, away] of drawn) {
      expect(y, `${from} to ${to}`).toBeCloseTo(1.6 - below, 3)
      expect(away, `${from} to ${to}`).toBeCloseTo(shows(Math.max(tall, wide * height / width)), 3)
    }
    view.dispose()
  }
})
