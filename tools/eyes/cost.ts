/**
 * What the eyes cost the processor, in Node and without a graphics card: `node tools/eyes/cost.ts [root of the version] [people]`.
 * Real three.js draws two eyes of each person with one, two and four lamps in the scene; the time is that of `render` alone, the middle of many.
 */
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { canvas } from '../../src/render/testing.ts'

const [root = '.', many = '50'] = process.argv.slice(2), COUNT = +many
const THREE = await import('three/webgpu'), { eyeMaterials } = (await import(pathToFileURL(join(resolve(root), 'src/render/eye.ts')).href)) as typeof import('../../src/render/eye.ts')
const renderer = new THREE.WebGPURenderer({ canvas: canvas() })
await renderer.init()
const ball = new THREE.SphereGeometry(0.012, 8, 6), camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.1, 100)
camera.position.set(0, 1.6, 8)
for (const lamps of [1, 2, 4]) {
  const scene = new THREE.Scene()
  for (let i = 0; i < lamps; i++) {
    const light = i % 2 ? new THREE.SpotLight('#ffd9a0', 40) : new THREE.DirectionalLight('#fff4e2', 3 - i / 4)
    light.position.set(3 - i, 4, 3)
    scene.add(light, light.target)
  }
  for (let i = 0; i < COUNT; i++) {
    const head = new THREE.Group(), { cornea } = eyeMaterials()
    head.position.set((i % 10) * 0.3 - 1.5, 1.2 + Math.floor(i / 10) * 0.1, 0)
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(ball, cornea)
      eye.position.x = side * 0.032
      eye.frustumCulled = false
      head.add(eye)
    }
    scene.add(head)
  }
  const times: number[] = []
  for (let i = 0; i < 420; i++) {
    const begun = performance.now()
    renderer.render(scene, camera)
    if (i >= 120) times.push(performance.now() - begun)
  }
  times.sort((a, b) => a - b)
  console.log(`${lamps} lamps: ${((times[times.length >> 1] / COUNT) * 1000).toFixed(1)} us a person, ${((times[Math.floor(times.length * 0.1)] / COUNT) * 1000).toFixed(1)} us in the quickest tenth; ${renderer.info.render.drawCalls} draws`)
}
process.exit(0)
