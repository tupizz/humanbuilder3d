/** A face that is asked to show something: what comes with it, what stays when the body changes, and that nobody else pays for it. */
import * as THREE from 'three/webgpu'
import type { Mesh } from 'three/webgpu'
import { expect, test } from 'vitest'
import { changePerson } from '../human/fields.ts'
import type { OnStage } from '../viewer/person/figure.ts'
import type { Human } from './people.ts'
import { somebody, steps } from './testing-box.ts'

const part = (who: Human, name: string) => who.object.getObjectByName(name) as Mesh, points = (who: Human, name: string) => Float32Array.from(part(who, name).geometry.getAttribute('position').array)
/** the farthest any point of a part went, metres */
const went = (a: Float32Array, b: Float32Array) => { let far = 0; for (let i = 0; i < a.length; i += 3) far = Math.max(far, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2])); return far }
const until = async (is: () => boolean) => { while (!is()) await new Promise((next) => setTimeout(next, 5)) }
/** how far apart the two rows of teeth are, metres: that says the same of every body */
const gap = (who: Human) => { const [upper, lower] = ['upper', 'lower'].map((name) => { const { array, count } = part(who, name).geometry.getAttribute('position'); let sum = 0; for (let i = 0; i < count; i++) sum += array[i * 3 + 1]; return sum / count }); return upper - lower }
/** Is told once in every picture, and keeps the farthest the teeth went from one to the next. No jaw moves faster than this lets it. */
const jaw = (who: Human) => { let was = gap(who); const told = { most: 0, look() { const now = gap(who); told.most = Math.max(told.most, Math.abs(now - was)); was = now } }; return told }
const CALM = 0.0015

test('somebody laughs, changes their weight meanwhile, and comes to rest', { timeout: 240_000 }, async () => {
  const { all, ana, made } = await somebody(), said = (what: string) => made.flatMap(({ said }) => said).filter((one) => one.what === what).length
  await ana.ready
  steps(all, 1)
  // who feels nothing has asked for nothing
  expect([said('muscles'), said('mouth')]).toEqual([0, 0])
  expect(() => ana.feel('happy' as never)).toThrow(/laugh/)
  expect(() => ana.feel('laugh', 3)).toThrow(TypeError)

  ana.feel('laugh')
  const brows = points(ana, 'hair-brows')
  await until(() => { all.step(1 / 60); return said('mouth') === 1 })
  await new Promise((next) => setTimeout(next, 20))
  // a few pictures until all that grows on the face hangs on it
  steps(all, 0.12)
  const shut = points(ana, 'lower')
  // the jaw needs a moment, and no picture on the way jumps
  let was = shut, most = 0
  steps(all, 2, () => { const now = points(ana, 'lower'); most = Math.max(most, went(was, now)); was = now })
  expect(went(shut, was)).toBeGreaterThan(0.006)
  expect(most).toBeLessThan(CALM)
  expect(went(brows, points(ana, 'hair-brows'))).toBeGreaterThan(0.0005)

  // another body of the same person goes on laughing
  const open = went(shut, was)
  const change = all.change(ana, { weight: 80 }), turns = jaw(ana), goes = () => { all.step(1 / 60); turns.look() }
  let over = false
  void change.then(() => (over = true))
  await until(() => { goes(); return over })
  await until(() => { goes(); return said('mouth') === 2 })
  await new Promise((next) => setTimeout(next, 20))
  steps(all, 0.5, turns.look)
  expect(turns.most, 'while the body changes').toBeLessThan(CALM)
  const laughs = points(ana, 'lower')
  // small in the picture they let go of it: nothing jumps in the picture in which the lighter version comes, and the teeth are drawn until the lips have met
  const { level } = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[7]
  level.fixed = 1
  most = 0
  was = laughs
  const drawn: number[] = []
  steps(all, 2, () => { const now = points(ana, 'lower'); most = Math.max(most, went(was, now)); if (part(ana, 'lower').visible) drawn.push(went(now, laughs)); was = now })
  expect(level.now).toBe(1)
  expect(most).toBeLessThan(CALM)
  expect(went(laughs, was)).toBeGreaterThan(0.6 * open)
  expect(Math.max(...drawn)).toBeGreaterThan(0.9 * went(laughs, was))
  expect(part(ana, 'lower').visible).toBe(false)
  // and near again they laugh as before
  level.fixed = 0
  const back = jaw(ana)
  steps(all, 2, back.look)
  expect(back.most, 'on the way back').toBeLessThan(CALM)
  expect(went(laughs, points(ana, 'lower'))).toBeLessThan(0.003)

  ana.feel(null)
  const ends = jaw(ana)
  steps(all, 3, ends.look)
  expect(ends.most, 'on the way to rest').toBeLessThan(CALM)
  const rests = points(ana, 'lower')
  expect(went(rests, laughs)).toBeGreaterThan(0.6 * open)
  // and the jaw stands still then
  steps(all, 0.5)
  expect(went(rests, points(ana, 'lower'))).toBe(0)

  // a face at rest needs no other mouth for another body, until it is asked to show something again
  await all.change(ana, { weight: 70 })
  steps(all, 0.5)
  await new Promise((next) => setTimeout(next, 800))
  expect(said('mouth')).toBe(2)
  ana.feel('smile')
  await until(() => { all.step(1 / 60); return said('mouth') === 3 })
  all.dispose()
})

