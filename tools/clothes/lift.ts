/** node tools/clothes/lift.ts before|after [first] [last]
 * Build the selected revision of the library in out/fix/packages/<name> first.
 * One simulation, two cameras at eight degrees above the horizon. */
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { serve } from '../../site/serve.ts'
import { box } from './waist.ts'

const [name, from = '1', to = '300'] = process.argv.slice(2)
const root = resolve('out/fix/packages'), output = resolve('out/fix', name)
mkdirSync(output, { recursive: true })
if (!existsSync(resolve(root, 'three'))) symlinkSync(resolve('node_modules/three'), resolve(root, 'three'))
const imports = { three: '/three/build/three.module.js', 'three/webgpu': '/three/build/three.webgpu.js', 'three/tsl': '/three/build/three.tsl.js', 'three/addons/': '/three/examples/jsm/', 'humanbuilder3d/three': '/' + name + '/dist/three.js' }
writeFileSync(resolve(root, name + '.html'), '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="importmap">' + JSON.stringify({ imports }) + '</script><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>')
const server = await serve(root), browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 560 } }), errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(server.base + '/' + name + '.html')
  await page.exposeFunction('save', (key: string, data: string) => writeFileSync(resolve(output, key + '.png'), Buffer.from(data.split(',')[1], 'base64')))
  const count = await page.evaluate(async ({ box, from, to, entry }) => {
    const { People, createStudio } = await import(entry) as typeof import('../../src/three/index.ts')
    const THREE = await import('three/webgpu')
    const canvas = document.querySelector('canvas')!, studio = await createStudio(canvas)
    const { renderer, scene, camera, controls } = studio
    await renderer.setAnimationLoop(null)
    scene.environmentIntensity *= 1.6
    const people = await People.create({ renderer })
    scene.add(people.object)
    await people.bring('crouch')
    const human = await people.add({ seed: 7 }, { clothes: { shirt: '#cc7157', trousers: '#324862' } })
    await human.ready
    const crate = new THREE.Mesh(new THREE.BoxGeometry(...box.size), new THREE.MeshStandardNodeMaterial({ color: 0xc69965 }))
    crate.receiveShadow = crate.castShadow = true
    // Seed 7 first reports the box at rest after 17 steps. Show it on
    // the same spot on the floor while the hands approach.
    crate.position.set(0, box.size[1] / 2, 0.507932)
    scene.add(crate)
    const job = human.do('take', { thing: box })
    const save = (window as unknown as { save(key: string, data: string): Promise<void> }).save
    async function shoot(key: string, side: boolean, close = false) {
      studio.look(close ? [0, 0.62, 0.14] : [0, 0.91, 0.14], close ? 0.77 : 2.14, side ? 90 : 0)
      const angle = 8 * Math.PI / 180, distance = close ? 4 : 8
      camera.fov = Math.atan((close ? 0.77 : 2.14) / (2 * distance)) * 360 / Math.PI
      camera.updateProjectionMatrix()
      camera.position.set(side ? Math.cos(angle) : 0, Math.sin(angle), side ? 0 : Math.cos(angle)).multiplyScalar(distance).add(controls.target)
      camera.lookAt(controls.target)
      renderer.updateFrame()
      renderer.render(scene, camera)
      await save(key, canvas.toDataURL())
    }
    let i = 0
    while (job.status === 'running' && i < to) {
      people.step(1 / 60)
      i++
      const held = human.has
      if (held) {
        crate.position.set(...held.at)
        crate.quaternion.set(...held.turn)
      }
      if (i < from) continue
      for (const side of [false, true]) {
        const angle = side ? 'side' : 'front'
        await shoot(angle + '-' + String(i).padStart(3, '0'), side)
        if (i === 101) await shoot('waist-' + angle, side, true)
      }
    }
    if (job.status !== 'done' && i < to) throw new Error(String(job.error))
    people.dispose()
    studio.dispose()
    return i
  }, { box, from: Number(from), to: Number(to), entry: 'humanbuilder3d/three' })
  if (errors.length) throw new Error(errors.join('\n'))
  console.log(name, from, count)
} finally {
  await browser.close()
  server.close()
}
