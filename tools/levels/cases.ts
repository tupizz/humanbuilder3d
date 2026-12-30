/**
 * What pages do around people whom no camera sees, picture by picture: tools/levels/stage/cases.ts says what.
 *   node tools/levels/cases.ts <folder> [gl]                 `gl` draws with WebGL 2
 *   node tools/levels/around.ts same <folder> <folder>       how far the pictures of two versions of this repository are apart
 * It fails when the page says anything is wrong.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [out, gl] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const server = await createServer({ optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--disable-frame-rate-limit'] })
const problems: string[] = []
try {
  const page = await browser.newPage({ viewport: { width: 540, height: 360 } }), begun = performance.now(), after = () => `${((performance.now() - begun) / 1000).toFixed(0)} s`
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  await page.goto(`${server.resolvedUrls!.local[0]}tools/levels/stage/cases.html${gl ? '?gl' : ''}`)
  await page.waitForFunction('window.cases?.ready', undefined, { timeout: 300_000 }).catch((e) => { throw new Error(problems.join('\n') || e.message) })
  for (const name of await page.evaluate(() => window.cases.names)) {
    for (const [picture, png] of Object.entries(await page.evaluate((what) => window.cases.show(what), name))) writeFileSync(`${out}/${picture}.png`, Buffer.from(png.split(',')[1], 'base64'))
    console.log(name, 'after', after())
  }
  const said = await page.evaluate(() => window.cases.said)
  writeFileSync(`${out}/said.json`, JSON.stringify(said, undefined, 1))
  for (const [name, what] of Object.entries(said)) console.log(`${name}: ${Array.isArray(what) ? what.join(' ') : what}`)
} finally {
  await browser.close()
  await server.close()
}
// the page has no icon, and Chrome says that reading a picture back is slow
const wrong = [...new Set(problems)].filter((text) => !/404|GL Driver Message/.test(text))
if (wrong.length) { console.log(wrong.slice(0, 8).join('\n')); process.exitCode = 1 }
