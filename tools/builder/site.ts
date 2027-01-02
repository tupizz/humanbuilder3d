/** node tools/builder/site.ts bars|stalled|signal|trip [dist]. Chromium on a phone-sized viewport. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename } from 'node:path'
import { chromium } from 'playwright'
import { FIRST } from '../../site/home/cast.ts'
import { serve } from '../../site/serve.ts'
import { fromLink } from '../../src/index.ts'

const mode = process.argv[2], viewport = { width: 390, height: 844 }, film = mode === 'trip'
const folder = process.argv[3] ?? 'dist'
const site = await serve(folder)
let blocked = false
// Send the real headers and half of one file. The worker can report bytes only once all lengths are known.
const slow = createServer((request, response) => {
  const bytes = readFileSync(folder + '/assets/' + basename(request.url!))
  response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': bytes.length, 'Access-Control-Allow-Origin': site.base })
  response.write(bytes.subarray(0, Math.floor(bytes.length / 2)))
  blocked = true
})
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1,
  ...(film && { recordVideo: { dir: 'out/raw', size: viewport } }) })
const observations: unknown[] = [], errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(150000)
mkdirSync('out/pr', { recursive: true })
const ready = () => page.locator('canvas[aria-busy=false]').waitFor()
const steps = () => page.evaluate<[number, string, number][]>('window.STEPS')
try {
  if (mode === 'bars') {
    for (const width of [320, 390]) for (const lang of ['en', 'pt']) {
      await page.setViewportSize({ width, height: 844 })
      await page.goto(site.base + '/demo?gl=1&lang=' + lang)
      await page.locator('main .name').waitFor()
      const label = await page.locator('main .name').evaluate((input) => {
        const field = input as HTMLInputElement, style = getComputedStyle(field)
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.font = style.font
        return { text: field.placeholder, fits: ctx.measureText(field.placeholder).width + 6 <= field.clientWidth }
      })
      assert.ok(label.fits, label.text)
      const nav = page.locator('nav')
      const scenes = nav.getByRole('link', { name: lang === 'pt' ? 'Cenas' : 'Scenes' })
      await scenes.waitFor({ timeout: 15000 })
      assert.equal(new URL((await scenes.getAttribute('href'))!, site.base).searchParams.get('view'), 'life')
      const rects = await nav.locator('a, button').evaluateAll((items) => items.map((node) => {
        const { left, right, height } = node.getBoundingClientRect()
        return { text: node.textContent, left, right, height }
      }))
      assert.equal(rects.length, 4)
      for (const [i, rect] of rects.entries()) {
        assert.ok(rect.left >= (rects[i - 1]?.right ?? 0) + 4 && rect.right <= width - 4 && rect.right - rect.left >= 44 && rect.height === 44, JSON.stringify(rects))
      }
      observations.push({ width, lang, rects, label })
      await page.screenshot({ path: `out/pr/bar-${width}-${lang}.png`, clip: { x: 0, y: 0, width, height: 105 } })
    }
    await ready()
    // the whole of a name can be read beside the buttons, up to the longest that a character may have
    for (const lang of ['pt', 'en']) {
      if (await page.locator('html').getAttribute('lang') !== (lang === 'pt' ? 'pt-BR' : 'en')) await page.locator('nav button').tap()
      for (const width of [320, 360, 390, 760, 1440]) for (const name of ['Ana', 'Maria Fernanda', 'Maria Aparecida dos Santos Albuquerque', 'Wilhelmina-Magdalena von Württemberg-Ott']) {
        await page.setViewportSize({ width, height: width > 700 ? 900 : 844 })
        await page.locator('.name').fill(name)
        await page.locator('.name').press('Enter')
        const seen = await page.locator('.name').evaluate((node) => {
          const field = node as HTMLTextAreaElement, bar = field.closest('.bar')!, { height, right } = field.getBoundingClientRect()
          const style = getComputedStyle(field), lines = Number(style.getPropertyValue('--lines')), size = parseFloat(style.fontSize), hidden = field.scrollHeight - field.clientHeight
          // the letters alone: with fewer lines than the field counts on, they would stand above the middle of the bar
          field.style.cssText += ';height: 0; min-height: 0; padding-block: 0'
          const written = Math.round(field.scrollHeight / (size * 1.2))
          for (const key of ['height', 'min-height', 'padding-block']) field.style.removeProperty(key)
          return { name: field.value, hidden, height, room: bar.querySelector('button')!.getBoundingClientRect().left - right, wide: bar.scrollWidth - bar.clientWidth, size, lines, written }
        })
        assert.ok(seen.name === name && seen.hidden <= 1 && seen.height === 44 && seen.room >= 0 && seen.wide <= 0 && seen.lines === seen.written, JSON.stringify({ width, lang, ...seen }))
        observations.push({ width, lang, ...seen })
        await page.screenshot({ path: `out/pr/name-${width}-${lang}-${name.length}.png`, clip: { x: 0, y: 0, width, height: 120 } })
      }
    }
    await page.setViewportSize(viewport)
    await page.locator('nav button').tap()
    await page.locator('.name').fill('Luz')
    await page.locator('.name').fill('Lua')
    await page.locator('nav .scenes').tap()
    await page.waitForURL((u) => u.searchParams.get('view') === 'life')
    const expected = fromLink(page.url())
    assert.equal(expected.name, 'Lua')
    await page.waitForFunction('window.SHOWN')
    await page.locator('#tabs button[aria-pressed=true]').filter({ hasText: 'Vida' }).waitFor()
    await page.getByRole('button', { name: 'Movimento', exact: true }).tap()
    await page.getByRole('button', { name: 'Subir', exact: true }).tap()
    await page.waitForFunction('window.STATS?.state === "up"')
    await page.screenshot({ path: 'out/pr/stairs.png' })
    await page.getByRole('link', { name: 'Construtor', exact: true }).tap()
    await ready()
    assert.equal(await page.locator('nav .scenes').textContent(), 'Cenas')
    assert.deepEqual(fromLink(page.url()), expected)
    const back = new URL(page.url()).searchParams
    assert.equal(back.get('lang'), 'pt')
    assert.equal(back.get('gl'), '1')
    for (const key of ['view', 'studio', 'do']) assert.ok(!back.has(key))
    observations.push('Vida > Movimento > Subir > Construtor')
  } else if (mode === 'stalled') {
    await new Promise<void>((done) => slow.listen(0, '127.0.0.1', done))
    const address = slow.address()
    assert.ok(address && typeof address === 'object')
    await page.context().route('**/head-2-*.bin*', (route) => route.continue({
      url: 'http://127.0.0.1:' + address.port + new URL(route.request().url()).pathname,
    }))
    await page.goto(site.base + '/demo?lang=pt&gl=1', { waitUntil: 'domcontentloaded' })
    await page.locator('#making .bones').waitFor()
    await page.waitForTimeout(13500)
    assert.ok(blocked)
    const progress = await steps()
    assert.ok(progress.some(([, , share]) => share > 0 && share < 1))
    const clip = await page.locator('#making .clip').evaluate((el) => {
      const figure = el.parentElement!.getBoundingClientRect()
      return (el.getBoundingClientRect().top - figure.top) / figure.height - Number(getComputedStyle(el).getPropertyValue('--top'))
    })
    assert.ok(clip < 0.001, 'portrait still clipped after twelve seconds')
    await page.screenshot({ path: 'out/pr/portrait.png' })
    const retry = page.getByRole('button', { name: 'Tentar de novo' })
    await retry.waitFor({ timeout: 65000 })
    const silence = await page.evaluate<number>('performance.now() - window.STEPS.at(-1)[0]')
    assert.ok(silence >= 59999 && silence < 65000)
    assert.match(await page.locator('#making .why').innerText(), /demorando/)
    await page.screenshot({ path: 'out/pr/stalled.png' })
    await page.context().unrouteAll()
    await retry.tap()
    await ready()
    observations.push({ blocked: 'head-2-*.bin', progress, silence, retry: 'rendered' })
  } else if (mode === 'signal') {
    await page.goto(site.base + '/demo?gl=1')
    await ready()
    // Hold the actual model requests until after the screenshot. The preview still draws.
    await page.evaluate(() => {
      const post = Worker.prototype.postMessage, held: (() => void)[] = []
      Worker.prototype.postMessage = function (...args: unknown[]) {
        held.push(() => Reflect.apply(post, this, args))
      }
      Object.assign(window, { resume() {
        Worker.prototype.postMessage = post
        for (const send of held) send()
        return held.length
      } })
    })
    const stage = page.locator('main .stage')
    await page.getByRole('button', { name: 'Randomize', exact: true }).tap()
    await page.locator('canvas[aria-busy=true]').waitFor()
    const delay = await stage.evaluate((el) => getComputedStyle(el, '::after').transitionDelay)
    assert.equal(delay, '0.3s')
    await page.waitForFunction((el) => getComputedStyle(el, '::after').opacity === '1', await stage.elementHandle())
    await page.screenshot({ path: 'out/pr/updating.png' })
    const held = await page.evaluate<number>('window.resume()')
    assert.ok(held > 0)
    await ready()
    assert.equal(await stage.evaluate((el) => getComputedStyle(el, '::after').opacity), '0')
    observations.push({ delay, held, resumed: true })
  } else if (film) {
    await page.goto(site.base + '/')
    await page.waitForFunction('window.SHOWN')
    const link = page.locator(`.acts .create.of-${FIRST.id}`), url = (await link.getAttribute('href'))!
    assert.deepEqual(fromLink(url), FIRST.character)
    await page.waitForTimeout(1300)
    await link.tap()
    await page.locator('#making .bones').waitFor({ timeout: 15000 })
    assert.equal(await page.locator('#making .clip').isVisible(), false)
    assert.equal(await page.locator('.loading').isVisible(), false)
    await page.locator('#making .line').waitFor()
    await page.screenshot({ path: 'out/pr/seeded.png' })
    await ready()
    const progress = await steps()
    assert.ok(new Set(progress.map(([, , share]) => share)).size >= 4)
    assert.equal(progress.at(-1)?.[2], 1)
    for (const [i, [, , share]] of progress.entries()) assert.ok(share >= (progress[i - 1]?.[2] ?? 0))
    await page.screenshot({ path: 'out/pr/arrived.png' })
    await page.waitForTimeout(2400)
    observations.push({ home: 'the button that creates a character', url, progress })
  } else throw new Error('Choose bars, stalled, signal or trip.')
  assert.deepEqual(errors, [])
  writeFileSync('out/pr/' + mode + '.json', JSON.stringify({ commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    chromium: browser.version(), command: 'node tools/builder/site.ts ' + mode, observations, errors }, null, 2) + '\n')
  console.log(mode, 'ok')
} finally {
  await page.close()
  if (film) await page.video()!.saveAs('out/raw/home.webm')
  await browser.close()
  slow.closeAllConnections()
  slow.close()
  site.close()
}
