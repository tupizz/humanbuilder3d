/**
 * Shows that nobody's shades jump when others get them: `node tools/feet/handover.ts <folder>`.
 * Twelve people stand in a ring and ten have shades. The camera cuts to the other side and stands still, and every picture from then on is kept.
 * What changes from one picture to the next is then the hand-over alone. Prints the largest change of any point, of 255, in each step and over all of them.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [out] = process.argv.slice(2), PICTURES = 18
mkdirSync(out, { recursive: true })
const server = await createServer({ cacheDir: 'out/.vite-ring', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 640 } })
  page.setDefaultTimeout(300_000)
  page.on('pageerror', (e) => console.log(String(e)))
  await page.goto(`${server.resolvedUrls!.local[0]}tools/feet/ring.html`)
  await page.waitForFunction('window.READY && window.RING')
  // who has shades is settled after 0.6 s of pictures, and a slow machine draws few of them
  await page.waitForFunction('window.RING.drawn() > 40')
  const pictures = await page.evaluate((n) => (window as any).RING.cut(170, n), PICTURES) as string[]
  pictures.forEach((data, i) => writeFileSync(`${out}/${String(i).padStart(2, '0')}.png`, Buffer.from(data.split(',')[1], 'base64')))
  const steps = await page.evaluate(async (all) => {
    const read = async (src: string) => { const image = new Image(); image.src = src; await image.decode(); const to = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!; to.drawImage(image, 0, 0); return to.getImageData(0, 0, image.width, image.height).data }
    const data = await Promise.all(all.map(read)), most = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d }
    return { each: data.slice(1).map((d, i) => most(d, data[i])), all: most(data[0], data.at(-1)!) }
  }, pictures)
  console.log(`largest change in each step: ${steps.each.join(' ')}; from the first to the last: ${steps.all}`)
} finally {
  await browser.close()
  await server.close()
}
