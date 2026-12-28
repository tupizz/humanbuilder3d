/**
 * node site/measure.ts [<built folder>] : what a visit to the start costs. Medians of TIMES visits (3), for each slowdown of the processor in SLOW (1,4).
 * Each first visit has an empty cache and 10 Mbit/s; the second one comes back with the files kept. Then come the controls, and thirty changes of person.
 * It tells how busy the computer was: numbers taken under a load above its number of cores are too high.
 */
import { cpus, loadavg } from 'node:os'
import { join } from 'node:path'
import { chromium, type CDPSession, type Page } from 'playwright'
import { serve } from './serve.ts'

const from = process.argv[2] ?? join(import.meta.dirname, '../dist'), TIMES = Number(process.env.TIMES ?? 3), SLOW = (process.env.SLOW ?? '1,4').split(',').map(Number)
const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1]
const say = (...what: unknown[]) => console.log(...what)
const server = await serve(from), browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--enable-precise-memory-info'] })
const busy = () => `load ${loadavg()[0].toFixed(0)} on ${cpus().length} cores`

/** Tasks over 50 ms and the time between pictures, from the first moment of the page. */
const WATCH = `{
  const seen = window.SEEN = { long: [], frames: [] }
  new PerformanceObserver((list) => { for (const e of list.getEntries()) seen.long.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true })
  let last = 0
  const count = (now) => { if (last) seen.frames.push([now, now - last]); last = now; requestAnimationFrame(count) }
  requestAnimationFrame(count)
}`
interface Seen { long: [number, number][]; frames: [number, number][] }
const now = (page: Page) => page.evaluate<number>('performance.now()')
const between = async (page: Page, a: number, b: number) => {
  const { long, frames } = await page.evaluate<Seen>('SEEN')
  return { long: long.filter(([at]) => at >= a && at < b).map(([, ms]) => Math.round(ms)), frames: frames.filter(([at]) => at >= a && at < b).map(([, ms]) => ms) }
}

async function visit(page: Page, cdp: CDPSession) {
  let bytes = 0
  const add = ({ encodedDataLength }: { encodedDataLength: number }) => void (bytes += encodedDataLength)
  cdp.on('Network.loadingFinished', add)
  const load = loadavg()[0]
  await page.goto(server.base)
  // the page from before the site says it in its own way, and is only timed
  await page.waitForFunction('window.SHOWN || (window.READY === true && window.PERSON === true)', undefined, { timeout: 150_000 })
  const shown = await page.evaluate<number>('window.SHOWN ?? performance.now()'), first = await page.evaluate<number>(`performance.getEntriesByName('first-contentful-paint')[0].startTime`)
  const mb = bytes / 1e6, steps = await page.evaluate<[number, string, number][]>('window.STEPS ?? []')
  cdp.off('Network.loadingFinished', add)
  /** When each part was done. */
  const parts = Object.fromEntries(steps.map(([at, part]) => [part, at]))
  return { first, shown, mb, parts, load }
}

try {
  for (const slow of SLOW) {
    say(`\n== processor ${slow}x slower, ${busy()}`)
    const firsts: Awaited<ReturnType<typeof visit>>[] = [], seconds: typeof firsts = []
    for (let i = 0; i < TIMES; i++) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }), page = await context.newPage(), cdp = await context.newCDPSession(page)
      await page.addInitScript(WATCH)
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 10e6 / 8, uploadThroughput: 5e6 / 8 })
      if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow })
      firsts.push(await visit(page, cdp))
      if (i === TIMES - 1 && await page.evaluate('!!window.SHOWN')) {
        await page.waitForTimeout(4000) // the next two people are made meanwhile
        const act = async (name: string, what: () => Promise<unknown>, ms = 1500) => {
          const a = await now(page)
          await what()
          await page.waitForTimeout(ms)
          const { long, frames } = await between(page, a, await now(page))
          say(name.padEnd(15), `${(1000 / median(frames)).toFixed(0)} fps, longest picture ${Math.max(...frames).toFixed(0)} ms, tasks over 50 ms: ${long.join(', ') || 'none'}`)
        }
        const slide = (id: string) => async () => {
          for (let k = 1; k <= 12; k++) {
            await page.evaluate(`{ const e = document.querySelector('#${id}'); e.value = Number(e.min) + (e.max - e.min) * ${k / 13}; e.dispatchEvent(new Event('input')) }`)
            await page.waitForTimeout(50)
          }
        }
        const turn = async () => {
          for (let k = 0; k < 40; k++) await cdp.send('Input.dispatchTouchEvent', { type: k ? 'touchMove' : 'touchStart', touchPoints: [{ x: 120 + k * 4, y: 400 }] })
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        }
        await act('standing', async () => {})
        await act('another', () => page.tap('#another'), 2500)
        for (const id of ['height', 'weight', 'age']) await act(id, slide(id))
        await act('walking', () => page.tap('#walk'), 3000)
        await act('turning', turn)
        if (slow === 1) {
          const heap = async () => {
            await cdp.send('HeapProfiler.collectGarbage')
            return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6
          }
          const sizes = [await heap()]
          for (let k = 1; k <= 30; k++) {
            const code = await page.locator('#made code').textContent()
            await page.tap('#another')
            await page.waitForFunction((old) => document.querySelector('#made code')!.textContent !== old, code)
            await page.waitForTimeout(700)
            if (k % 10 === 0) sizes.push(await heap())
          }
          say('memory of the page after 0, 10, 20 and 30 changes:', sizes.map((s) => s.toFixed(1)).join(', '), 'MB')
        }
      }
      // the same person comes back later
      const again = await context.newPage(), wire = await context.newCDPSession(again)
      await page.close()
      await again.addInitScript(WATCH)
      await wire.send('Network.enable')
      await wire.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 10e6 / 8, uploadThroughput: 5e6 / 8 })
      if (slow > 1) await wire.send('Emulation.setCPUThrottlingRate', { rate: slow })
      seconds.push(await visit(again, wire))
      await context.close()
    }
    for (const [name, list] of [['first visit', firsts], ['second visit', seconds]] as const) {
      const m = (get: (v: (typeof firsts)[number]) => number) => median(list.map(get))
      say(name, `| loading seen ${m((v) => v.first).toFixed(0)} ms | person ${m((v) => v.shown).toFixed(0)} ms (${list.map((v) => v.shown.toFixed(0)).join(', ')}) | ${m((v) => v.mb).toFixed(2)} MB | parts end`, Object.keys(list[0].parts).map((p) => `${p} ${m((v) => v.parts[p])}`).join(', '), '| load', list.map((v) => v.load.toFixed(0)).join(', '))
    }
  }
} finally {
  await browser.close()
  server.close()
}
