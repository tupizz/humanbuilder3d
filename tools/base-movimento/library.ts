/**
 * Films people whom the library itself makes and moves, without the tab of movement.
 *   node tools/base-movimento/library.ts <folder for the films> [--root <checkout>] [--who 1,2] [--what walk,run,turn,crouch,stairs,box,box-light,box-shoulder,box-shoulder-light]
 * `--root` serves another checkout with this same page, for a side by side of two versions.
 */
import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const { values, positionals: [out] } = parseArgs({ allowPositionals: true, options: { root: { type: 'string' }, who: { type: 'string', default: '1,2,3,4,5' }, what: { type: 'string', default: 'walk,run,turn,crouch,stairs' } } })
if (!out) throw new Error('name a folder for the films')
const own = resolve(import.meta.dirname, '../..'), root = resolve(values.root ?? own)
if (root !== own) for (const f of ['library.html', 'library-page.ts']) copyFileSync(join(import.meta.dirname, f), join(root, 'tools/base-movimento', f))
mkdirSync(out, { recursive: true })
/** films that last until the thing is down again */
const holds = (what: string) => /^(box|hand)/.test(what)
const server = await createServer({ root, configFile: false, optimizeDeps: { entries: ['tools/base-movimento/library.html'] }, server: { port: 0, host: '127.0.0.1', watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const problems = new Set<string>()
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 620 }, deviceScaleFactor: 1 })
  page.on('console', (m) => m.type() === 'error' && problems.add(m.text()))
  page.on('pageerror', (e) => problems.add(String(e)))
  await page.goto(`${server.resolvedUrls!.local[0]}tools/base-movimento/library.html`)
  await page.waitForFunction('window.READY === true', undefined, { timeout: 180000 })
  for (const who of values.who.split(',').map(Number)) for (const what of values.what.split(',')) {
    if (holds(what)) {
      // once to know where it will lie, and again for the film
      await page.evaluate(async ([w, d]) => { const p = window as unknown as { forget(): void; begin(w: number, d: string): Promise<number>; where(): number[] }; p.forget(); await p.begin(w, d); p.where() }, [who - 1, what] as [number, string])
    }
    const count = await page.evaluate(([w, d]) => (window as unknown as { begin(w: number, d: string): Promise<number> }).begin(w, d), [who - 1, what] as [number, string])
    const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '30', '-i', '-', '-c:v', 'libx264', '-threads', '2', '-crf', '18', '-pix_fmt', 'yuv420p', join(out, `${what}${who}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] })
    const ended = new Promise((r) => film.on('close', r))
    for (let n = 0; ; ) {
      const shots = await page.evaluate((k) => (window as unknown as { shots(k: number): Promise<string[]> }).shots(k), 30)
      for (const s of shots) film.stdin.write(Buffer.from(s, 'base64'))
      n += shots.length
      if (shots.length < 30) { if (n < count - 1 && !holds(what)) problems.add(`${what}${who}: ${n} pictures of ${count}`); break }
    }
    film.stdin.end()
    if (await ended) throw new Error(`ffmpeg could not write ${what}${who}`)
    console.log(what, who, count)
  }
} finally {
  await browser.close()
  await server.close()
}
if (problems.size) { console.log([...problems].slice(0, 20).join('\n')); process.exitCode = 1 }
