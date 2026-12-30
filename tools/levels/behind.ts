/**
 * What people cost whom no camera sees, without a browser: ten people, all of them in the picture, five of them behind the camera, and the five in front alone.
 *   node tools/levels/behind.ts [out.json] [frames]
 * It takes about a minute. Milliseconds a frame, the middle one of all: `step` is `people.step`, and `look` is what is worked out when the camera looks through the scene, as three.js does it.
 * `near` says how many of the five in front are drawn in the nearest version, where skin and clothes are worked out in every frame. It has to be five.
 * `cpu` is what both took of the processor on average, which other work on the machine disturbs least.
 */
import { writeFileSync } from 'node:fs'
import * as THREE from 'three/webgpu'
// what every picture of three.js begins with, taken from three.js itself
import StandardDrawingPipeline from 'three/src/renderers/common/StandardDrawingPipeline.js'
import type { Human } from '../../src/three/people.ts'
import type { OnStage } from '../../src/viewer/person/figure.ts'
import { unseen } from '../../src/three/testing.ts'
import { CAST } from './stage/cast.ts'

const [out, frames = '100'] = process.argv.slice(2), TALL = 2532, HALF = 5
const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 100), scene = new THREE.Scene(), people = await unseen({ camera }), humans: Human[] = []
camera.position.set(0, 1.6, 0)
scene.add(camera, people.object)
for (const one of CAST.slice(0, 2 * HALF)) humans.push(await people.add(one))
await Promise.all(humans.map((h) => h.ready))

const renderer = { sortObjects: false, getDrawingBufferSize: (to: THREE.Vector2) => to.set(TALL * camera.aspect, TALL), getRenderTarget: () => null }
const pipeline = new StandardDrawingPipeline() as unknown as { renderer: unknown; project(...all: unknown[]): void }
pipeline.renderer = renderer
/** The camera looks through the scene, and every mesh is told that it is drawn. */
function look() {
  const list: { object: THREE.Mesh; material: THREE.Material; group: unknown }[] = []
  scene.updateMatrixWorld()
  pipeline.project(scene, camera, 0, { push: (object: THREE.Mesh, _g: unknown, material: THREE.Material, _o: unknown, _z: unknown, group: unknown) => list.push({ object, material, group }), pushLight() {} }, { shadowPass: false })
  for (const { object, material, group } of list) object.onBeforeRender(renderer as never, scene, camera, object.geometry, material, group as never)
}
/** The first five stand in front of the camera, and the others beside them or behind it. */
function stand(behind: boolean) {
  for (const [i, human] of humans.entries()) {
    if (!people.humans.has(human.id)) continue
    const row = i % HALF, second = i >= HALF
    human.place({ at: [(row - 2) * 0.8, 0, (second && behind ? 1 : -1) * (second ? 4.2 : 3)], facing: 0 })
  }
}
const middle = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1], round = (ms: number) => +ms.toFixed(2)
async function run(walking: boolean) {
  const step: number[] = [], seen: number[] = []
  let cpu = 0
  // whoever was just put somewhere stands stock-still for the first seconds
  for (let i = 0; i < 75; i++) people.step(1 / 15), i % 25 || look()
  for (let i = -40; i < +frames; i++) {
    // to and fro across the picture
    if (walking && (i + 40) % 90 === 0) humans.forEach((h) => people.humans.has(h.id) && h.do('walk', { heading: ((i + 40) / 90) % 2 ? Math.PI / 2 : -Math.PI / 2, speed: 1.2 }))
    if (i === 0) cpu = process.threadCpuUsage().user
    const begun = performance.now()
    people.step(1 / 60)
    const moved = performance.now()
    look()
    if (i < 0) continue
    step.push(moved - begun)
    seen.push(performance.now() - moved)
  }
  return { step: round(middle(step)), look: round(middle(seen)), both: round(middle(step.map((s, i) => s + seen[i]))), cpu: round((process.threadCpuUsage().user - cpu) / 1000 / +frames) }
}

const levels = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE
const all: Record<string, unknown>[] = [], measure = async (who: string) => {
  for (const how of ['standing', 'walking']) {
    all.push({ who, how, ...(await run(how === 'walking')), near: humans.slice(0, HALF).filter((h) => levels[h.person.seed].level.now === 0).length })
    console.log(JSON.stringify(all.at(-1)))
  }
}
stand(false)
// everything compiled, and the clothes gone over to how they learnt to move
await run(true)
stand(false)
await measure('ten in the picture')
stand(true)
await measure('five in the picture, five behind the camera')
for (const human of humans.slice(HALF)) people.remove(human)
stand(true)
await measure('five in the picture, nobody else')
if (out) writeFileSync(out, JSON.stringify({ node: process.version, frames: +frames, all }, null, 1))
people.dispose()
process.exit(0)
