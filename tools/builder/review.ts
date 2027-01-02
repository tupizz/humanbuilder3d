/** node tools/builder/review.ts camera|loading|tablet|studio [dist]. Exercise the built page on a slow or interrupted connection and after real pointer input. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import type { LOD, SkinnedMesh } from 'three/webgpu'
import type { Studio } from '../../src/three/index.ts'
import type { OnStage } from '../../src/viewer/person/figure.ts'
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
// Run the built preview at 60 Hz. Keep the studio loop, worker, pose, controls and projection.
// Skip GPU rasterization between pictures and measure the vertices before they are clipped.
async function movements(page: Page) {
  const sizes = [{ width: 760, height: 900 }, { width: 820, height: 1180 }, { width: 1024, height: 1366 }, phone, desktop]
  await page.goto(site.base + '/demo?view=move&do=stand&s=7&lang=en')
  await ready(page)
  for (const name of ['Wave', 'Talk', 'Crouch', 'Stand']) {
    await button(page, name).click()
    await ready(page)
  }
  await page.evaluate(async () => {
    const w = window as any, { renderer } = w.PERSONVIEW.stage
    w.drawFrame = renderer.getAnimationLoop()
    await renderer.setAnimationLoop(null)
    w.drawTime = performance.now()
    w.drawFrame(w.drawTime)
  })
  for (const viewport of sizes) {
    await page.setViewportSize(viewport)
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    console.log('Turning through all moves', viewport)
    const report = await page.evaluate(() => {
      const w = window as any, { camera, renderer, scene, controls } = w.PERSONVIEW.stage as Studio
      const { level, body } = (w.ONSTAGE as OnStage)[7], canvas = renderer.domElement as HTMLCanvasElement
      const panel = (canvas.getRootNode() as ShadowRoot).querySelector('.panel')!
      const tap = (name: string) => panel.querySelector<HTMLButtonElement>('[aria-label="' + name + '"]')!.click()
      const set = (value: number) => {
        const input = panel.querySelector('input')!
        input.valueAsNumber = value
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const draw = renderer.render, watch = body.object.getObjectByName('watch') as LOD
      const width = canvas.clientWidth, height = canvas.clientHeight
      const point = camera.position.clone(), extra = point.clone(), up = point.clone().set(0, 1, 0)
      const meshes: SkinnedMesh[] = []
      body.object.traverseVisible(o => { if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh) })
      // They share one skeleton with identity bind matrices. Project each bone once,
      // then blend its clip coordinates with the same attributes as the vertex shader.
      const skeleton = body.mesh.skeleton, view = camera.projectionMatrix.clone()
      const bones = skeleton.bones.map(() => view.clone())
      const parts = meshes.map(mesh => {
        const { position, liveOffset, skinIndex, skinWeight } = mesh.geometry.attributes
        if (mesh.skeleton !== skeleton || !mesh.bindMatrix.equals(view.clone().identity())) throw Error('Unexpected bind space')
        const weights = new Float32Array(4 * position.count)
        for (let i = 0; i < position.count; i++) for (let k = 0; k < 4; k++) weights[4 * i + k] = skinWeight.getComponent(i, k)
        return { mesh, position, liveOffset, weights, indices: skinIndex.array }
      })
      let clock = w.drawTime, count = 0, clearance = Infinity, worst = '', scale = 0, shift = 0, light = 0
      const advance = () => w.drawFrame(clock += 1000 / 60)
      const now = performance.now.bind(performance)
      performance.now = () => clock
      const center = () => point.set(0, 0.535 * w.ONSTAGE[7].built.person.height, 0).project(camera)
      function frame(name: string, i: number, spin: number) {
        camera.position.sub(controls.target).applyAxisAngle(up, spin).add(controls.target)
        controls.update()
        camera.updateMatrixWorld()
        const { x, y } = center(), distance = controls.getDistance()
        advance()
        scene.updateMatrixWorld()
        camera.updateMatrixWorld()
        watch.update(camera)
        const here = center()
        scale = Math.max(scale, Math.abs(distance / controls.getDistance() - 1))
        shift = Math.max(shift, Math.hypot((here.x - x) * width / 2, (here.y - y) * height / 2))
        view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        bones.forEach((m, i) => m.multiplyMatrices(view, skeleton.bones[i].matrixWorld).multiply(skeleton.boneInverses[i]))
        for (const { position, liveOffset, indices, weights, mesh } of parts) {
          let left = 1, top = 1
          for (let j = 0; j < position.count; j++) {
            point.fromBufferAttribute(position, j)
            if (liveOffset) point.add(extra.fromBufferAttribute(liveOffset, j))
            const { x, y, z } = point
            let u = 0, v = 0, depth = 0
            for (let k = 4 * j; k < 4 * j + 4; k++) {
              const weight = weights[k]
              if (!weight) continue
              const m = bones[indices[k]].elements
              u += weight * (x * m[0] + y * m[4] + z * m[8] + m[12])
              v += weight * (x * m[1] + y * m[5] + z * m[9] + m[13])
              depth += weight * (x * m[3] + y * m[7] + z * m[11] + m[15])
            }
            left = Math.min(left, 1 - Math.abs(u) / depth)
            top = Math.min(top, 1 - Math.abs(v) / depth)
          }
          const edge = Math.min(left * width / 2, top * height / 2)
          if (edge < clearance) worst = name + ' ' + i + ' ' + (mesh.name || mesh.id)
          clearance = Math.min(clearance, edge)
        }
        count++
      }
      const run = (name: string, n: number, turn = true) => {
        for (let i = 0; i < n; i++) frame(name, i, turn ? 2 * Math.PI / n : 0)
      }
      renderer.render = () => {}
      try {
        for (let i = 0; i < 250; i++) advance()
        const start = controls.getDistance(), target = controls.target.clone()
        // Turn within the light's slack. A new look would snap the light to the camera.
        camera.position.sub(target).applyAxisAngle(up, scene.environmentRotation.y + 0.4 - controls.getAzimuthalAngle()).add(target)
        controls.update()
        const angle = scene.environmentRotation.y
        tap('Wave')
        run('Wave', 60, false)
        light = Math.abs(scene.environmentRotation.y - angle)
        run('Wave', 500)
        const small = level.now
        tap('Stand')
        run('Back', 225)
        const back = level.now
        tap('Walk')
        set(2.5)
        run('Fast walk', 300)
        tap('Stand')
        run('Walk to stand', 210)
        tap('Wave')
        set(0)
        run('Small wave', 70)
        set(1)
        run('Wide wave', 500)
        tap('Stand')
        run('Wave to stand', 210)
        for (const [name, frames] of [['Wave', 52], ['Talk', 840], ['Run', 555]] as const) {
          for (const next of ['Stand', 'Walk', 'Crouch']) {
            tap(name)
            if (name === 'Run') set(7)
            run(name, name === 'Talk' && next !== 'Stand' ? 130 : frames)
            tap(next)
            run(name + ' to ' + next, 250)
            if (next !== 'Stand') { tap('Stand'); run(next + ' to stand', 210) }
          }
        }
        tap('Talk')
        run('Talk', 2400)
        tap('Run')
        set(7)
        run('Run', 600)
        set(0.8)
        run('Slow down', 540)
        tap('Wave')
        run('Quick wave', 5)
        tap('Talk')
        run('Quick talk', 12)
        tap('Stand')
        run('Rest', 300)
        const distance = controls.getDistance(), drift = target.distanceTo(controls.target)
        return { width, height, count, clearance, worst, scale, shift, light, start, distance, drift, small, back, meshes: meshes.length }
      } finally {
        performance.now = now
        w.drawTime = clock
        renderer.render = draw
        draw.call(renderer, scene, camera)
      }
    })
    observations.push({ viewport, report })
    console.log(viewport, report)
    assert.ok(report.count && report.meshes && report.clearance >= 0, JSON.stringify(report))
    // The camera's travel grows with the canvas above 1000 px. See TRAVEL in src/builder/framing.ts.
    assert.ok(report.scale <= 0.05 && report.shift <= 0.005 * Math.max(1000, report.height))
    near(report.light, 0)
    near(report.start, report.distance)
    near(report.drift, 0)
    if (viewport.width === 760) {
      assert.equal(report.small, 1)
      assert.equal(report.back, 0)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const changes = await page.evaluate(() => {
        const w = window as any, { controls, renderer } = w.PERSONVIEW.stage as Studio
        const root = renderer.domElement.getRootNode() as ShadowRoot
        const click = (label: string) => root.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]')!.click()
        const draw = renderer.render
        renderer.render = () => {}
        const step = (n: number) => {
          while (n--) w.drawFrame(w.drawTime += 1000 / 60)
          return controls.getDistance()
        }
        try {
          click('Wave')
          const first = step(1), last = step(80)
          click('Stand')
          step(240)
          return { first, last }
        } finally { renderer.render = draw }
      })
      near(changes.first, changes.last)
      assert.ok(changes.first > report.start * 1.1)
      await page.emulateMedia({ reducedMotion: 'no-preference' })
    }
  }
  const standing = await pose(page)
  // The visitor zooms in mid-transition and changes their mind twice.
  await button(page, 'Wave').evaluate(b => (b as HTMLElement).click())
  const steps = (n: number) => page.evaluate(n => {
    const w = window as any, { renderer } = w.PERSONVIEW.stage, draw = renderer.render
    renderer.render = () => {}
    try { while (n--) w.drawFrame(w.drawTime += 1000 / 60) } finally { renderer.render = draw }
  }, n)
  await steps(6)
  const at = await pose(page)
  await page.locator('canvas').hover()
  await page.mouse.wheel(0, -150)
  await page.waitForFunction(d => (window as any).PERSONVIEW.stage.controls.getDistance() < d, at.distance)
  const zoom = (await pose(page)).distance / at.distance
  await button(page, 'Talk').evaluate(b => (b as HTMLElement).click())
  await steps(5)
  await button(page, 'Stand').evaluate(b => (b as HTMLElement).click())
  await steps(240)
  near((await pose(page)).distance, zoom * standing.distance)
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
  if (mode === 'camera') {
    const page = await browser.newPage({ viewport: { width: 760, height: 900 }, deviceScaleFactor: 1 })
    page.setDefaultTimeout(150000)
    page.on('pageerror', e => errors.push(e.message))
    await movements(page)
    await page.close()
  }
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
