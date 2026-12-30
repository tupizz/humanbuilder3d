/** What `people.step()` costs the processor for each person, in Node: `node tools/eyes/step.ts [root of the version] [people]`. The middle of 1500 steps of a sixtieth of a second, everybody near the camera and nobody drawn. */
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as THREE from 'three/webgpu'

const [root = '.', many = '8'] = process.argv.slice(2), COUNT = +many
const { unseen } = (await import(pathToFileURL(join(resolve(root), 'src/three/testing.ts')).href)) as typeof import('../../src/three/testing.ts')
const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 100), scene = new THREE.Scene()
camera.position.set(0, 1.6, 4)
scene.add(camera)
const people = await unseen({ camera })
scene.add(people.object)
await Promise.all((await Promise.all(Array.from({ length: COUNT }, (_, i) => people.add({ seed: i + 1 })))).map((human) => human.ready))
const times: number[] = []
for (let i = 0; i < 1800; i++) {
  const begun = performance.now()
  people.step(1 / 60)
  if (i >= 300) times.push(performance.now() - begun)
}
times.sort((a, b) => a - b)
console.log(`${root}: ${((times[times.length >> 1] / COUNT) * 1000).toFixed(1)} us a person in step(), ${((times[Math.floor(times.length * 0.1)] / COUNT) * 1000).toFixed(1)} us in the quickest tenth`)
process.exit(0)
