/**
 * Whether the studio gives the same picture as another version of the project, point by point: `node tools/eyes/same.ts <root of the other> [person|two|face] [folder for what differs]`. `GL=1` takes WebGL 2.
 * `person` is one head from all sides, with the light turned further round as well; `two` are two people of whom one stands in the light of the other; `face` is the tab with a face, on the page itself.
 */
import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [other, kind = 'person', out] = process.argv.slice(2), GL = process.env.GL === '1'
if (resolve(other) !== resolve('.')) cpSync('tools/eyes/stage', join(other, 'tools/eyes/stage'), { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems = new Set<string>()
/** a view of the head: how many meters of the world, from which side, and how far the light is turned on from there */
type View = { tall: number; azimuth: number; light: number; who?: number }
const open = async (root: string) => {
  const server = await createServer({ root, optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl', 'three/addons/controls/OrbitControls.js'], noDiscovery: true }, server: { fs: { strict: false }, port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
  await server.listen()
  const page = await browser.newPage({ viewport: { width: 480, height: 400 } }), at = server.resolvedUrls!.local[0]
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && problems.add(`${root}: ${m.text().slice(0, 400)}`))
  page.on('pageerror', (e) => problems.add(`${root}: ${e}`))
  if (kind === 'two') {
    await page.goto(`${at}tools/eyes/stage/studio.html?${GL ? 'gl' : ''}`)
    await page.waitForFunction('window.studio?.ready', undefined, { timeout: 200_000 })
  } else {
    await page.goto(`${at}demo?view=${kind}&s=${process.env.SEED ?? 3}&t=0.4&ui=0${GL ? '&gl=1' : ''}`)
    await page.waitForFunction('window.PERSON && window.READY', undefined, { timeout: 200_000 })
    // from here on only what is asked for is drawn
    await page.evaluate('(window.PERSONVIEW ?? window.FACE).stage.renderer.setAnimationLoop(null)')
  }
  return { page, server }
}
const views: View[] = kind === 'two' ? [0, 30, -30].flatMap((azimuth) => [0, 1].map((who) => ({ tall: 0.3, azimuth, light: 0, who })))
  : [-90, -60, -30, 0, 20, 45, 70, 90, 135].map((azimuth) => ({ tall: 0.24, azimuth, light: 0 })).concat([[0, 30], [0, -30], [35, 30], [35, -30], [0, 180], [-85, 0]].map(([azimuth, light]) => ({ tall: 0.24, azimuth, light })))
try {
  const [now, then] = await Promise.all([open('.'), open(other)])
  let most = 0, points = 0
  for (const [i, view] of views.entries()) {
    const [a, b] = await Promise.all([now, then].map(({ page }) => page.evaluate((v) => {
      type Stage = import('../../src/render/stage.ts').Stage
      const w = window as unknown as { studio?: { show(v: View): string }; PERSONVIEW?: { stage: Stage; figure: { skull: import('three').Object3D } } ; FACE?: { stage: Stage } }
      if (w.studio) return w.studio.show(v)
      const { stage } = (w.PERSONVIEW ?? w.FACE)!, eye = stage.scene.getObjectByName('eye0')!, [x, y, z] = [12, 13, 14].map((k) => eye.matrixWorld.elements[k])
      stage.reframe()
      stage.look([x * 0, y, z], v.tall, v.azimuth)
      stage.rig.face(v.light)
      stage.controls.update()
      stage.renderer.render(stage.scene, stage.camera)
      return stage.renderer.domElement.toDataURL()
    }, view)))
    const found = await now.page.evaluate(async ([a, b]) => {
      const read = async (data: string) => { const picture = new Image(); picture.src = data; await picture.decode(); const c = new OffscreenCanvas(picture.width, picture.height), to = c.getContext('2d')!; to.drawImage(picture, 0, 0); return to.getImageData(0, 0, c.width, c.height).data }
      const [one, two] = await Promise.all([a, b].map(read)), wide = 480
      let most = one.length === two.length ? 0 : 255, points = 0, bright = 0, first = ''
      for (let p = 0; p < one.length; p += 4) { const by = Math.max(...[0, 1, 2].map((k) => Math.abs(one[p + k] - two[p + k]))); if (by && !points++) first = `, the first at ${(p / 4) % wide}, ${Math.floor(p / 4 / wide)}`; if (by > most) most = by; if (Math.min(one[p], one[p + 1], one[p + 2]) > 215) bright++ }
      return { most, points, bright, first, all: one.length / 4 }
    }, [a, b])
    most = Math.max(most, found.most)
    points += found.points
    console.log(`${found.points ? 'DIFFERS' : 'same   '} ${JSON.stringify(view)} ${found.points} of ${found.all} points, by ${found.most} at most${found.first}; ${found.bright} bright ones`)
    if (out) { mkdirSync(out, { recursive: true }); for (const [name, data] of [['now', a], ['then', b]]) if (found.points || i < 3) writeFileSync(join(out, `${kind}-${i}-${name}.png`), Buffer.from(data.split(',')[1], 'base64')) }
  }
  console.log(`${kind}${GL ? ', WebGL 2' : ', WebGPU'}: ${views.length} pictures, ${points} points differ, by ${most} at most`)
  process.exitCode = points ? 1 : 0
  await Promise.all([now, then].map(({ server }) => server.close()))
} finally {
  if (problems.size) console.log([...problems].slice(0, 12).join('\n---\n'))
  await browser.close()
}