test('somebody who laughs goes on laughing in the body that was prepared for them', { timeout: 240_000 }, async () => {
  const { all, ana, made } = await somebody(), said = (what: string) => made.flatMap(({ said }) => said).filter((one) => one.what === what).length
  ana.feel('laugh')
  await until(() => { all.step(1 / 60); return said('mouth') === 1 })
  await new Promise((next) => setTimeout(next, 20))
  const shut = gap(ana)
  steps(all, 2)
  const open = gap(ana) - shut
  expect(open).toBeGreaterThan(0.004)
  await all.prepare([changePerson(ana.person, { weight: 80 })])
  const turns = jaw(ana), before = ana.object.children[0]
  let over = false
  void all.change(ana, { weight: 80 }).then(() => (over = true))
  await until(() => { all.step(1 / 60); turns.look(); return over && said('mouth') === 2 })
  await new Promise((next) => setTimeout(next, 20))
  steps(all, 0.5, turns.look)
  expect(ana.object.children[0]).not.toBe(before)
  expect(turns.most).toBeLessThan(CALM)
  expect(gap(ana) - shut).toBeGreaterThan(0.8 * open)
  all.dispose()
})

test('no mouth is fitted for somebody who is far away or out of the picture, until they are near and seen', { timeout: 240_000 }, async () => {
  const { all, ana, made } = await somebody()
  // what is asked counts, for the answer may come long after
  let asked = 0
  for (const { worker } of made) {
    const send = worker.postMessage.bind(worker) as (message: object, transfer?: Transferable[]) => void
    worker.postMessage = ((message: object, transfer?: Transferable[]) => { asked += Number('feels' in message); send(message, transfer) }) as Worker['postMessage']
  }
  const scene = new THREE.Scene().add(all.object), renderer = { getDrawingBufferSize: (to: THREE.Vector2) => to.set(1200, 900), getRenderTarget: () => null }, camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.1, 100)
  /** what three.js asks of them in a picture */
  const picture = (away: number, aside = 0) => {
    all.step(1 / 60)
    const [x, , z] = ana.at
    camera.position.set(x, 1, z + away)
    camera.lookAt(x + aside, 1, z)
    camera.updateMatrixWorld()
    scene.updateMatrixWorld(true)
    ana.object.traverse((o) => { if (o instanceof THREE.LOD) o.update(camera) })
    if (!aside) ana.object.traverse((o) => { if (o instanceof THREE.Mesh) o.onBeforeRender(renderer as never, scene, camera, o.geometry, o.material as THREE.Material, null as never) })
  }
  const pictures = (away: number, aside?: number) => { for (let i = 0; i < 12; i++) picture(away, aside) }
  // asked before the first picture was taken
  ana.feel('laugh')
  pictures(3, 40)
  expect(asked, 'out of the picture').toBe(0)
  // their clothes learn to move meanwhile, which works them out once more and is nobody's look
  await ana.ready
  pictures(3, 40)
  expect(asked, 'out of the picture, with clothes that have learnt').toBe(0)
  await all.change(ana, { weight: 80 })
  await ana.ready
  pictures(3, 40)
  expect(asked, 'out of the picture, in another body').toBe(0)
  pictures(14)
  expect(asked, 'small in it').toBe(0)
  pictures(3)
  expect(asked, 'near and seen').toBe(1)
  all.dispose()
})
