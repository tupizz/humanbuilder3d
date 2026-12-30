/**
 * A camera that turns once in the middle of eight people, picture by picture, and then sees those behind it in every other way: a portrait, without perspective, after a pause, shown again, and only their shadows.
 *   node tools/levels/around.ts <folder> [frames] [near]     the pictures, a film, a sheet and what each picture took; `near` draws everybody in the nearest version
 *   node tools/levels/around.ts same <folder> <folder>       how far the pictures of two versions of this repository are apart
 * Two folders are only alike if both were made on one machine.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [out, ...rest] = process.argv.slice(2), ffmpeg = (...args: string[]) => { const { status } = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' }); if (status) throw new Error('ffmpeg failed') }
if (out === 'same') {
  const [a, b] = rest, names = readdirSync(a).filter((n) => n.endsWith('.png') && n !== 'sheet.png'), all: { name: string; most: number; over8: number; share: number }[] = []
  for (const name of names) {
    const [one, other] = [a, b].map((folder) => spawnSync('ffmpeg', ['-v', 'error', '-i', `${folder}/${name}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 }).stdout)
    if (!one.length || one.length !== other.length) throw new Error(`${name} is not in both, or not as large.`)
    let most = 0, over8 = 0
    for (let i = 0; i < one.length; i += 3) { const by = Math.max(Math.abs(one[i] - other[i]), Math.abs(one[i + 1] - other[i + 1]), Math.abs(one[i + 2] - other[i + 2])); most = Math.max(most, by); if (by > 8) over8++ }
    all.push({ name, most, over8, share: +((300 * over8) / one.length).toFixed(4) })
  }
  for (const one of all.filter(({ most }) => most).sort((p, q) => q.over8 - p.over8).slice(0, 12)) console.log(JSON.stringify(one))
  console.log(`${all.length} pictures, ${all.filter(({ most }) => !most).length} of them alike to the last point. Points that are more than 8 of 255 off: ${all.reduce((n, { over8 }) => n + over8, 0)}, at most ${Math.max(...all.map(({ share }) => share))} % of a picture.`)
  process.exit()
}

const [frames = '72', near] = rest, SECONDS = 9
mkdirSync(out, { recursive: true })
const server = await createServer({ optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--disable-frame-rate-limit'] })
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } }), problems: string[] = [], keep = (name: string, png: string) => writeFileSync(`${out}/${name}.png`, Buffer.from(png.split(',')[1], 'base64'))
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  const begun = performance.now(), after = () => `${((performance.now() - begun) / 1000).toFixed(0)} s`
  await page.goto(`${server.resolvedUrls!.local[0]}tools/levels/stage/around.html${near ? '?near' : ''}`)
  await page.waitForFunction('window.around?.ready', undefined, { timeout: 500_000 }).catch((e) => { throw new Error(problems.join('\n') || e.message) })
  console.log('ready after', after())
  const took: { move: number; render: number; worked: number[]; doing: string[] }[] = []
  for (let i = 0; i < +frames; i++) {
    const { png, ...one } = await page.evaluate(([share, step]) => window.around.frame(share, step), [(1.125 * i) / (+frames - 1), SECONDS / +frames])
    keep(String(i).padStart(3, '0'), png)
    took.push(one)
  }
  console.log('turned after', after())
  for (const [name, png] of Object.entries(await page.evaluate(() => window.around.cuts()))) keep(`cut-${name}`, png)
  console.log('all after', after())
  const middle = (all: number[]) => +[...all].sort((a, b) => a - b)[all.length >> 1].toFixed(2), worked = took.map((t) => t.worked.filter(Boolean).length)
  console.log(JSON.stringify({ frames: +frames, move: middle(took.map((t) => t.move)), render: middle(took.map((t) => t.render)), both: middle(took.map((t) => t.move + t.render)), workedOut: `${Math.min(...worked)} to ${Math.max(...worked)} of 8, ${(worked.reduce((a, b) => a + b) / worked.length).toFixed(1)} on average` }))
  writeFileSync(`${out}/times.json`, JSON.stringify(took))
  if (problems.length) console.log([...new Set(problems)].slice(0, 5).join('\n'))
} finally {
  await browser.close()
  await server.close()
}
ffmpeg('-framerate', '8', '-i', `${out}/%03d.png`, '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/film.mp4`)
const every = Math.max(1, Math.round(+frames / 24))
ffmpeg('-i', `${out}/%03d.png`, '-vf', `select=not(mod(n\\,${every})),scale=480:-1,tile=4x6`, '-frames:v', '1', `${out}/sheet.png`)
