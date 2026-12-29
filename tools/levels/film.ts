/**
 * Shows, judges and times the three versions of people in a browser:
 *   node tools/levels/film.ts change <folder> [first] [how many] [pixels,pixels]   both changes of each person from four sides: pictures and changes.tsv
 *   node tools/levels/film.ts away <out.mp4> <who> [seconds] [turn]                somebody who walks away through both changes
 *   node tools/levels/film.ts time <out.json> [frames] [1,10,50]                   ms of a frame, with the versions and with everybody in the nearest one
 *   node tools/levels/film.ts goal [out.json] [frames]                             whether ten people, all of them in the reduced versions, stay within 8 ms of the processor a frame
 */
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { loadavg } from 'node:os'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { SWITCH } from '../../src/render/levels.ts'
import { writePng } from '../preview/png.ts'

const [kind, out, ...rest] = process.argv.slice(2), FPS = 30
// everything the page needs is packed before it opens: a package found halfway is packed anew, and the page would get a second copy of three.js, whose shaders break
const server = await createServer({ optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--disable-frame-rate-limit'] })
try {
  const page = await browser.newPage({ viewport: { width: 1170, height: 2532 } }), problems: string[] = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  const open = async (first: number, count = 1, more = '') => {
    const begun = performance.now()
    await page.goto(`${server.resolvedUrls!.local[0]}tools/levels/stage/index.html?first=${first}&count=${count}${more}`)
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
  } else if (kind === 'goal') {
    // nobody is taller than 540 pixels there, even after the steps that they walk towards the camera
    const GOAL = 8, runs = [], load = () => +loadavg()[0].toFixed(1)
    await open(0, 10, '&nearest=14')
    const frames = +(rest[0] ?? 300)
    await page.evaluate((f) => window.levels.time(f), Math.min(60, frames)) // everything compiled
    for (let i = 0; i < 3; i++) {
      runs.push({ load: load(), ...(await page.evaluate((f) => window.levels.time(f), frames)) })
      console.log(JSON.stringify(runs[i]))
    }
    const best = runs.map((r) => r.processor.median).sort((a, b) => a - b), near = runs.reduce((n, r) => n + r.versions[0], 0), long = runs.reduce((n, r) => n + r.processor.over50, 0)
    console.log(`${best[1]} ms a frame in the middle one of three runs (${best.join(', ')}), goal ${GOAL}: ${best[1] <= GOAL ? 'reached' : 'missed'}. Frames over 50 ms: ${long}. ${near ? `${near} people were near, so this does not count.` : 'Nobody was near.'}`)
    if (out) writeFileSync(out, JSON.stringify({ browser: browser.version(), goal: GOAL, runs }, null, 1))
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
  }
  if (problems.length) console.log([...new Set(problems)].slice(0, 5).join('\n'))
} finally {
  await browser.close()
  await server.close()
}
