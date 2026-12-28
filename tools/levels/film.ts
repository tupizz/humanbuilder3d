/**
 * Shows, judges and times the three versions of people in a browser:
 *   node tools/levels/film.ts change <folder> [first] [how many] [pixels,pixels]   both changes of each person from four sides: pictures and changes.tsv
 *   node tools/levels/film.ts away <out.mp4> <who> [seconds] [turn]                somebody who walks away through both changes
 *   node tools/levels/film.ts time <out.json> [frames] [1,10,50]                   ms of a frame, with the versions and with everybody in the nearest one
 *   node tools/levels/film.ts lag <who>                                            how far waiting folds and cloth lie from where they belong
 */
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { SWITCH } from '../../src/render/levels.ts'
import { writePng } from '../preview/png.ts'

const [kind, out, ...rest] = process.argv.slice(2), FPS = 30
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--disable-frame-rate-limit'] })
try {
  const page = await browser.newPage({ viewport: { width: 1170, height: 2532 } }), problems: string[] = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  const open = async (first: number, count = 1) => {
    const begun = performance.now()
    await page.goto(`${server.resolvedUrls!.local[0]}tools/levels/stage/index.html?first=${first}&count=${count}`)
    await page.waitForFunction('window.levels?.ready', undefined, { timeout: 500_000 }).catch((e) => { throw new Error(problems.join('\n') || e.message) })
    console.log(first, count, 'ready after', ((performance.now() - begun) / 1000).toFixed(0), 's')
  }
  if (kind === 'change') {
    mkdirSync(out, { recursive: true })
    const [first = '0', many = '12', sizes = SWITCH.map((s) => s.under).join()] = rest, table = `${out}/changes.tsv`
    if (!existsSync(table)) writeFileSync(table, 'who\tpixels\tside\tpeople pixels\tmean change\tover 24\thead tone before\thead tone after\n')
    for (let i = +first; i < +first + +many; i++) {
      if (existsSync(`${out}/${i}-${sizes.split(',').at(-1)}.png`)) continue
      await open(i)
      for (const [l, pixels] of sizes.split(',').map(Number).entries()) {
        const pictures: { width: number; height: number; rgba: Buffer }[] = []
        for (const turn of [180, 0, 90, 270]) for (const level of [l, l + 1]) { const p = await page.evaluate(([a, b, c]) => window.levels.still(a, b, c as 0), [pixels, turn, level]); pictures.push({ ...p, rgba: Buffer.from(p.rgba, 'base64') }) }
        const { width, height } = pictures[0], rgb = new Uint8Array(width * 8 * height * 3)
        pictures.forEach(({ rgba }, k) => { for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) rgb[(y * width * 8 + k * width + x) * 3 + c] = rgba[(y * width + x) * 4 + c] })
        writePng(`${out}/${i}-${pixels}.png`, width * 8, height, rgb)
        for (let k = 0; k < 8; k += 2) {
          const [a, b] = [pictures[k].rgba, pictures[k + 1].rgba]
          let sum = 0, over = 0
          const tone = [0, 0]
          for (let p = 0; p < a.length; p += 4) {
            const by = Math.max(...[0, 1, 2].map((c) => Math.abs(a[p + c] - b[p + c]))), y = (p / 4 / width) | 0, x = (p / 4) % width
            sum += by
            if (by > 24) over++
            // the middle of the head, wherever the hair ends
            if (y > height * 0.075 && y < height * 0.17 && Math.abs(x - width / 2) < pixels * 0.03) [a, b].forEach((q, n) => (tone[n] += q[p] + q[p + 1] + q[p + 2]))
          }
          const body = pixels * pixels * 0.2, area = (height * 0.095) * pixels * 0.06 * 3
          appendFileSync(table, [i, pixels, ['back', 'front', 'left', 'right'][k / 2], Math.round(body), (sum / body).toFixed(2), over, ...tone.map((t) => (t / area).toFixed(1))].join('\t') + '\n')
        }
      }
    }
  } else if (kind === 'away') {
    const [who, seconds = '14', turn = '0'] = rest, frames = +seconds * FPS
    await open(+who)
    await page.evaluate((t) => window.levels.walk(t, 2), 0)
    const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', `${FPS}`, '-i', '-', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((ok) => ffmpeg.on('exit', ok))
    let was = -1
    for (let i = 0; i < frames; i++) {
      const pixels = 1000 * (70 / 1000) ** (i / frames), level = await page.evaluate(([s, p, t]) => window.levels.film(s, p, t), [1 / FPS, pixels, +turn])
      if (level !== was) console.log((i / FPS).toFixed(2), 's', pixels.toFixed(0), 'pixels, version', (was = level))
      if (!ffmpeg.stdin.write(await page.screenshot({ type: 'jpeg', quality: 95, clip: { x: 0, y: 0, width: 1080, height: 1350 } }))) await new Promise((ok) => ffmpeg.stdin.once('drain', ok))
    }
    ffmpeg.stdin.end()
    if (await done) throw new Error('ffmpeg failed')
  } else if (kind === 'time') {
    const [frames = '120', counts = '1,10,50'] = rest, results = []
    for (const n of counts.split(',').map(Number)) {
      await open(0, n)
      for (const level of [undefined, 0] as const) {
        results.push({ all: level === 0 ? 'nearest' : 'by height', ...(await page.evaluate(([f, l]) => window.levels.time(f!, l as 0), [+frames, level])) })
        console.log(JSON.stringify(results.at(-1)))
      }
    }
    writeFileSync(out, JSON.stringify({ browser: browser.version(), size: [1170, 2532], results }, null, 1))
  } else {
    await open(+out)
    for (const level of [1, 2] as const) console.log(JSON.stringify(await page.evaluate((l) => window.levels.lag(4, l), level)))
  }
  if (problems.length) console.log([...new Set(problems)].slice(0, 5).join('\n'))
} finally {
  await browser.close()
  await server.close()
}
