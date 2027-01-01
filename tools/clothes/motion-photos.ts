/** node tools/clothes/motion-photos.ts <live|old|prior|now> [scenes...].
 * Use cadence:seed:look:scene:tick:yaw for a three-rate comparison.
 * Build the selected library in out/c/packages/<name>. */
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { serve } from '../../site/serve.ts'
import { box, models } from './steps.ts'
import { createCharacter } from '../../src/character/character.ts'
import { LONG, SHORT } from '../../src/character/lists.ts'
import type { OnStage } from '../../src/viewer/person/figure.ts'

const looks = [false, true].flatMap(long => [false, true].map(short => createCharacter({ person: {}, clothes: {
  top: { ...(long && { piece: LONG }), color: long ? '#277b80' : '#b85841' },
  bottom: { ...(short && { piece: SHORT }), color: '#384f73' },
} }).clothes))

const [name, ...selected] = process.argv.slice(2)
const root = resolve('out/c/packages'), output = resolve('out/c', name)
mkdirSync(output, { recursive: true })
if (!existsSync(resolve(root, 'three'))) symlinkSync(resolve('node_modules/three'), resolve(root, 'three'))
const imports = { three: '/three/build/three.module.js', 'three/webgpu': '/three/build/three.webgpu.js', 'three/tsl': '/three/build/three.tsl.js', 'three/addons/': '/three/examples/jsm/', 'humanbuilder3d/three': '/' + name + '/dist/three.js' }
writeFileSync(resolve(root, name + '.html'), '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="importmap">' + JSON.stringify({ imports }) + '</script><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>')
const server = await serve(root), browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 440, height: 456 } }), errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(server.base + '/' + name + '.html')
  await page.exposeFunction('save', (key: string, data: string) => writeFileSync(resolve(output, key + '.png'), Buffer.from(data.split(',')[1], 'base64')))
  await page.evaluate(async ({ box, selected, name, entry, models, looks }) => {
    const { People, createStudio } = await import(entry) as typeof import('../../src/three/index.ts')
    const THREE = await import('three/webgpu')
    const canvas = document.querySelector('canvas')!, studio = await createStudio(canvas)
    const { renderer, scene, camera, controls } = studio
    await renderer.setAnimationLoop(null)
    scene.environmentIntensity *= 1.6
    const people = await People.create({ renderer })
    scene.add(people.object)
    await people.bring('crouch')
    await people.bring('stairs')
    const save = (window as unknown as { save(key: string, data: string): Promise<void> }).save
    const stage = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE
    const crate = new THREE.Mesh(new THREE.BoxGeometry(...box.size), new THREE.MeshStandardNodeMaterial({ color: 0xc69965 }))
    crate.castShadow = crate.receiveShadow = true
    const screens = ['up', 'down', 'stop', 'collar', 'walk', 'run', 'stairs', 'box', 'crouch']
    for (const request of selected.length ? selected : screens) {
      const [prefix, id, outfit, sceneName, tick, angle] = request.split(':')
      const compare = prefix === 'cadence', shot = compare ? sceneName : request
      if (name === 'live' && !['up', 'down', 'stop', 'crouch'].includes(shot)) continue
      const shorts = ['walk', 'run', 'stairs'].includes(shot)
      const seed = compare ? Number(id) : shorts || shot === 'stop' || shot === 'box' ? 76 : 7
      const outfits = compare ? [Number(outfit)] : shot === 'box' ? [0, 1, 2, 3] : [shorts ? 1 : shot === 'collar' ? 2 : 0]
      for (const look of outfits) for (const step of compare ? [1, 2, 3] : [1]) {
        const human = await people.add(models.find(p => p.seed === seed)!, { clothes: look ? { pieces: looks[look] } : { shirt: '#b85841', trousers: '#384f73' } })
        await human.ready
        const { level, body } = stage[seed]
        level.fixed = shot === 'collar' ? 2 : 0
        people.step(0)
        const bones = body.mesh.skeleton.bones
        function photo(key: string, scale: number, aim: 'hip' | 'neck', y: number, angle: number) {
          human.object.updateMatrixWorld(true)
          const target = new THREE.Vector3().setFromMatrixPosition(bones.find(b => b.name === (aim === 'hip' ? 'pelvis' : 'neck_01'))!.matrixWorld)
          target.y += y
          studio.look([target.x, target.y, target.z], scale, angle)
          const pitch = 8 * Math.PI / 180, yaw = angle * Math.PI / 180, distance = shot === 'collar' ? 10 : 4
          camera.fov = Math.atan(scale / (2 * distance)) * 360 / Math.PI
          camera.updateProjectionMatrix()
          camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(controls.target)
          camera.lookAt(controls.target)
          renderer.updateFrame()
          renderer.render(scene, camera)
          return save(key, canvas.toDataURL())
        }
        const frames = compare ? [Number(tick)] : shot === 'up' ? [198, 199, 200] : shot === 'down' ? [232, 233, 234] : shot === 'stop' ? [245, 246, 247] :
          shot === 'box' ? [116, 224] : shot === 'crouch' ? [44, 46, 48, 90] : shot === 'collar' ? [1] : [shot === 'stairs' ? 178 : 148]
        if (shot === 'up' || shot === 'stairs' || shot === 'down') human.do('stairs', { count: 4, direction: shot === 'down' ? 'down' : 'up' })
        if (shot === 'stop' || shot === 'run') human.do('run')
        if (shot === 'walk') human.do('walk')
        if (shot === 'crouch') human.do('crouch', { depth: 1 })
        if (shot === 'box') {
          crate.visible = !compare
          scene.add(crate)
          human.do('take', { thing: box })
        }
        for (let i = step; i <= frames.at(-1)!; i += step) {
          if (compare && i - step === 150 && (shot === 'crouch' || shot === 'run')) human.stop()
          if (compare && i - step === 312 && shot === 'box') human.do('put')
          if (shot === 'stop' && i === 241) human.stop()
          people.step(step / 60)
          if (human.has) {
            crate.visible = true
            crate.position.set(...human.has.at)
            crate.quaternion.set(...human.has.turn)
          }
          if (!frames.includes(i)) continue
          if (compare) {
            await photo(request.replaceAll(':', '-') + '-' + 60 / step, 0.83, 'hip', 0.08, Number(angle))
            continue
          }
          const key = shot + '-' + look + '-' + i
          if (shot === 'collar') {
            await photo(key, 0.27, 'neck', 0.015, 0)
            await photo(key + '-far', 2.02, 'hip', -0.08, 0)
          } else if (shorts) await photo(key, 0.87, 'hip', -0.16, 136)
          else if (shot === 'box') await photo(key, 1.17, 'hip', 0.14, 24)
          else await photo(key, 0.94, 'hip', 0.12, shot === 'stop' ? -46 : 32)
        }
        scene.remove(crate)
        people.remove(human)
      }
    }
    people.dispose()
    studio.dispose()
  }, { box, selected, name, entry: 'humanbuilder3d/three', models, looks })
  if (errors.length) throw new Error(errors.join('\n'))
} finally {
  await browser.close()
  server.close()
}
