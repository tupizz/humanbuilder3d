/**
 * What eyes mirror under the lights of a page of its own:
 *   node tools/eyes/look.ts sides <folder> [root]    the same person with the sun on each side
 * `root` is the folder of another version of the project, which gets this stage.
 */
import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { Scene } from './stage/stage.ts'

const [kind, out, root = '.'] = process.argv.slice(2), GL = process.env.GL === '1'
if (resolve(root) !== resolve('.')) cpSync('tools/eyes/stage', join(root, 'tools/eyes/stage'), { recursive: true })
mkdirSync(out, { recursive: true })
const server = await createServer({ root, optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { fs: { strict: false }, port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems = new Set<string>()
const open = async (who: number[], more = '', size = { width: 900, height: 480 }) => {
  const page = await browser.newPage({ viewport: size })
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.add(m.text().slice(0, 500)))
  page.on('pageerror', (e) => problems.add(String(e)))
  await page.goto(`${server.resolvedUrls!.local[0]}tools/eyes/stage/index.html?who=${who}&width=${size.width}&height=${size.height}${GL ? '&gl' : ''}${more}`)
  await page.waitForFunction('window.eyes?.ready', undefined, { timeout: 500_000 }).catch((e) => { throw new Error([...problems].join('\n') || e.message) })
  return page
}
type Page = Awaited<ReturnType<typeof open>>
const shot = async (page: Page, name: string, scene: Scene) => {
  const data = await page.evaluate((s) => window.eyes.shot(s), scene)
  writeFileSync(join(out, `${name}.png`), Buffer.from(data.split(',')[1], 'base64'))
}
try {
  if (kind === 'sides') {
    const page = await open([0])
    console.log(await page.evaluate(() => window.eyes.backend()))
    for (const turn of [-60, 60]) await shot(page, `sun-${turn < 0 ? 'right' : 'left'}`, { who: 0, light: 'day', turn })
    await shot(page, 'cloudy', { who: 0, light: 'cloudy', turn: 0 })
    await shot(page, 'night', { who: 0, light: 'night', turn: 60 })
    await shot(page, 'behind', { who: 0, light: 'day', turn: 180, up: 25 })
    await shot(page, 'face', { who: 0, light: 'day', turn: 60, tall: 0.3, away: 1.5 })
  }
} finally {
  if (problems.size) console.log([...problems].slice(0, 12).join('\n---\n'))
  await browser.close()
  await server.close()
}
