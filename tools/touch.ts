/**
 * node tools/touch.ts  -  taps every control of the body view on a phone-sized screen while the person walks,
 * and checks that the person really changes. Writes out/touch.json and out/touch.png.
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
  await page.goto(`${server.resolvedUrls!.local[0]}?view=body&s=3&sx=1&a=30&h=1.76&f=0.2&m=20.5`)
  await page.waitForFunction('window.PERSON === true', undefined, { timeout: 120000 })
  const picture = () => page.locator('canvas').screenshot()
  const state = async () => ({ weight: await page.locator('.readout strong').textContent(), values: await page.locator('.row output').allTextContents(), stats: await page.evaluate('({ ...window.STATS })') })

  const first = await picture()
  await page.waitForTimeout(400)
  results.push({ control: 'walking', changed: !first.equals(await picture()), ...(await state()) })

  const tap = async (label: string, share: number) => {
    const before = await state()
    const box = (await page.getByRole('slider', { name: label, exact: true }).boundingBox())!
    await page.touchscreen.tap(box.x + box.width * share, box.y + box.height / 2)
    await page.waitForTimeout(1500)
    const after = await state()
    results.push({ control: label, changed: JSON.stringify(before.values) !== JSON.stringify(after.values), ...after })
  }
  for (const [label, share] of [['Altura', 0.85], ['Idade', 0.7], ['Gordura', 0.75], ['Músculo', 0.8], ['Sexo', 0.05], ['Velocidade', 0.9]] as const) await tap(label, share)

  const before = await state()
  await page.locator('button', { hasText: 'Outra pessoa' }).tap()
  await page.waitForTimeout(1500)
  results.push({ control: 'Outra pessoa', changed: before.weight !== (await state()).weight, ...(await state()) })
  await page.screenshot({ path: 'out/touch.png' })
  results.push({ control: 'errors', changed: problems.length === 0, problems })
} finally {
  writeFileSync('out/touch.json', JSON.stringify(results, null, 1))
  await browser.close()
  await server.close()
}
for (const r of results) console.log(r.changed ? 'ok  ' : 'FAIL', r.control, r.weight ?? '', JSON.stringify(r.stats ?? r.problems ?? ''))
process.exit(results.every((r) => r.changed) ? 0 : 1)
