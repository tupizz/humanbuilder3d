/**
 * npm run shots -- [--query "view=body&s=3&t=0"] [--name x] [--size 390x844]
 * Screenshots of the real page, served by Vite, in headless Chrome, as installed, with the Mac's GPU. --query may repeat.
 */
import { mkdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const { values } = parseArgs({
  options: {
    query: { type: 'string', multiple: true, default: ['t=0'] },
    name: { type: 'string', default: 'page' },
    size: { type: 'string', default: '390x844' },
  },
})
const [width, height] = values.size.split('x').map(Number)
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const base = server.resolvedUrls!.local[0]
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
mkdirSync('out', { recursive: true })
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const problems: string[] = []
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(String(e)))
  for (const [i, query] of values.query.entries()) {
    await page.goto(`${base}?${query}`)
    await page.waitForFunction("window.READY === true && window.PERSON === true", undefined, { timeout: 120000 })
    await page.waitForFunction("!!window.STATS.shapesMs", undefined, { timeout: 120000 })
    await page.waitForTimeout(1500)
    const path = `out/${values.name}${values.query.length > 1 ? `-${i + 1}` : ''}.png`
    await page.screenshot({ path })
    console.log(path, await page.evaluate('navigator.gpu ? "webgpu available" : "no webgpu"'), await page.evaluate('JSON.stringify(window.STATS)'))
  }
  if (problems.length) console.log([...new Set(problems)].slice(0, 20).join('\n'))
} finally {
  await browser.close()
  await server.close()
}
