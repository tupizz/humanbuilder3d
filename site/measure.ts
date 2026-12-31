/**
 * node site/measure.ts [<built folder>] : what a visit to the start costs. Medians of TIMES visits (3), for each slowdown of the processor in SLOW (1,4).
 * Each first visit has an empty cache and 10 Mbit/s, for the page and its workers alike; the second one comes back with the files kept. Then come the controls, and thirty changes of person.
 * VISITS=1 leaves out the controls and the changes, and taps on walking as soon as that can be done: `appears` is the first picture with the person in it, `walks` their first step.
 * The page from before the site can be measured with VISITS=1 as well: there the tap is on the tab of movement.
 * It tells how busy the computer was: numbers taken under a load above its number of cores are too high.
 */
import { cpus, loadavg } from 'node:os'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright'
import { serve } from './serve.ts'

const from = process.argv[2] ?? join(import.meta.dirname, '../dist'), TIMES = Number(process.env.TIMES ?? 3), SLOW = (process.env.SLOW ?? '1,4').split(',').map(Number)
const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1]
const say = (...what: unknown[]) => console.log(...what)
const line = { bitsPerSecond: 10e6, delay: 40, bytes: 0 }
const server = await serve(from, 0, line), browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--enable-precise-memory-info'] })
const busy = () => `load ${loadavg()[0].toFixed(0)} on ${cpus().length} cores`

/** Tasks over 50 ms and the time between pictures, from the first moment of the page. */
const WATCH = `{
  const seen = window.SEEN = { long: [], frames: [] }
  new PerformanceObserver((list) => { for (const e of list.getEntries()) seen.long.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true })
  let last = 0
  const count = (now) => { if (last) seen.frames.push([now, now - last]); last = now; requestAnimationFrame(count) }
  requestAnimationFrame(count)
}`
/** Taps on walking the moment it can be done, from inside the page, so that no round trip counts. */
const TAP = `{
  const at = window.AT = {}
  const look = () => {
    const now = performance.now(), panel = document.querySelector('.panel'), poster = document.querySelector('#poster'), old = window.READY === true && window.PERSON === true && (!poster || poster.classList.contains('gone'))
    if (!at.appears && (document.documentElement?.classList.contains('shown') || old)) at.appears = now
    if (at.appears && !at.tapped) {
      const button = panel ? !panel.inert && document.querySelector('#walk') : document.querySelectorAll('#tabs button')[3]
      if (button) { at.tapped = now; button.click() }
    }
    const walked = Number(document.querySelector('canvas')?.dataset.walked) || (at.tapped && window.STATS?.speed > 0.05 && now)
    if (walked) at.walks = walked
    else requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}`
interface Seen { long: [number, number][]; frames: [number, number][] }
const now = (page: Page) => page.evaluate<number>('performance.now()')
const between = async (page: Page, a: number, b: number) => {
  const { long, frames } = await page.evaluate<Seen>('SEEN')
  return { long: long.filter(([at]) => at >= a && at < b).map(([, ms]) => Math.round(ms)), frames: frames.filter(([at]) => at >= a && at < b).map(([, ms]) => ms) }
}

async function visit(page: Page) {
  line.bytes = 0
  const load = loadavg()[0]
  await page.goto(server.base)
  // the page from before the site says it in its own way, and is only timed
  await page.waitForFunction('window.SHOWN || (window.READY === true && window.PERSON === true)', undefined, { timeout: 150_000 })
  const shown = await page.evaluate<number>('window.SHOWN ?? performance.now()'), first = await page.evaluate<number>(`performance.getEntriesByName('first-contentful-paint')[0].startTime`)
  const mb = line.bytes / 1e6, steps = await page.evaluate<[number, string, number][]>('window.STEPS ?? []')
  /** When each part was done. */
  const parts = Object.fromEntries(steps.map(([at, part]) => [part, at]))
  const { appears = shown, walks = 0 } = process.env.VISITS ? await (await page.waitForFunction('window.AT.walks && window.AT', undefined, { timeout: 60_000 }).catch(async (why) => { say('nobody walked:', await page.evaluate('JSON.stringify([AT, window.STATS, document.querySelector(".failed .why")?.textContent])')); throw why })).jsonValue() as { appears: number; walks: number } : {}
  return { first, shown, appears, walks, mb, parts, load }
}

try {
  for (const slow of SLOW) {
    say(`\n== processor ${slow}x slower, ${busy()}`)
    const firsts: Awaited<ReturnType<typeof visit>>[] = [], seconds: typeof firsts = []
    for (let i = 0; i < TIMES; i++) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }), page = await context.newPage(), cdp = await context.newCDPSession(page)
      await page.addInitScript(WATCH)
      if (process.env.VISITS) await page.addInitScript(TAP)
      if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow })
      firsts.push(await visit(page))
      if (i === TIMES - 1 && !process.env.VISITS && await page.evaluate('!!window.SHOWN')) {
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
        // the start from before the cast has a button for it
        const other = () => page.evaluate(`{ const all = [...document.querySelectorAll('.cast input')], old = document.querySelector('#another'); old ? old.click() : all[(all.findIndex((one) => one.checked) + 1) % all.length].click() }`)
        await act('another', other, 2500)
        for (const id of ['height', 'weight', 'age']) await act(id, slide(id))
        await act('walking', () => page.evaluate(`document.querySelector('#walk').click()`), 3000)
        await act('turning', turn)
        if (slow === 1) {
          const heap = async () => {
            await cdp.send('HeapProfiler.collectGarbage')
            return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6
          }
          const sizes = [await heap()]
          for (let k = 1; k <= 30; k++) {
            const code = await page.locator('#made code').textContent()
            await other()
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
      if (process.env.VISITS) await again.addInitScript(TAP)
      if (slow > 1) await wire.send('Emulation.setCPUThrottlingRate', { rate: slow })
      seconds.push(await visit(again))
      await context.close()
    }
    for (const [name, list] of [['first visit', firsts], ['second visit', seconds]] as const) {
      const m = (get: (v: (typeof firsts)[number]) => number) => median(list.map(get))
      say(name, `| loading seen ${m((v) => v.first).toFixed(0)} ms | appears ${m((v) => v.appears).toFixed(0)} ms (${list.map((v) => v.appears.toFixed(0)).join(', ')})${process.env.VISITS ? ` | walks ${m((v) => v.walks).toFixed(0)} ms (${list.map((v) => v.walks.toFixed(0)).join(', ')})` : ''} | ${m((v) => v.mb).toFixed(2)} MB | parts end`, Object.keys(list[0].parts).map((p) => `${p} ${m((v) => v.parts[p])}`).join(', '), '| load', list.map((v) => v.load.toFixed(0)).join(', '))
    }
  }
} finally {
  await browser.close()
  server.close()
}
