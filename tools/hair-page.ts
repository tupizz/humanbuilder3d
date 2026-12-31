/**
 * node tools/hair-page.ts [--gl]  -  on a phone-sized screen, picks kind, cut and colour of the hair in the builder,
 * and checks that the hair really changes. Writes out/hair/page.json and out/hair/page-<n>.png, or page-gl.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { fromLink } from '../src/index.ts'

const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
mkdirSync('out/hair', { recursive: true })
const results: Record<string, unknown>[] = [], gl = process.argv.includes('--gl'), name = `out/hair/page${gl ? '-gl' : ''}`
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  page.setDefaultTimeout(120000)   // without a graphics card one picture takes more than half a minute
  /** The person stands there and nothing lies over the page any more. */
  const ready = () => page.locator('canvas[aria-busy=false]').waitFor()
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  await page.goto(`${server.resolvedUrls!.local[0]}demo?view=hair&s=4&sx=0&a=30&hr.type=wavy&hr.length=long${gl ? '&gl=1' : ''}`)
  await ready()
  const choice = (label: string) => page.getByRole('combobox', { name: label, exact: true })
  const seen = async (step: string, ok: boolean, more: object = {}) => {
    await page.screenshot({ path: `${name}-${results.length}.png` })
    results.push({ step, ok, ...more, hair: fromLink(page.url()).person.hair })
  }
  const pick = async (label: string, value: string) => {
    await choice(label).selectOption(value)
    await ready()
  }
  const cuts = () => choice('Cut').locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))

  await seen('opens with the hair the address asks for', ['long', 'layers', 'longbangs', 'wolf'].includes(await choice('Cut').inputValue()))
  await pick('Cut', 'longbangs')
  await seen('another cut', (await choice('Cut').inputValue()) === 'longbangs')
  await pick('Color', 'red')
  await seen('another colour keeps the cut', (await choice('Cut').inputValue()) === 'longbangs')
  await pick('Hair type', 'coily')
  const offered = await cuts()
  await seen('a kind the cut does not suit brings cuts that do', offered.includes('bigafro') && !offered.includes('longbangs'), { cut: await choice('Cut').inputValue() })
  const cut = choice('Cut')
  results.push({ step: 'the replacement is ready and unfinished cuts are separate', ok: !!await cut.locator(':scope > option:checked').count() && !!await cut.locator('optgroup option[value=bigafro]').count() })
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await ready()
  results.push({ step: 'one undo restores the type and cut', ok: await choice('Hair type').inputValue() === 'wavy' && await cut.inputValue() === 'longbangs' })
  await pick('Hair type', 'straight')
  const straight = await cuts()
  results.push({ step: 'straight hair excludes braids and afro', ok: !straight.includes('boxbraids') && !straight.includes('afro') })
  await pick('Hair type', 'coily')
  await pick('Cut', 'boxbraids')
  await seen('braids', (await choice('Cut').inputValue()) === 'boxbraids')
  await page.waitForURL((url) => fromLink(url.search).person.hair.style === 'boxbraids')
  await page.reload()
  await ready()
  await seen('the address brings the same hair back', (await choice('Cut').inputValue()) === 'boxbraids')
  results.push({ step: 'no errors', ok: problems.length === 0, problems })
} finally {
  writeFileSync(`${name}.json`, JSON.stringify(results, null, 1))
  await browser.close()
  await server.close()
}
for (const r of results) console.log(r.ok ? 'ok  ' : 'FAIL', JSON.stringify(r))
process.exit(results.every((r) => r.ok) ? 0 : 1)
