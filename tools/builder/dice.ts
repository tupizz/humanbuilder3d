/** Run against the built site on both revisions. Time the actual pointer and canvas signals in the same browser clock. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { fromLink } from '../../src/index.ts'
import { serve } from '../../site/serve.ts'

const name = process.argv[2] ?? 'after'
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const site = await serve(process.argv[3] ?? 'dist')
const viewport = { width: 390, height: 844 }, idleMs = 5000
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(180000)
  await page.goto(site.base + '/demo?gl=1')
  await page.locator('canvas[aria-busy=false]').waitFor()
  const roll = page.getByRole('button', { name: 'Randomize all', exact: true })
  const runs = []
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(idleMs)
    await roll.evaluate((button) => {
      const canvas = (button.getRootNode() as ShadowRoot).querySelector('canvas')!
      Object.assign(window, { elapsed: undefined, signalMs: undefined })
      button.addEventListener('pointerdown', () => {
        const start = performance.now()
        const stage = canvas.parentElement!
        const notice = (event: TransitionEvent) => {
          if (event.pseudoElement === '::after' && getComputedStyle(stage, '::after').opacity === '1') {
            Object.assign(window, { signalMs: performance.now() - start })
          }
        }
        stage.addEventListener('transitionend', notice)
        const observer = new MutationObserver(() => {
          if (canvas.getAttribute('aria-busy') !== 'false') return
          observer.disconnect()
          stage.removeEventListener('transitionend', notice)
          Object.assign(window, { elapsed: performance.now() - start })
        })
        observer.observe(canvas, { attributes: true, attributeFilter: ['aria-busy'] })
      }, { once: true })
    })
    await roll.tap()
    const ms = await (await page.waitForFunction<number>('window.elapsed')).jsonValue()
    const { person: { seed } } = fromLink(page.url())
    const signalMs = await page.evaluate<number | undefined>('window.signalMs')
    runs.push({ seed, ms, signalMs })
    console.log(name, i + 1, seed, ms, signalMs)
  }
  const sorted = runs.map((r) => r.ms).sort((a, b) => a - b)
  const report = { commit, viewport, chromium: browser.version(), api: 'WebGL 2', idleMs, metric: 'pointerdown to canvas aria-busy=false, milliseconds',
    command: 'node tools/builder/dice.ts ' + name, runs, median: (sorted[4] + sorted[5]) / 2, mean: sorted.reduce((a, b) => a + b) / sorted.length }
  mkdirSync('out/pr', { recursive: true })
  writeFileSync('out/pr/dice-' + name + '.json', JSON.stringify(report, null, 2) + '\n')
  console.log(report.median, report.mean)
} finally {
  await browser.close()
  site.close()
}
