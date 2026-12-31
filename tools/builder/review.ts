/** node tools/builder/review.ts camera|loading|tablet|studio [dist]. Exercise the built page on a slow or interrupted connection and after real pointer input. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import { serve } from '../../site/serve.ts'
import { fromLink } from '../../src/index.ts'

const mode = process.argv[2], site = await serve(process.argv[3] ?? 'dist')
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const observations: unknown[] = [], errors: string[] = []
const phone = { width: 390, height: 844 }, desktop = { width: 1280, height: 800 }
// site/demo.ts writes the address up to 120 ms after a change, so nobody reads it sooner than that.
const ready = async (page: Page) => { await page.locator('canvas[aria-busy=false]').waitFor(); await page.waitForTimeout(200) }
const shot = async (page: Page, name: string) => {
  const image = await page.screenshot({ path: 'out/pr/' + name + '.png' })
  console.log(name)
  return image
}
const pose = (page: Page) => page.evaluate(() => {
  const { camera, controls } = (window as any).PERSONVIEW.stage
  const offset = camera.position.clone().sub(controls.target)
  return { distance: offset.length(), direction: offset.normalize().toArray() as number[], target: controls.target.toArray() as number[], aspect: camera.aspect }
})
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.0001, a + ' differs from ' + b)
const roll = async (page: Page) => {
  const box = (await page.locator('canvas').boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + box.height * 0.04, y + box.height * 0.025, { steps: 3 })
  await page.mouse.up()
  await page.mouse.wheel(0, 185)
  // Drain the remaining inertia before comparing stationary camera positions, even with software rendering.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => {
    for (let i = 0; i < 220; i++) (window as any).PERSONVIEW.stage.controls.update()
    resolve()
  })))
}
async function camera(page: Page, width: number) {
  await page.goto(site.base + '/demo?s=7&view=clothes&lang=en')
  await ready(page)
  const initial = await pose(page)
  await roll(page)
  const before = await pose(page), pictures = [await shot(page, 'angle-' + width)]
  assert.ok(Math.abs(before.distance - initial.distance) > 0.05)
  assert.ok(Math.abs(before.direction[1] - initial.direction[1]) > 0.02)
  await button(page, 'Top #336b65').click()
  await ready(page)
  const colour = await pose(page)
  const old = fromLink(page.url())
  assert.equal(old.clothes.top.color, '#336b65')
  pictures.push(await shot(page, 'colour-' + width))
  near(before.distance, colour.distance)
  await button(page, 'Body').click()
  await page.getByRole('slider', { name: 'Height', exact: true }).fill('1.94')
  await ready(page)
  const taller = await pose(page), now = fromLink(page.url())
  observations.push({ width, initial, before, colour, taller, was: old.person.height, now: now.person.height })
  assert.equal(now.person.height, 1.94)
  for (const [i, angle] of before.direction.entries()) {
    near(colour.direction[i], angle)
    near(taller.direction[i], angle)
  }
  near(taller.distance / before.distance, now.person.height / old.person.height)
  pictures.push(await shot(page, 'height-' + width))
  await roll(page)
  await page.keyboard.press('Control+z')
  await ready(page)
  assert.deepEqual(fromLink(page.url()), old)
  await button(page, 'Undo').click()
  await ready(page)
  assert.ok(await button(page, 'Undo').isDisabled())
  await page.keyboard.press('Meta+Shift+z')
  await ready(page)
  assert.deepEqual(fromLink(page.url()), old)
  await button(page, 'Hair').click()
  await ready(page)
  const canvas = await page.locator('canvas').elementHandle()
  await page.locator('nav button').click()
  assert.equal(await button(page, 'Cabelo').getAttribute('aria-pressed'), 'true')
  assert.ok(await button(page, 'Desfazer').isEnabled())
  assert.ok(await canvas!.evaluate((el) => el.isConnected))
  await shot(page, 'language-' + width)
  await button(page, 'Desfazer').click()
  await ready(page)
  assert.notEqual(fromLink(page.url()).clothes.top.color, '#336b65')
  const sheet = await browser.newPage({ viewport: { width: width * 3, height: page.viewportSize()!.height } })
  await sheet.setContent('<style>body{display:flex;margin:0}</style>' + pictures.map((pic) => '<img src="data:image/png;base64,' + pic.toString('base64') + '">').join(''))
  await shot(sheet, 'camera-' + width)
  await sheet.close()
}
async function loading(page: Page, width: number) {
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const path = '**/assets/figure-*.js'
  await page.route(path, async (route) => { await gate; await route.abort() }, { times: 1 })
  const held = page.waitForRequest(path)
  await page.goto(site.base + '/demo?lang=pt', { waitUntil: 'domcontentloaded' })
  await held
  try {
    await page.locator('main #making .bones').waitFor({ timeout: 4000 })
    await page.locator('main .tabs').waitFor({ timeout: 4000 })
    const cover = await page.locator('#making').elementHandle()
    await shot(page, 'early-' + width)
    await page.locator('nav button').click()
    assert.ok(await cover!.evaluate((el) => el.isConnected))
    await page.waitForTimeout(900)
    await shot(page, 'slow-' + width)
  } finally { release() }
  const retry = page.locator('#making .failed button')
  await retry.waitFor({ timeout: 5000 })
  assert.equal(await retry.innerText(), 'Try again')
  await shot(page, 'blocked-' + width)
  await Promise.all([page.waitForEvent('domcontentloaded'), retry.click()])
  await ready(page)
  observations.push({ width, path, result: 'cover visible during delay, retry after abort reloads a working editor' })
}
async function rotate(page: Page) {
  await page.goto(site.base + '/demo?view=face&s=4')
  await ready(page)
  for (const part of ['Face', 'Hair']) {
    await button(page, part).click()
    await ready(page)
    for (const viewport of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
      await page.setViewportSize(viewport)
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))))
      const canvas = (await page.locator('canvas').boundingBox())!, camera = await pose(page)
      near(camera.aspect, canvas.width / canvas.height)
      observations.push({ part, viewport, canvas, camera })
      await shot(page, 'tablet-' + part.toLowerCase() + '-' + viewport.width)
    }
  }
}
mkdirSync('out/pr', { recursive: true })
try {
  for (const viewport of ['camera', 'loading'].includes(mode) ? [phone, desktop] : [phone]) {
    const page = await browser.newPage({ viewport, isMobile: viewport === phone, hasTouch: viewport === phone })
    page.setDefaultTimeout(150000)
    page.on('pageerror', (e) => errors.push(e.message))
    if (mode === 'camera') await camera(page, viewport.width)
    else if (mode === 'loading') await loading(page, viewport.width)
    else if (mode === 'tablet') await rotate(page)
    else {
      assert.equal(mode, 'studio')
      await page.goto(site.base + '/demo?studio=1&view=face&s=4&gl=1')
      await page.waitForFunction("window.SHOWN && !document.querySelector('#making')")
      const backend = await page.evaluate("!!window.FACE.stage.renderer.backend.isWebGLBackend")
      assert.ok(backend)
      // An opaque bottom sheet could hide the top of a WebGL canvas in Chromium.
      // Compare the displayed forehead with the same frozen frame from the drawing buffer.
      const frame = await page.evaluate(() => {
        const { renderer, scene, camera } = (window as any).FACE.stage
        renderer.setAnimationLoop(null)
        renderer.render(scene, camera)
        return renderer.domElement.toDataURL() as string
      })
      const screen = await shot(page, 'studio-gl')
      const comparison = await page.evaluate(async (sources) => {
        const rows = [220, 260, 283, 284, 285, 330]
        const samples = await Promise.all(sources.map(async (src) => {
          const image = new Image()
          image.src = src
          await image.decode()
          const c = document.createElement('canvas')
          c.width = innerWidth
          c.height = innerHeight
          const ctx = c.getContext('2d')!
          ctx.drawImage(image, 0, 0, c.width, c.height)
          return rows.map((y) => ctx.getImageData(195, y, 1, 1).data[0])
        }))
        return { rows, canvas: samples[0], screen: samples[1] }
      }, [frame, 'data:image/png;base64,' + screen.toString('base64')])
      observations.push({ viewport, backend: 'WebGL 2', path: new URL(page.url()).search, comparison })
      assert.ok(comparison.canvas.every((value, i) => Math.abs(value - comparison.screen[i]) <= 3), JSON.stringify(comparison))
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  writeFileSync('out/pr/review-' + mode + '.json', JSON.stringify({ commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), mode, engine: browser.version(), observations, errors }, null, 2))
  await browser.close()
  site.close()
}
