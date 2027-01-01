/**
 * node tools/life-touch.ts [gl] [wide] [taps,sides,once,measure,proof]  -  the life tab in Chrome, WebGPU or WebGL 2, on a screen as big as a phone's or a computer's.
 *   taps     the first picture and ten taps in odd places
 *   sides    into the tab, both sides, another three, out and back: how long each takes to be seen, who is made again, and that the stage shows what the button says
 *   once     one moment of people nobody knows, opened twice; a group that fails; hands that are on the device once it says so
 *   measure  the cost of three people
 *   proof    the blind pairs, by a clock three times as fast: both scenes of every pair from their start to 15 s
 * Each part takes about a minute and ends with an error when something is not as it should be. Writes pictures and out/life-touch-<part>.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import type { Group } from '../src/viewer/life/group.ts'

const PARTS = ['taps', 'sides', 'once', 'measure', 'proof'] as const
const gl = process.argv.includes('gl'), wide = process.argv.includes('wide')
const wanted = PARTS.filter((part) => process.argv.slice(2).some((a) => a.split(',').includes(part)))
const from = process.env.ROOT
const server = await createServer({ ...(from && { root: from, configFile: `${from}/vite.config.ts` }), server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const out = `${process.env.OUT ?? 'out/life'}`
mkdirSync(out, { recursive: true })

/** What the page tells this tool: who was asked for, and how often every group was seen. */
interface Told { LIFE(): Group; MADE: number; STARTS: number; SEEN: Record<string, [number, number]> }

const context = await browser.newContext({ viewport: wide ? { width: 1440, height: 900 } : { width: 390, height: 844 }, deviceScaleFactor: wide ? 1 : 2, ...(!wide && { hasTouch: true, isMobile: true }) })
await context.addInitScript(() => {
  const told = Object.assign(window, { MADE: 0, STARTS: 0, BROKEN: false }), send = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (this: Worker, message: Record<string, unknown>, ...more: []) {
    if (message && 'make' in message) told.MADE++
    if (message && 'start' in message) {
      told.STARTS++
      if (told.BROKEN) message = { start: { ...(message.start as object), members: [{}] } }
    }
    return send.call(this, message, ...more)
  } as typeof send
})

