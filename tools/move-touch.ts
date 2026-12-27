/**
 * node tools/move-touch.ts  -  on a phone-sized screen, taps the actions of the movement view in a chain and the
 * three sliders, and reads the CPU time of the movement per frame. Writes out/move-touch.json and pictures.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
mkdirSync('out', { recursive: true })
const results: Record<string, unknown>[] = []
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  await page.goto(`${server.resolvedUrls!.local[0]}?view=move&s=3&sx=1&a=30&h=1.76&f=0.2&m=20.5`)
  await page.waitForFunction('window.PERSON === true', undefined, { timeout: 180000 })
  const stats = async () => (await page.evaluate('({ ...window.STATS })')) as Record<string, number>

  for (const [label, wait] of [['Andar', 2500], ['Correr', 3000], ['Parar', 3000], ['Agachar', 2500], ['Andar', 2000], ['Subir', 4000], ['Descer', 4000], ['Parar', 2000]] as const) {
    await page.getByRole('button', { name: label, exact: true }).tap()
    await page.waitForTimeout(wait)
    const file = `out/move-view-${results.length}-${label.toLowerCase()}.png`
    await page.screenshot({ path: file })
    results.push({ control: label, file, ok: problems.length === 0, ...(await stats()) })
  }
  for (const [label, share] of [['Altura', 0.85], ['Gordura', 0.8], ['Idade', 0.85]] as const) {
    const values = () => page.locator('.row output').allTextContents()
    const before = JSON.stringify(await values())
    const box = (await page.getByRole('slider', { name: label, exact: true }).boundingBox())!
    await page.touchscreen.tap(box.x + box.width * share, box.y + box.height / 2)
    await page.waitForTimeout(8000)
    results.push({ control: label, ok: before !== JSON.stringify(await values()) && problems.length === 0, ...(await stats()) })
  }
  await page.getByRole('button', { name: 'Andar', exact: true }).tap()
  await page.waitForTimeout(3000)
  await page.screenshot({ path: 'out/move-view-sliders.png' })
  results.push({ control: 'errors', ok: problems.length === 0, problems })
} finally {
  writeFileSync('out/move-touch.json', JSON.stringify(results, null, 1))
  await browser.close()
  await server.close()
}
for (const r of results) console.log(r.ok ? 'ok  ' : 'FAIL', r.control, `${r.state} at ${r.speed} m/s, t ${r.seconds} s, z ${r.z}: move ${Number(r.moveMs ?? 0).toFixed(1)} ms, frame ${Number(r.frameMs ?? 0).toFixed(1)} ms`, r.problems ?? '')
