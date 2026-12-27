/**
 * node tools/hair-page.ts  -  on a phone-sized screen, picks kind, cut and colour of the hair of the person who walks,
 * and checks that the hair really changes. Writes out/hair/page.json and out/hair/page-<n>.png.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
mkdirSync('out/hair', { recursive: true })
const results: Record<string, unknown>[] = []
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  await page.goto(`${server.resolvedUrls!.local[0]}?view=person&s=4&sx=0&a=30&hr.type=wavy&hr.length=long`)
  await page.waitForFunction('window.HAIR === true', undefined, { timeout: 120000 })
  const choice = (label: string) => page.getByRole('combobox', { name: label, exact: true })
  const seen = async (step: string, ok: boolean, more: object = {}) => {
    await page.screenshot({ path: `out/hair/page-${results.length}.png` })
    results.push({ step, ok, ...more, ...(await page.evaluate('({ hairMs: PERSONVIEW.hairMs, triangles: PERSONVIEW.hairTriangles, stats: { ...window.STATS } })') as object) })
  }
  const pick = async (label: string, value: string) => {
    await page.evaluate('window.HAIR = false')
    await choice(label).selectOption(value)
    await page.waitForFunction('window.HAIR === true', undefined, { timeout: 60000 })
    await page.waitForTimeout(400)
  }
  const cuts = () => choice('Corte').locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))

  await seen('walks with the hair the address asks for', ['long', 'layers', 'longbangs', 'wolf'].includes(await choice('Corte').inputValue()))
  await pick('Corte', 'longbangs')
  await seen('another cut', (await choice('Corte').inputValue()) === 'longbangs')
  await pick('Cor', 'red')
  await seen('another colour keeps the cut', (await choice('Corte').inputValue()) === 'longbangs')
  await pick('Tipo de cabelo', 'coily')
  const offered = await cuts()
  await seen('a kind the cut does not suit brings cuts that do', offered.includes('bigafro') && !offered.includes('longbangs'), { cut: await choice('Corte').inputValue() })
  await pick('Corte', 'boxbraids')
  await seen('braids', (await choice('Corte').inputValue()) === 'boxbraids')
  await page.waitForFunction(() => location.search.includes('hr.style=boxbraids'))
  await page.evaluate('window.HAIR = false')
  await page.reload()
  await page.waitForFunction('window.HAIR === true', undefined, { timeout: 120000 })
  await seen('the address brings the same hair back', (await choice('Corte').inputValue()) === 'boxbraids')
  results.push({ step: 'no errors', ok: problems.length === 0, problems })
} finally {
  writeFileSync('out/hair/page.json', JSON.stringify(results, null, 1))
  await browser.close()
  await server.close()
}
for (const r of results) console.log(r.ok ? 'ok  ' : 'FAIL', JSON.stringify(r))
process.exit(results.every((r) => r.ok) ? 0 : 1)
