/**
 * node tools/first.ts : draws src/viewer/shell/first.webp again, the picture of the first person that the page shows while it loads.
 * Needed whenever that person looks different: seed, light, skin, hair, clothes or the way of standing.
 */
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
try {
  // a phone, where tabs and sheet leave this much free: the camera stands as far away as it will on the page, and only the shape of #poster is kept
  const FREE = { x: 0, y: 58, width: 457, height: 508 }, SHEET = 290
  const page = await browser.newPage({ viewport: { width: FREE.width, height: FREE.y + FREE.height + SHEET }, deviceScaleFactor: 2 })
  await page.goto(`${server.resolvedUrls!.local[0]}demo?view=person&t=0&ui=0`)
  await page.waitForFunction('window.PERSON', undefined, { timeout: 60000 })
  await page.evaluate(`PERSONVIEW.stage.cover(${SHEET}, ${FREE.y})`)
  const on = async (level: number) => {
    await page.evaluate(`{ const { scene } = PERSONVIEW.stage; scene.backgroundNode = null; scene.background = scene.children.find((o) => o.isLight).color.clone().setScalar(${level}) }`)
    // a slow graphics card is seconds behind the frames it is sent
    await page.evaluate(async () => {
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame)
      await (window as any).PERSONVIEW.stage.renderer.backend.device.queue.onSubmittedWorkDone()
    })
    await page.waitForTimeout(700)
    return (await page.screenshot({ clip: FREE })).toString('base64')
  }
  const dark = await on(0), light = await on(0.25)
  // what differs between the two grounds is ground
  const data = await page.evaluate(async ([a, b]) => {
    const read = async (png: string) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), canvas = new OffscreenCanvas(image.width, image.height), to = canvas.getContext('2d')!
      to.drawImage(image, 0, 0)
      return to.getImageData(0, 0, image.width, image.height)
    }
    const [low, high] = [await read(a), await read(b)], out = new ImageData(low.width, low.height), full = high.data[0] - low.data[0]
    for (let i = 0; i < out.data.length; i += 4) {
      const share = [0, 1, 2].reduce((sum, k) => sum + high.data[i + k] - low.data[i + k], 0) / 3 / full, alpha = Math.min(1, Math.max(0, 1 - share))
      for (let k = 0; k < 3; k++) out.data[i + k] = alpha ? low.data[i + k] / alpha : 0
      out.data[i + 3] = alpha * 255
    }
    const canvas = document.createElement('canvas')
    canvas.width = out.width
    canvas.height = out.height
    canvas.getContext('2d')!.putImageData(out, 0, 0)
    return canvas.toDataURL('image/webp', 0.86).split(',')[1]
  }, [dark, light])
  writeFileSync('src/viewer/shell/first.webp', Buffer.from(data, 'base64'))
  console.log('first.webp', Math.round((data.length * 3) / 4 / 1024), 'kB')
} finally {
  await browser.close()
  await server.close()
}
