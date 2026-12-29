/**
 * node tools/life-touch.ts [gl]  -  the life tab on a phone-sized screen, WebGPU or WebGL 2: the first picture, ten taps in odd
 * places, both sides, another three, the measuring and the blind page. Writes pictures and out/life-touch[-gl].json.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const gl = process.argv.includes('gl')
const name = gl ? 'life-touch-gl' : 'life-touch'
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
mkdirSync('out/life', { recursive: true })
const results: Record<string, unknown>[] = []
const problems: string[] = []
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const open = async (query: string) => {
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    const start = Date.now()
    await page.goto(`${server.resolvedUrls!.local[0]}?view=life${gl ? '&gl=1' : ''}${query}`)
    await page.waitForFunction('window.PERSON === true && window.READY === true', undefined, { timeout: 180000 })
    results.push({ open: query || 'plain', seconds: (Date.now() - start) / 1000 })
    return page
  }
  const shot = (page: Awaited<ReturnType<typeof open>>, file: string) => page.screenshot({ path: `out/life/${name}-${file}.png` })
  const state = (page: Awaited<ReturnType<typeof open>>) =>
    page.evaluate(() => {
      const w = (window as unknown as { LIFE: () => import('../src/viewer/life/group.ts').Group }).LIFE().now
      return { ball: w.ball.at.map((v) => Number(v.toFixed(2))), nearest: Number(Math.min(...w.people.map((p) => Math.hypot(...p.feet.map((v, k) => v - w.ball.at[k])))).toFixed(2)), people: w.people.map((p, i) => `${'abc'[i]} ${p.resting ?? '-'} ${p.looking ?? '-'} ${Math.round((Math.atan2(p.pose.rotations[1][1], p.pose.rotations[1][3]) * 360) / Math.PI)}`).join(' | '), standing: w.people.every((p) => Math.hypot(p.pose.translation[0], p.pose.translation[2]) < 0.6) }
    })

  let page = await open('')
  await shot(page, 'first')
  // behind them, on them, at the edge, twice in a row, during a turn
  const taps: [number, number, number][] = [[195, 430, 5000], [40, 470, 700], [350, 470, 4500], [150, 300, 4000], [195, 120, 500], [30, 560, 4500], [300, 560, 3000], [105, 380, 900], [370, 420, 900], [195, 590, 5000]]
  for (const [i, [x, y, wait]] of taps.entries()) {
    await page.touchscreen.tap(x, y)
    await page.waitForTimeout(wait)
    if (i % 3 === 0) await shot(page, `tap${i}`)
    results.push({ tap: [x, y], ...(await state(page)) })
  }
  await page.getByRole('button', { name: 'Before', exact: true }).tap()
  await page.waitForTimeout(500)
  await page.touchscreen.tap(60, 430)
  await page.waitForTimeout(1500)
  await shot(page, 'antes')
  results.push({ side: 'antes', ...(await state(page)) })
  await page.getByRole('button', { name: 'After', exact: true }).tap()
  await page.waitForTimeout(500)
  results.push({ side: 'depois', ...(await state(page)) })
  await page.getByRole('button', { name: 'Another three', exact: true }).tap()
  await page.waitForTimeout(12000)
  await shot(page, 'outras')
  results.push({ other: 'three', ...(await state(page)) })
  await page.close()

  page = await open('&measure=3')
  await page.waitForTimeout(12000)
  await shot(page, 'measure')
  results.push({ measure: await page.locator('.readout').textContent() })
  await page.close()

  page = await open('&prova=1')
  await page.waitForTimeout(3000)
  await shot(page, 'prova')
  await page.waitForTimeout(29000)
  await shot(page, 'prova-pergunta')
  results.push({ proof: await page.locator('.readout').textContent(), buttons: await page.locator('#panel button').allTextContents() })
  await page.close()
} finally {
  writeFileSync(`out/${name}.json`, JSON.stringify({ results, problems }, null, 1))
  await browser.close()
  await server.close()
}
for (const r of results) console.log(JSON.stringify(r))
console.log(problems.length ? problems : 'no errors')
