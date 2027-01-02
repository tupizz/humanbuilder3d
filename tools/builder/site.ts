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
    // The whole of a name can be read beside the buttons. What three lines of the smallest letters do not hold ends in three dots.
    const field = page.locator('.name'), usual = ['Ana', 'Maria Fernanda', 'Maria Aparecida', 'Maria Aparecida dos Santos Albuquerque', 'Wilhelmina-Magdalena von Württemberg-Ott'], most = ['Maria Aparecida dos Santos Albuquerque Z', 'W'.repeat(40), '山田花子'.repeat(9) + '山田', '😀'.repeat(40)]
    /** The first and the last row with light letters in it, in a picture of the field. */
    const ink = async () => page.evaluate(async (data) => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob()), c = new OffscreenCanvas(image.width, image.height).getContext('2d')!
      c.drawImage(image, 0, 0)
      const { data: p, width } = c.getImageData(0, 0, image.width, image.height), rows: number[] = []
      // the outline of whoever is in the field stands at its edges and is round at the corners
      for (let y = 4; y < image.height - 4; y++) for (let x = 14, n = 0; x < width - 14; x++) if (p[(y * width + x) * 4 + 1] > 190 && ++n > 2) { rows.push(y); break }
      return [rows[0], rows.at(-1)!]
    }, (await field.screenshot({ caret: 'hide' })).toString('base64'))
    for (const lang of ['pt', 'en']) {
      if (await page.locator('html').getAttribute('lang') !== (lang === 'pt' ? 'pt-BR' : 'en')) await page.locator('nav button').tap()
      for (const width of [285, 320, 360, 390, 700, 760, 1440]) for (const name of [...usual, ...most]) {
        await page.setViewportSize({ width: Math.max(320, width), height: width > 600 ? 900 : 844 })
        // the site is never as narrow as the builder can be in somebody's own page
        await field.evaluate((node, width) => { (node.getRootNode() as ShadowRoot).host.parentElement!.style.width = width < 320 ? width + 'px' : '' }, width)
        await field.fill(name)
        await field.press('Enter')
        const seen = await field.evaluate((node) => {
          const field = node as HTMLInputElement, bar = field.closest('.bar')!, { height, right, top } = field.getBoundingClientRect(), lines = !!field.closest('.lines'), text = field.parentElement!.querySelector<HTMLElement>('.whole span')!, style = getComputedStyle(lines ? text : field), box = text.getBoundingClientRect()
          return {
            name: field.value, builder: (field.getRootNode() as ShadowRoot).host.clientWidth, lines: lines ? Math.round(box.height / parseFloat(style.lineHeight)) : 1, size: parseFloat(style.fontSize), height,
            cut: lines ? text.scrollHeight > text.clientHeight + 1 : field.scrollWidth > field.clientWidth, dots: lines ? style.webkitLineClamp !== 'none' : style.textOverflow === 'ellipsis',
            middle: lines ? Math.abs((box.top + box.bottom) / 2 - top - height / 2) : 0, room: bar.querySelector('button')!.getBoundingClientRect().left - right, wide: bar.scrollWidth - bar.clientWidth,
          }
        })
        assert.ok(seen.name === name && seen.builder === width && (seen.cut ? seen.dots && (most.includes(name) || (name.length > 30 && (width === 285 || width === 700))) && seen.lines === 3 && seen.size === 11 : true) && seen.middle <= 1 && seen.height === 44 && seen.room >= 0 && seen.wide <= 0, JSON.stringify({ width, lang, ...seen }))
        // a name of one line stays where it is under the finger, and grows to 16 px if it was smaller
        if (seen.lines === 1) {
          const before = await ink()
          // three taps in the same place within half a second take the whole text
          await page.waitForTimeout(600)
          await field.tap()
          const after = await ink()
          assert.ok(before.every((y, i) => Math.abs(y - after[i]) <= (seen.size < 16 ? 2 : 1)), JSON.stringify({ width, lang, name, before, after }))
          await field.press('Enter')
        }
        observations.push({ width, lang, ...seen })
        if (lang === 'pt') await page.screenshot({ path: `out/pr/name-${width}-${[...usual, ...most].indexOf(name)}.png`, clip: { x: 0, y: 0, width, height: 120 } })
      }
    }
    // the keyboard takes the whole name, and a finger one place of it
    await page.setViewportSize(viewport)
    await field.fill('Ana Lima')
    await field.press('Enter')
    await page.locator('nav button').focus()
    await page.keyboard.press('Tab')
    await page.keyboard.type('Bia')
    assert.equal(await field.inputValue(), 'Bia')
    await page.waitForTimeout(600)
    await field.fill('Ana Lima')
    await field.press('Enter')
    await field.tap({ position: { x: 20, y: 22 } })
    assert.ok(await field.evaluate((node) => (node as HTMLInputElement).selectionStart === (node as HTMLInputElement).selectionEnd), 'a tap took the whole name')
    // what was copied with breaks is one line, and whoever writes stays where they were
    const paste = async (text: string, at: number) => field.evaluate((node, [text, at]) => {
      const field = node as HTMLInputElement, data = new DataTransfer()
      data.setData('text/plain', text as string)
      field.focus()
      field.setSelectionRange(at as number, at as number)
      // a made event pastes nothing by itself, so a text that is left to the browser changes nothing here
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
      return [field.value, field.selectionStart]
    }, [text, at] as const)
    await field.fill('')
    assert.deepEqual(await paste('Ana\n', 0), ['Ana', 3])
    await field.fill('Ana Lima')
    assert.deepEqual(await paste('\r\nMaria\r\nde\n', 4), ['Ana Maria deLima', 12])
    await field.press('Enter')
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
