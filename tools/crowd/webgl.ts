/**
 * The package of a street in a browser, in WebGL 2, from a folder of pack.ts inside this repository:
 *   node tools/crowd/webgl.ts check <package>                               draw calls, and every point as the chip sees it against src/crowd/format.ts
 *   node tools/crowd/webgl.ts photos <package> <folder> [near,140,54]       the same people and camera in WebGL 2 and on the page in WebGPU, side by side
 *   node tools/crowd/webgl.ts time <package> <out.json> [frames] [24,100,300]   ms from one frame to the next
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import type { WebglStage } from './stage/webgl.ts'

const [kind, folder, out = '', ...more] = process.argv.slice(2)
/** Pixels to 1.70 m in the middle, people, the first of them, and the size of the picture. From far away it is the camera of 140 pixels on a smaller screen. */
const VIEWS: Record<string, { tall: number; count: number; from: number; width: number; height: number; enlarge: number }> = {
  near: { tall: 560, count: 5, from: 0, width: 1400, height: 760, enlarge: 1 },
  140: { tall: 140, count: 24, from: 0, width: 1120, height: 440, enlarge: 1 },
  54: { tall: 54, count: 24, from: 0, width: 432, height: 170, enlarge: 3 },
}
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--disable-frame-rate-limit'] }), problems: string[] = []
const open = async (path: string, width: number, height: number, asked: Record<string, string | number>): Promise<Page> => {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404/.test(m.text())) problems.push(m.text()) }).on('pageerror', (e) => problems.push(e.message))
  await page.goto(`${server.resolvedUrls!.local[0]}tools/crowd/stage/${path}?${new URLSearchParams(Object.entries({ width, height, ...asked }).map(([k, v]) => [k, `${v}`]))}`)
  await page.waitForFunction('window.stage?.ready', undefined, { timeout: 120_000 }).catch((e) => { throw new Error(problems.join('\n') || e.message) })
  return page
}
const gl = (page: Page) => page.evaluateHandle(() => (window as unknown as { stage: WebglStage }).stage), here = relative(process.cwd(), folder)
try {
  if (kind === 'check') {
    const page = await open('webgl.html', 560, 220, { folder: here, scene: 'lines', count: 24, tall: 54 }), stage = await gl(page)
    console.log('drawn:', JSON.stringify(await stage.evaluate((s) => s.draw(0))))
    const seen = await stage.evaluate((s) => s.check())
    console.log(`${seen.points} points of both nets, 24 people at ten moments: ${(seen.metres * 1000).toFixed(4)} mm and ${seen.degrees.toFixed(4)} degrees at most from src/crowd/format.ts`)
    console.log(`${seen.five} of them, five to a person, against check.json: ${(seen.fiveMetres * 1000).toFixed(4)} mm at most; error of WebGL ${seen.error}; ${seen.chip}`)
    if (seen.metres > 1e-5 || seen.fiveMetres > 1e-5 || seen.degrees > 0.1 || seen.error) process.exitCode = 1
  } else if (kind === 'time') {
    const [frames = '240', people = '24,100,300'] = more, results = []
    for (const count of people.split(',')) for (const shadow of [false, true]) { const page = await open('webgl.html', 780, 1688, { folder: here, scene: 'street', count, ...(shadow && { shadow: 1 }) }); results.push(await (await gl(page)).evaluate((s, n) => s.time(n), +frames)); console.log(JSON.stringify(results.at(-1))); await page.close() }
    writeFileSync(out, JSON.stringify({ browser: browser.version(), results }, null, 1))
  } else {
    mkdirSync(out, { recursive: true })
    for (const name of (more[0] ?? Object.keys(VIEWS).sort().reverse().join()).split(',')) {
      const { width, height, enlarge, ...view } = VIEWS[name], asked = { scene: 'lines', ...view }
      const [two, one] = await Promise.all([open('webgl.html', width, height, { folder: here, shadow: 1, ...asked }), open('index.html', width, height, { folder: `${here}/written`, ...asked })]), stage = await gl(two)
      const drawn = await stage.evaluate((s) => s.draw(0)), a = await two.screenshot()
      await stage.evaluate((s) => s.empty())
      const bare = await two.screenshot()
      await one.evaluate(() => window.stage.draw(0))
      const b = await one.screenshot()
      writeFileSync(join(out, `${name}-webgl2.png`), a)
      writeFileSync(join(out, `${name}-webgpu.png`), b)
      // both beside each other, WebGPU first, and below them eight times what they differ by
      const seen = await two.evaluate(async ([a, b, bare, k]) => {
        const read = async (src: string) => { const i = new Image(); i.src = `data:image/png;base64,${src}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0); return { i, d: c.getImageData(0, 0, i.width, i.height).data } }
        const [x, y, z] = await Promise.all([a, b, bare].map(read)), { width: w, height: h } = x.i, off: number[] = [], differ = new ImageData(w, h)
        for (let p = 0; p < w * h * 4; p += 4) {
          const of = (o: Uint8ClampedArray) => Math.max(...[0, 1, 2].map((c) => Math.abs(x.d[p + c] - o[p + c])))
          if (of(z.d) > 2) off.push(of(y.d))
          for (let c = 0; c < 3; c++) differ.data[p + c] = 8 * Math.abs(x.d[p + c] - y.d[p + c])
          differ.data[p + 3] = 255
        }
        const c = document.createElement('canvas'), flat = new OffscreenCanvas(w, h)
        flat.getContext('2d')!.putImageData(differ, 0, 0)
        c.width = w * k; c.height = h * k * 3
        const to = c.getContext('2d')!
        to.imageSmoothingEnabled = false
        ;[y.i, x.i, flat].forEach((i, n) => to.drawImage(i, 0, n * h * k, w * k, h * k))
        off.sort((p, q) => p - q)
        const at = (q: number) => off[Math.floor(off.length * q)]
        return { pixels: off.length, half: at(0.5), most95: at(0.95), most99: at(0.99), over16: +((off.filter((v) => v > 16).length / off.length) * 100).toFixed(2), picture: c.toDataURL('image/png').split(',')[1] }
      }, [a.toString('base64'), b.toString('base64'), bare.toString('base64'), enlarge] as [string, string, string, number])
      const { picture, ...numbers } = seen
      writeFileSync(join(out, `${name}.png`), Buffer.from(picture, 'base64'))
      console.log(name, JSON.stringify({ drawn, 'steps of 255 between the two, on people and their shadows': numbers }))
      await Promise.all([one.close(), two.close()])
    }
  }
  if (problems.length) console.log([...new Set(problems)].slice(0, 5).join('\n'))
} finally {
  await browser.close()
  await server.close()
}
