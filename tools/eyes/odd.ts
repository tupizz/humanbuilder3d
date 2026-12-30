/**
 * What pages do around the eyes of people in the studio: `node tools/eyes/odd.ts <folder> [how many people]`. `GL=1` takes WebGL 2.
 * The page draws before the studio has drawn, turns and moves its scene, hides a skinned mesh without a skeleton in it, turns lamps off and on, and gives somebody among many another body and other clothes.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { View } from './stage/studio.ts'

const [out, count = '12'] = process.argv.slice(2), GL = process.env.GL === '1', problems = new Set<string>()
mkdirSync(out, { recursive: true })
const server = await createServer({ optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl', 'three/addons/controls/OrbitControls.js'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
let wrong = 0
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 400 } }), begun = performance.now()
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !/404|ReadPixels/.test(m.text()) && problems.add(m.text().slice(0, 400)))
  page.on('pageerror', (e) => problems.add(String(e)))
  await page.goto(`${server.resolvedUrls!.local[0]}tools/eyes/stage/studio.html?count=${count}${GL ? '&gl' : ''}`)
  await page.waitForFunction('window.studio?.ready', undefined, { timeout: 280_000 }).catch((e) => { throw new Error([...problems].join('\n') || e.message) })
  console.log(`${count} people ready after ${((performance.now() - begun) / 1000).toFixed(1)} s`)
  const view: View = { tall: 0.12, azimuth: 0, light: 0, who: 0 }, first = await page.evaluate((v) => window.studio.look(v), view)
  /** whether the windows lie where they did, as a share of the iris */
  const says = (name: string, now: typeof first, there = true) => {
    writeFileSync(join(out, `${name}.png`), Buffer.from(now.data.split(',')[1], 'base64'))
    const good = now.window.every((x, i) => (there ? x !== undefined && Math.abs(x - first.window[i]!) < 0.12 : x === undefined))
    if (!good) wrong++
    console.log(`${good ? 'ok   ' : 'WRONG'} ${name}: ${now.window.map((x) => x?.toFixed(2) ?? 'none').join(', ')}; ${now.programs} programs`)
  }
  says('as it stands', first)
  says('scene turned by 130 degrees and moved', await page.evaluate((v) => window.studio.look(v, 130, [1.5, 0.2, -2]), view))
  says('and back', await page.evaluate((v) => window.studio.look(v), view))
  says('a hidden skinned mesh without a skeleton', await page.evaluate((v) => {
    const { THREE, studio } = window.studio, mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardNodeMaterial())
    mesh.visible = false
    studio.scene.add(mesh)
    return window.studio.look(v)
  }, view))
  says('the key turned off', await page.evaluate((v) => { window.studio.key().visible = false; return window.studio.look(v) }, view), false)
  says('and on again', await page.evaluate((v) => { window.studio.key().visible = true; return window.studio.look(v) }, view))
  says('the key without a shadow', await page.evaluate((v) => { window.studio.key().castShadow = false; return window.studio.look(v) }, view))
  says('and with one again', await page.evaluate((v) => { window.studio.key().castShadow = true; return window.studio.look(v) }, view))
  const swap = await page.evaluate(async (v) => {
    const { people, humans, still } = window.studio, made = people.change(humans[0], { weight: 52, age: 31 }, { shirt: '#7a2e2e' })
    await made
    await humans[0].ready
    still()
    return window.studio.look(v)
  }, view)
  says('another body and another shirt among them', swap)
  const other = await page.evaluate(async (v) => {
    const { people, humans, still } = window.studio, at = humans[0].at
    people.remove(humans[0])
    humans[0] = await people.add({ seed: 217, sex: 'female', height: 1.5, skin: { melanin: 0.92 }, hair: { style: 'crop' } }, { at })
    await humans[0].ready
    still()
    return window.studio.look(v)
  }, view)
  says('somebody else in their place', other)
} finally {
  console.log(`${wrong} wrong, ${(performance.now() / 1000).toFixed(1)} s`)
  if (problems.size) console.log([...problems].slice(0, 12).join('\n---\n'))
  process.exitCode = wrong || problems.size ? 1 : 0
  await browser.close()
  await server.close()
}
