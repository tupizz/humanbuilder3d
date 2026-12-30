/**
 * Films and times a crowd in a browser, from a folder of build.ts inside this repository:
 *   node tools/crowd/film.ts street <folder> <out.mp4> [seconds] [people]     people who stand, start, walk and stop, near to far
 *   node tools/crowd/film.ts acts <folder> <out.mp4> [seconds] [people]       crouching, lifting and putting down
 *   node tools/crowd/film.ts time <folder> <out.json> [frames] [100,500,1000] ms of a frame and draw calls
 * A picture file instead of a film keeps the single moment `seconds`. One more word at the end goes into the address of the page: '&gl' draws with WebGL 2.
 */
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { relative } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [kind, folder, out, amount = kind === 'time' ? '240' : '16', people = kind === 'time' ? '100,500,1000' : kind === 'acts' ? '4' : '200', more = ''] = process.argv.slice(2), FPS = 30
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--disable-frame-rate-limit'] })
try {
  const size = kind === 'acts' ? { width: 1080, height: 1350 } : { width: 780, height: 1688 }, page = await browser.newPage({ viewport: size })
  const problems: string[] = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  const open = async (count: string, extra = '') => {
    await page.goto(`${server.resolvedUrls!.local[0]}tools/crowd/stage/index.html?${new URLSearchParams({ folder: relative(process.cwd(), folder), scene: kind === 'acts' ? 'acts' : 'street', count, width: `${size.width}`, height: `${size.height}` })}${extra}`)
    await page.waitForFunction('window.stage?.ready', undefined, { timeout: 60_000 }).catch((e) => { throw new Error(problems.join('\n') || e.message) })
  }
  if (kind === 'time') {
    const results = []
    for (const n of people.split(',')) for (const [name, extra] of [['both nets', ''], ['the bigger net for all', '&swap=0']]) {
      await open(n, extra + more)
      results.push({ nets: name, ...(await page.evaluate((frames) => window.stage.time(frames), +amount)) })
      console.log(JSON.stringify(results.at(-1)))
    }
    writeFileSync(out, JSON.stringify({ browser: browser.version(), size, results }, null, 1))
  } else {
    await open(people, more)
    const shot = async (seconds: number) => { await page.evaluate((s) => window.stage.draw(s), seconds); return page.screenshot({ type: 'jpeg', quality: 92 }) }
    if (/\.jpe?g$/.test(out)) writeFileSync(out, await shot(+amount))
    else {
      const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', `${FPS}`, '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((ok) => ffmpeg.on('exit', ok))
      for (let i = 0; i < +amount * FPS; i++) if (!ffmpeg.stdin.write(await shot(i / FPS))) await new Promise((ok) => ffmpeg.stdin.once('drain', ok))
      ffmpeg.stdin.end()
      if (await done) throw new Error('ffmpeg failed')
    }
  }
  if (problems.length) console.log([...new Set(problems)].slice(0, 5).join('\n'))
} finally {
  await browser.close()
  await server.close()
}
