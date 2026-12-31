/** Run on both revisions from the project root, passing before or now.
 * Use the public game clock for repeatable screenshots of the live builder.
 * Count stops during a width edit and replace elapsed wall time with exact steps. */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { fromLink } from '../../src/index.ts'

const name = process.argv[2] ?? 'check'
const folder = process.argv[3] ?? 'out'
mkdirSync(folder + '/pr', { recursive: true })
const site = await createServer({ optimizeDeps: { entries: ['site/demo.ts'] }, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' })
await site.listen()
const base = site.resolvedUrls!.local[0].slice(0, -1)
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const viewport = { width: 724, height: 544 }
const page = await browser.newPage({ viewport })
page.setDefaultTimeout(120000)
const errors: string[] = []
page.on('pageerror', e => errors.push(e.message))
const button = (name: string) => page.getByRole('button', { name, exact: true })
const path = (version: string, second: number) => folder + '/builder-' + version + '-' + second + '.png'
const step = (seconds: number) => page.evaluate<{ state: string; z: number; speed: number; stops: number }>(`advance(${seconds})`)
try {
  await page.goto(base + '/demo?view=move&s=7&lang=pt&do=stop')
  await page.locator('canvas[aria-busy=false]').waitFor()
  await page.evaluate(`(async () => {
    const { People, Human } = await import('/src/three/index.ts')
    const stop = Human.prototype.stop
    let stops = 0
    Human.prototype.stop = function () { stops++; return stop.call(this) }
    People.prototype.update = function () {
      window.group = this
      window.advance = dt => {
        this.step(dt)
        const first = [...this.humans.values()][0]
        return { state: first.doing, z: first.at[2], speed: first.speed, stops }
      }
    }
  })()`)
  await page.waitForFunction('window.group !== undefined')
  await page.evaluate('group.bring("wave")')
  await button('Andar').click()
  const walk = await step(2)
  assert.equal(walk.state, 'walk')
  await button('Acenar').click()
  const one = await step(1)
  await page.screenshot({ path: path(name, 1) })
  const five = await step(4)
  await page.screenshot({ path: path(name, 5) })
  await page.getByRole('slider', { name: 'Amplitude' }).fill('0.78')
  const width = await step(0)
  console.log({ walk, one, five, width })
  await page.waitForURL(u => fromLink(u.href).move?.name === 'wave' && u.searchParams.has('character'))
  if (five.state !== 'stand' || five.speed > 0.05) errors.push('Builder kept walking after Wave')
  if (five.stops !== width.stops) errors.push('Changing width stopped the wave')

  // Follow the actual character link through Scenes, then check what a change writes to the link.
  await page.locator('.scenes').click()
  await button('Movimento').click()
  await button('Andar').waitFor()
  const chosen = page.locator('#panel .choices button[aria-pressed=true]').first()
  await chosen.waitFor()
  console.log('Scenes opened on', await chosen.textContent())
  if (await chosen.textContent() !== 'Acenar') errors.push('Scenes lost the wave')
  await button('English').click()
  await button('Walk').waitFor()
  const labels = await page.locator('#panel .choices button').allTextContents()
  console.log('Movement choices', labels)
  for (const [label, move] of [['Talk', 'talk'], ['Wave', 'wave']]) {
    if (!labels.includes(label)) { errors.push('Missing ' + label); continue }
    const previous = page.url()
    await button(label).click()
    await page.waitForURL(u => u.href !== previous)
    assert.equal(fromLink(page.url()).move?.name, move)
    if (move === 'talk') {
      const url = new URL(page.url())
      url.searchParams.set('view', 'move')
      url.searchParams.set('studio', '1')
      await page.goto(url.href)
      await chosen.waitFor()
      assert.equal(await chosen.textContent(), label)
    }
  }
  if (name === 'now') {
    const sheet = await browser.newPage({ viewport: { width: 2 * viewport.width, height: 2 * (viewport.height + 34) } })
    const cells = ['before','now'].flatMap(v => [1, 5].map(s =>
      '<div>' + (v === 'before' ? 'Before' : 'Now') + ' / ' + s + ' s<img src="data:image/png;base64,' + readFileSync(path(v, s)).toString('base64') + '"></div>'))
    await sheet.setContent('<style>body{margin:0;display:grid;grid-template-columns:1fr 1fr;font:600 16px/34px sans-serif;background:#152437;color:white;text-align:center}img{display:block}</style>' + cells.join(''))
    await sheet.screenshot({ path: folder + '/pr/builder-wave.png' })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await site.close()
}
