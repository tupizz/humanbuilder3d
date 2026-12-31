/**
 * node tools/faces/film.ts <out.mp4> <"query"> [<second>=<mood|rest>[:force] ...] : a face of our page that goes from one expression over into the next, sixty pictures a second whatever the computer is doing.
 * The clock of the page stands still between two pictures. Beside the film lies <out>.json: how far the point of the skin and of the lower teeth that went farthest moved in each picture, millimetres.
 * SECONDS=12 WIDTH=720 HEIGHT=900 AZ=12 SPAN=0.31 ; FROM and TO in seconds film only a part, after playing all that comes before it.
 */
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [out, query, ...told] = process.argv.slice(2), { env } = process, seconds = Number(env.SECONDS ?? 12), [width, height] = [Number(env.WIDTH ?? 720), Number(env.HEIGHT ?? 900)], from = Number(env.FROM ?? 0), to = Number(env.TO ?? seconds)
const cues = (told.length ? told : ['0=rest', '0.4=calm', '1.4=smile', '2.7=grin', '4=laugh', '5.7=attention', '7.1=doubt', '8.7=worry', '10.2=tired']).map((cue) => { const [, at, mood, force = '1'] = cue.match(/^([\d.]+)=(\w+)(?::([\d.]+))?$/)!; return { at: Number(at), mood: mood === 'rest' ? null : mood, force: Number(force) } })
mkdirSync(dirname(resolve(out)), { recursive: true })
const server = await createServer({ root: resolve('.'), cacheDir: resolve('out/lab/vite'), server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems = new Set<string>()
const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', '60', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] })
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => problems.add(String(e)))
  await page.addInitScript(() => {
    const w = window as any, real = w.requestAnimationFrame.bind(w)
    let waiting = new Map<number, FrameRequestCallback>(), id = 0, now = 0, held = false
    const run = (t: number) => { now = t; const all = waiting; waiting = new Map(); for (const f of all.values()) f(t) }
    w.requestAnimationFrame = (f: FrameRequestCallback) => { waiting.set(++id, f); return id }
    w.cancelAnimationFrame = (n: number) => void waiting.delete(n)
    const free = (t: number) => { if (held) return; run(t); real(free) }
    real(free)
    w.CLOCK = { hold: () => { held = true }, step: () => { run(now + 1000 / 60); return new Promise((done) => real(() => real(done))) } }
  })
  await page.goto(`${server.resolvedUrls!.local[0]}demo?view=face&ui=0&mood=calm&force=0&${query}`)
  await page.waitForFunction('window.READY === true && window.PERSON === true && window.FACE?.felt', undefined, { timeout: 60000 })
  await page.addStyleTag({ content: 'body *:not(:has(canvas)):not(canvas) { visibility: hidden !important }' })
  // lids and clothes learn how they move
  await page.waitForTimeout(4000)
  await page.evaluate(({ azimuth, span }) => {
    const w = window as any, { stage, figure, feel, built: { whole } } = w.FACE, o = whole.head.origin
    feel(null, 1)
    stage.reframe()
    stage.look(figure.skull.localToWorld(stage.controls.target.clone().set(0, o[1] + 0.004, o[2])).toArray(), span, azimuth)
    w.CLOCK.hold()
    let skin: any
    figure.object.traverse((m: any) => { if (m.geometry?.getAttribute('liveOffset') && m.geometry.getAttribute('position').count === whole.worn.positions.length / 3) skin = m.geometry.getAttribute('liveOffset').data })
    w.WATCH = { skin }
  }, { azimuth: Number(env.AZ ?? 12), span: Number(env.SPAN ?? 0.31) })
  const rows: { t: number; teeth: number; skin: number }[] = [], left = [...cues]
  for (let i = 0; i < Math.round(to * 60); i++) {
    const t = i / 60, now = left.length && left[0].at <= t + 1e-6 ? left.shift() : undefined
    const went = await page.evaluate(async (cue) => {
      const w = window as any, { feel, figure } = w.FACE, { WATCH } = w
      if (cue) feel(cue.mood, cue.force)
      await w.CLOCK.step()
      const far = (name: string, now: Float32Array, stride: number) => {
        const was = WATCH[name] as Float32Array | undefined
        let most = 0
        if (was?.length === now.length) for (let k = 0; k < now.length; k += stride) most = Math.max(most, Math.hypot(now[k] - was[k], now[k + 1] - was[k + 1], now[k + 2] - was[k + 2]))
        WATCH[name] = now.slice()
        return most * 1000
      }
      return { teeth: far('teeth', figure.skull.children.find((m: any) => m.name === 'lower').geometry.getAttribute('position').array, 3), skin: far('was', WATCH.skin.array, 6) }
    }, now)
    rows.push({ t, ...went })
    if (t >= from) film.stdin.write(await page.screenshot({ type: 'jpeg', quality: 96 }))
  }
  writeFileSync(out.replace(/\.mp4$/, '.json'), JSON.stringify(rows))
} finally {
  film.stdin.end()
  await new Promise((done) => film.on('close', done))
  if (problems.size) console.log([...problems].slice(0, 12).join('\n'))
  await browser.close()
  await server.close()
}
