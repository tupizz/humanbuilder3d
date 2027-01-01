/**
 * node site/look.ts <folder> [pages|making|visit ...] : photographs the site built in dist, or in the folder DIST, as a visitor meets it, on a phone and on a desk, and films the start.
 * `making` films the loading, first as this computer is and then four times slower; `visit` films somebody who changes the person and copies the code.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { loadavg } from 'node:os'
import { join } from 'node:path'
import { chromium, type BrowserContextOptions, type Page } from 'playwright'
import { serve } from './serve.ts'

const [to = 'out/site', ...wanted] = process.argv.slice(2), wants = (name: string) => !wanted.length || wanted.includes(name)
mkdirSync(to, { recursive: true })
const server = await serve(process.env.DIST ?? join(import.meta.dirname, '../dist')), { base } = server
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, DESK: BrowserContextOptions = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }
const problems: string[] = []
const listen = (page: Page, where: string) => {
  page.on('pageerror', (e) => problems.push(`${where}: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && problems.push(`${where}: ${m.text()}`))
  page.on('response', (r) => r.status() >= 400 && problems.push(`${where}: ${r.status()} ${r.url().replace(base, '')}`))
}
const ready = (page: Page) => page.waitForFunction('window.SHOWN', undefined, { timeout: Number(process.env.WAIT ?? 150) * 1000 }).catch(async (e) => { throw new Error(`${e.message.split('\n')[0]} steps: ${await page.evaluate('JSON.stringify(window.STEPS ?? null)')}`) })

const PAGES: [name: string, path: string, scene?: boolean][] = [['start', '/', true], ['start-pt', '/pt', true], ['docs', '/docs/install'], ['docs-pt', '/pt/docs/install'], ['docs-api', '/docs/parameters'], ['examples', '/examples'], ['demo', '/demo', true], ['licenses', '/licenses']]
const only = (process.env.PAGES ?? '').split(',').filter(Boolean)
try {
  if (wants('pages')) for (const [size, options] of [['phone', PHONE], ['desk', DESK]] as const) {
    const context = await browser.newContext(options)
    for (const [name, path, scene] of PAGES) if (!only.length || only.includes(name)) {
      const page = await context.newPage()
      listen(page, `${name} ${size}`)
      await page.goto(base + path)
      if (scene) await ready(page).catch((e) => problems.push(`${name} ${size}: ${e.message}`))
      await page.waitForTimeout(scene ? 1200 : 200)
      await page.screenshot({ path: join(to, `${name}-${size}.png`) })
      // pictures further down come when somebody gets there
      await page.evaluate(`Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}) }))`)
      if (name !== 'demo') await page.screenshot({ path: join(to, `${name}-${size}-whole.png`), fullPage: true })
      if (name === 'docs') for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme })
        await page.screenshot({ path: join(to, `${name}-${theme}-${size}.png`) })
      }
      // the eyes over some seconds: a blink is in one of these at most
      if (name === 'demo') for (let i = 0; i < 6; i++) {
        await page.screenshot({ path: join(to, `eyes-${size}-${i}.png`) })
        await page.waitForTimeout(500)
      }
      const wide = await page.evaluate('document.documentElement.scrollWidth - innerWidth')
      if (Number(wide) > 0) problems.push(`${name} ${size}: ${wide} px wider than the screen`)
      await page.close()
    }
    await context.close()
  }
  const film = async (name: string, address: string, slow: number, act: (page: Page) => Promise<void>, size = PHONE) => {
    const context = await browser.newContext(size), page = await context.newPage(), dir = join(to, `${name}.frames`)
    listen(page, name)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    const cdp = await context.newCDPSession(page), shots: { file: string; at: number }[] = []
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = `${String(shots.length).padStart(5, '0')}.jpg`
      writeFileSync(join(dir, file), Buffer.from(data, 'base64'))
      shots.push({ file, at: metadata.timestamp! })
      void cdp.send('Page.screencastFrameAck', { sessionId })
    })
    if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1440, maxHeight: 1688 })
    await page.goto(base + address)
    await ready(page)
    console.log(name, 'load', loadavg()[0].toFixed(0), 'ready after', Math.round(await page.evaluate<number>('window.SHOWN')), 'ms', await page.evaluate('JSON.stringify(window.STEPS)'))
    await act(page)
    await cdp.send('Page.stopScreencast')
    const list = shots.map(({ file, at }, i) => `file '${file}'\nduration ${((shots[i + 1]?.at ?? at + 0.5) - at).toFixed(4)}`).join('\n')
    writeFileSync(join(dir, 'list.txt'), list)
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'fps=60,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(to, `${name}.mp4`)])
    const steps = shots.slice(1).map((s, i) => (s.at - shots[i].at) * 1000).sort((a, b) => b - a)
    console.log(name, shots.length, 'pictures; longest gaps', steps.slice(0, 5).map(Math.round).join(', '), 'ms')
    rmSync(dir, { recursive: true })
    await context.close()
  }
  // until they have blinked, some seconds after they came
  if (wants('making')) for (const slow of (process.env.SLOW ?? '1,4').split(',').map(Number)) await film(`making${slow > 1 ? '-slow' : ''}`, '/', slow, (page) => page.waitForTimeout(6000))
  if (wants('making')) await film('making-desk', '/', 1, (page) => page.waitForTimeout(6000), DESK)
  if (wants('visit')) await film('visit', '/', 1, async (page) => {
    await page.waitForTimeout(700)
    const shown = () => page.evaluate<string>(`document.querySelector('.stage canvas').dataset.shown`)
    /** Waits until the body on the screen is another one, and says how long it took. */
    const until = async (what: string, test: string) => {
      const from = Date.now()
      await page.waitForFunction(`(() => { const [seed, kg] = document.querySelector('.stage canvas').dataset.shown.split(' ').map(Number); ${test} })()`, undefined, { timeout: 60_000 })
      console.log('visit', what, Date.now() - from, 'ms', await shown())
    }
    for (const time of ['first', 'second']) {
      const [seed] = (await shown()).split(' ')
      await page.tap('.cast label:has(:checked) + label')
      await until(`${time} other person after`, `return seed !== ${seed}`)
      await page.waitForTimeout(1500)
    }
    // a finger on the weight, from where it is to heavy and back to light
    const drag = async (from: number, to: number) => {
      for (let i = 1; i <= 24; i++) {
        await page.evaluate(`{ const w = document.querySelector('#weight'); w.value = Number(w.min) + (w.max - w.min) * ${from + ((to - from) * i) / 24}; w.dispatchEvent(new Event('input')) }`)
        await page.waitForTimeout(90)
      }
      await until('weight followed after', `return kg === Number(document.querySelector('#weight').value)`)
      await page.waitForTimeout(900)
    }
    await drag(0.35, 0.95)
    await drag(0.95, 0.1)
    await page.tap('#walk')
    await page.waitForTimeout(1800)
    await page.locator('#made').scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)
    await page.tap('#made .copy')
    await page.waitForTimeout(1200)
  })
} finally {
  await browser.close()
  server.close()
}
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join('\n')}` : 'no problems')
