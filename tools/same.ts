/**
 * node tools/same.ts  -  one person opened in Corpo, Movimento and Vida: the same measures and the same skin, live folds in
 * the same deep crouch, the breath, and how long another person takes. Writes out/same.json; ends with 1 when one is off.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { grounded, POSES } from '../src/body/poses.ts'
import { cast } from '../src/life/cast.ts'
import type { Measures } from '../src/person/measure.ts'
import { toQuery } from '../src/person/url.ts'
import type { OnStage } from '../src/viewer/person/figure.ts'

type Page = typeof globalThis & { ONSTAGE: OnStage }
const person = cast(0)[2].person
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const problems: string[] = [], tabs: Record<string, { measures: Measures; positions: number[]; crouch: { most: number; moved: number }; breath: number }> = {}, change: Record<string, number[]> = {}
try {
  for (const tab of ['body', 'move', 'life']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    await page.goto(`${server.resolvedUrls!.local[0]}?view=${tab}&${toQuery(person)}`)
    await page.waitForFunction('window.PERSON === true && window.READY === true', undefined, { timeout: 180000 })
    const measures = await page.evaluate((seed) => (window as unknown as Page).ONSTAGE[seed].built.whole.measures, person.seed)
    tabs[tab] = await page.evaluate(({ seed, pose }) => {
      const { built: { whole: { measures, body: joined } }, body: mesh } = (window as unknown as Page).ONSTAGE[seed]
      const live = mesh.live.array as Float32Array, sizes = (from: ArrayLike<number>, less?: ArrayLike<number>) => Array.from({ length: from.length / 6 }, (_, v) => Math.hypot(...[0, 1, 2].map((k) => from[v * 6 + k] - (less?.[v * 6 + k] ?? 0))))
      mesh.pose(pose, 0, { belly: -0.5, ribs: -0.5 })
      const out = live.slice()
      mesh.pose(pose, 0, { belly: 0.5, ribs: 0.5 })
      const breath = Math.max(...sizes(live, out))
      mesh.pose(pose, 0)
      const folds = sizes(live)
      return { measures, positions: [...joined.positions], crouch: { most: Math.max(...folds), moved: folds.filter((d) => d > 0.001).length }, breath }
    }, { seed: person.seed, pose: grounded(measures, POSES.squat) })
    if (tab !== 'life') {
      change[tab] = []
      for (let i = 0; i < 8; i++) {
        await page.locator('button', { hasText: 'Outra pessoa' }).tap()
        await page.waitForTimeout(700)
        change[tab].push(await page.evaluate('window.STATS.changeMs') as number)
      }
    }
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
/** the largest difference between two trees of numbers */
const apart = (a: unknown, b: unknown): number => typeof a === 'number' ? Math.abs(a - (b as number)) : a && typeof a === 'object' ? Math.max(0, ...Object.keys(a).map((k) => apart(a[k as keyof typeof a], (b as typeof a)[k as keyof typeof a]))) : 0
const report = {
  // metres, kilograms and square metres alike
  measuresApart: Math.max(apart(tabs.body.measures, tabs.move.measures), apart(tabs.body.measures, tabs.life.measures)),
  skinApartMm: 1000 * Math.max(apart(tabs.body.positions, tabs.move.positions), apart(tabs.body.positions, tabs.life.positions)),
  crouch: Object.fromEntries(Object.entries(tabs).map(([k, t]) => [k, { mostMm: t.crouch.most * 1000, verticesOver1mm: t.crouch.moved }])),
  breathMm: Object.fromEntries(Object.entries(tabs).map(([k, t]) => [k, t.breath * 1000])),
  changeMs: change,
  problems,
}
mkdirSync('out', { recursive: true })
writeFileSync('out/same.json', JSON.stringify(report, null, 1))
console.log(JSON.stringify(report, null, 1))
const fine = report.measuresApart < 0.001 && report.skinApartMm < 1 && Object.values(tabs).every((t) => t.crouch.most > 0.005) && Object.values(change).flat().every((ms) => ms < 100) && !problems.length
process.exitCode = fine ? 0 : 1
