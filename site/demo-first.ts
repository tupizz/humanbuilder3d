/** node site/demo-first.ts draws the loading portrait in the builder's camera, with the aspect ratio of the lines from site/media.ts demo. */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { Figure } from './bones.ts'

const { width, height } = JSON.parse(readFileSync('site/demo-figure.json', 'utf8')) as Figure
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width, height: height + 500 }, deviceScaleFactor: 2 })
  await page.addInitScript(() => {
    const next = requestAnimationFrame.bind(window)
    let now = 0
    window.requestAnimationFrame = (draw) => next((real) => {
      if (!('SHOWN' in window)) now = real
      draw(now)
    })
  })
  await page.goto(new URL('/demo', server.resolvedUrls!.local[0]).href)
  await page.waitForFunction('window.PERSON', undefined, { timeout: 150_000 })
  const canvas = page.locator('canvas')
  const before = (await canvas.boundingBox())!
  await page.setViewportSize({ width, height: Math.round(page.viewportSize()!.height + height - before.height) })
  await page.waitForFunction('window.SHOWN && !document.querySelector("#making")')
  const clip = (await canvas.boundingBox())!
  if (clip.height !== height || clip.width !== width) throw new Error('The preview does not fit the lines of the wait.')
  const on = async (level: number) => {
    await page.evaluate(`{ const { scene } = PERSONVIEW.stage; scene.backgroundNode = null; scene.background = scene.children.find((o) => o.isLight).color.clone().setScalar(${level}) }`)
    await page.evaluate(async () => {
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame)
      await (window as any).PERSONVIEW.stage.renderer.backend.device?.queue.onSubmittedWorkDone()
    })
    return (await page.screenshot({ clip })).toString('base64')
  }
  // Only the ground changes between these pictures. Its share gives the transparency.
  const dark = await on(0), light = await on(0.25)
  const data = await page.evaluate(async ([a, b]) => {
    const read = async (png: string) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
      const to = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })!
      to.drawImage(image, 0, 0)
      return to.getImageData(0, 0, image.width, image.height)
    }
    const [low, high] = [await read(a), await read(b)], full = high.data[0] - low.data[0]
    if (full < 10) throw new Error('The two backgrounds did not reach the screen.')
    for (let i = 0; i < low.data.length; i += 4) {
      const share = [0, 1, 2].reduce((sum, k) => sum + high.data[i + k] - low.data[i + k], 0) / 3 / full
      let alpha = Math.min(1, Math.max(0, 1 - share))
      // A trace of ground left everywhere would make the file eight times larger.
      if (alpha < 4 / 255) alpha = 0
      for (let k = 0; k < 3; k++) low.data[i + k] = alpha ? low.data[i + k] / alpha : 0
      low.data[i + 3] = alpha * 255
    }
    const canvas = document.createElement('canvas')
    canvas.width = low.width
    canvas.height = low.height
    canvas.getContext('2d')!.putImageData(low, 0, 0)
    return canvas.toDataURL('image/webp', 0.86).split(',')[1]
  }, [dark, light])
  writeFileSync('site/demo-first.webp', Buffer.from(data, 'base64'))
} finally {
  await browser.close()
  await server.close()
}