for (const part of wanted.length ? wanted : PARTS) {
  const name = [`life-touch-${part}`, gl && 'gl', wide && 'wide'].filter(Boolean).join('-')
  const results: Record<string, unknown>[] = [], problems: string[] = []
  /** what should hold, and is written down either way */
  const holds = (what: string, ok: boolean, more: Record<string, unknown> = {}) => {
    results.push({ [what]: ok ? 'yes' : 'NO', ...more })
    if (!ok) problems.push(what)
  }
  const open = async (query: string, before?: (page: Page) => Promise<unknown>) => {
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    await before?.(page)
    const start = Date.now()
    await page.goto(`${server.resolvedUrls!.local[0]}demo?lang=en${gl ? '&gl=1' : ''}${query}`)
    await page.waitForFunction('window.PERSON === true && window.READY === true', undefined, { timeout: 180000 })
    results.push({ open: query, seconds: (Date.now() - start) / 1000 })
    return page
  }
  const shot = (page: Page, file: string) => page.screenshot({ path: `${out}/${name}-${file}.png` })
  const press = (page: Page, label: string) => { const button = page.getByRole('button', { name: label, exact: true }); return wide ? button.click() : button.tap() }
  const state = (page: Page) => page.evaluate(() => {
    const { LIFE } = window as unknown as Told, w = LIFE().now
    return { ball: w.ball.at.map((v) => Number(v.toFixed(2))), nearest: Number(Math.min(...w.people.map((p) => Math.hypot(...p.feet.map((v, k) => v - w.ball.at[k])))).toFixed(2)), people: w.people.map((p, i) => `${'abc'[i]} ${p.resting ?? '-'} ${p.looking ?? '-'} ${Math.round((Math.atan2(p.pose.rotations[1][1], p.pose.rotations[1][3]) * 360) / Math.PI)}`).join(' | '), standing: w.people.every((p) => Math.hypot(p.pose.translation[0], p.pose.translation[2]) < 0.6) }
  })

  try {
    if (part === 'taps') {
      const page = await open('&view=life')
      await shot(page, 'first')
      // behind them, on them, at the edge, twice in a row, during a turn
      const taps: [number, number, number][] = [[195, 430, 5000], [40, 470, 700], [350, 470, 4500], [150, 300, 4000], [195, 120, 500], [30, 560, 4500], [300, 560, 3000], [105, 380, 900], [370, 420, 900], [195, 590, 5000]]
      for (const [i, [x, y, wait]] of taps.entries()) {
        await page.mouse.click(wide ? x + 500 : x, y)
        await page.waitForTimeout(wait)
        if (i % 3 === 0) await shot(page, `tap${i}`)
        results.push({ tap: [x, y], ...(await state(page)) })
      }
      await page.close()
    }

    if (part === 'sides') {
      const page = await open('&view=life'), made = () => page.evaluate(() => (window as unknown as Told).MADE)
      /** milliseconds from a press until another group is on the stage */
      const until = async (label: string, press: () => Promise<void>) => {
        await page.evaluate(() => {
          const told = window as unknown as Told & { CAME?: number; WAS: unknown }, was = told.LIFE?.()
          told.CAME = undefined
          const look = () => { const now = told.LIFE?.(); now && now !== was ? (told.CAME = performance.now()) : requestAnimationFrame(look) }
          addEventListener('click', () => ((told as unknown as { PRESSED: number }).PRESSED = performance.now(), look()), { once: true, capture: true })
        })
        const before = await made()
        await press()
        await page.waitForFunction('window.CAME', undefined, { timeout: 120000 })
        results.push({ [label]: Math.round((await page.evaluate('window.CAME - window.PRESSED')) as number), unit: 'ms', made: (await made()) - before })
      }
      const agrees = async (what: string) => {
        const { button, stage } = await page.evaluate(() => ({ button: document.querySelector('#panel [aria-pressed=true]')!.textContent, stage: (window as unknown as Told).LIFE().start.alive ? 'Alive' : 'Still' }))
        holds(`the stage shows the button: ${what}`, button === stage, { button, stage })
      }
      // the browser compiles the code of the thread the first time
      for (let i = 1; i <= 2; i++) for (const label of ['Still', 'Alive']) {
        await until(`${label} ${i}`, () => press(page, label))
        await page.waitForTimeout(500)
        await agrees(`${label} ${i}`)
      }
      await shot(page, 'alive')
      await press(page, 'Person')
      await page.waitForTimeout(2500)
      await until('into the tab', () => press(page, 'Life'))
      await page.waitForTimeout(500)
      const before = await made()
      for (const wait of [30, 120, 250]) {
        await press(page, 'Person')
        await page.waitForTimeout(1500)
        const starts = await page.evaluate(() => (window as unknown as Told).STARTS)
        await press(page, 'Life')
        await page.waitForFunction((n) => (window as unknown as Told).STARTS > n, starts)
        await page.waitForTimeout(wait)
        await press(page, 'Person')
        await page.waitForTimeout(1500)
        await until(`back after leaving at ${wait} ms`, () => press(page, 'Life'))
        await page.waitForTimeout(300)
      }
      holds('nobody is made again', (await made()) === before, { made: (await made()) - before })
      for (const waits of [[150, 250], [250, 350, 150], [60, 60, 60, 60]]) {
        await press(page, 'Person')
        await page.waitForTimeout(1000)
        await press(page, 'Life')
        await page.getByRole('button', { name: 'Still', exact: true }).waitFor()
        for (const [i, wait] of waits.entries()) {
          await page.waitForTimeout(wait)
          await press(page, i % 2 ? 'Alive' : 'Still')
        }
        await page.waitForTimeout(4000)
        await agrees(waits.join(', '))
      }
      await until('Another three', () => press(page, 'Another three'))
      await page.waitForTimeout(1500)
      await shot(page, 'others')
      results.push({ other: 'three', ...(await state(page)) })
      await page.close()
    }

    if (part === 'once') {
      const pose = (page: Page) => page.evaluate(() => JSON.stringify((window as unknown as Told).LIFE().now.people.map((p) => p.pose.rotations)))
      // the first visit has to work out three pairs of hands
      const poses: string[] = []
      for (const visit of ['first', 'second']) {
        const page = await open('&view=life&n=3&t=4')
        await page.waitForTimeout(1000)
        poses.push(await pose(page))
        await shot(page, visit)
        // whoever comes back finds them on the device
        await page.waitForFunction(() => new Promise<boolean>((done) => {
          const open = indexedDB.open('gente', 1)
          open.onerror = () => done(false)
          open.onupgradeneeded = () => open.transaction!.abort()
          open.onsuccess = () => {
            const count = open.result.transaction('fits').objectStore('fits').count()
            count.onsuccess = () => (open.result.close(), done(count.result >= 3))
          }
        }), undefined, { timeout: 180000, polling: 1000 })
        await page.close()
      }
      holds('one moment is the same on the second visit', poses[0] === poses[1])
      const page = await open('&view=life'), problemsBefore = problems.length
      await page.evaluate(() => void Object.assign(window, { BROKEN: true }))
      await press(page, 'Still')
      await page.waitForTimeout(3000)
      const said = await page.locator('#panel').textContent()
      // the error is meant
      problems.length = problemsBefore
      holds('a group that fails is said', /The movement did not load/.test(said ?? ''), { said })
      const kept = await page.evaluate(async () => {
        let done = false
        const ask = IDBDatabase.prototype.transaction
        IDBDatabase.prototype.transaction = function (...given) {
          const transaction = ask.apply(this, given)
          transaction.addEventListener('complete', () => (done = true))
          return transaction
        }
        const { keep } = await import(new URL('/src/viewer/life/shelf.ts', location.href).href)
        await keep('probe', [], {}, 'probe')
        return done
      })
      holds('hands are on the device once it says so', kept)
      await page.close()
    }

    if (part === 'measure') {
      const page = await open('&view=life&measure=3')
      await page.waitForTimeout(12000)
      await shot(page, 'measure')
      results.push({ measure: await page.locator('.readout').textContent() })
      await page.close()
    }

    if (part === 'proof') {
      const page = await open('&view=life&prova=1', (page) => page.addInitScript(() => {
        // pictures are told that three times as much time went by
        const ask = requestAnimationFrame.bind(window)
        window.requestAnimationFrame = (then) => ask((now) => then(now * 3))
        const told = Object.assign(window as unknown as Told, { SEEN: {} })
        const look = () => {
          const group = told.LIFE?.(), pressed = document.querySelector('#panel [aria-pressed=true]')?.textContent
          if (group?.now && pressed) {
            const at = group.now.time - 6, name = `${group.start.members[0].id} ${pressed} ${group.start.alive ? 'alive' : 'still'}`, [first, last] = told.SEEN[name] ?? [at, at]
            told.SEEN[name] = [Math.min(first, at), Math.max(last, at)]
          }
          ask(look)
        }
        look()
      }))
      await shot(page, 'scene')
      for (let pair = 1; pair <= 8; pair++) {
        await page.getByText('Which looks like real people?').waitFor({ timeout: 90000 })
        const seen = await page.evaluate(() => { const told = window as unknown as Told, seen = told.SEEN; told.SEEN = {}; return seen }), rows = Object.entries(seen)
        holds(`pair ${pair}: both scenes from 0 to 15 s`, rows.length === 2 && new Set(rows.map(([scene]) => scene.split(' ').at(-1))).size === 2 && rows.every(([, [first, last]]) => first < 0.5 && last >= 14.9), Object.fromEntries(rows.map(([scene, at]) => [scene, at.map((v) => Number(v.toFixed(1)))])))
        if (pair === 1) await shot(page, 'question')
        await press(page, 'Number 1')
      }
      results.push({ proof: await page.locator('.readout').textContent() })
      await page.close()
    }
  } catch (error) {
    problems.push(String(error))
  }
  writeFileSync(`${out}/${name}.json`, JSON.stringify({ results, problems }, null, 1))
  console.log(`== ${name}`)
  for (const r of results) console.log(JSON.stringify(r))
  console.log(problems.length ? problems : 'no errors')
  if (problems.length) process.exitCode = 1
}
await browser.close()
await server.close()
