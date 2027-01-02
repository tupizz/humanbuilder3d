/**
 * node tools/faces/portraits.ts <folder> [--views=front:0,side:90] [--size=360x440] [--scale=1.5] [--bare] <name>=<query> ... : one portrait of each person in each view, from the demo of this checkout.
 * A query is that of the demo (`s=7&a=34&gen=2`); a view is its name, the turn of the camera in degrees and, if wanted, a mood and how strong it is (`smile:0:smile:0.7`).
 * Everybody looks ahead and stands at the same place in the same light, so two checkouts can be laid side by side. With --bare nobody has hair on the head.
 */
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer, type Plugin } from 'vite'

const all = process.argv.slice(2), option = (name: string, otherwise: string) => all.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? otherwise, bare = all.includes('--bare')
const [folder, ...people] = all.filter((a) => !a.startsWith('--')), [width, height] = option('size', '360x440').split('x').map(Number)
const views = option('views', 'front:0,side:90').split(',').map((v) => { const [name, turn, mood = 'calm', force = '1'] = v.split(':'); return { name, turn: Number(turn), mood, force: Number(force) } })
if (!folder || !people.length) throw Error('node tools/faces/portraits.ts <folder> <name>=<query> ...')
const once = (code: string, a: string, b: string) => { if (code.split(a).length !== 2) throw Error(`look at ${a}`); return code.replace(a, b) }
/** Only for --bare: nothing grows on the head and no root is painted there. */
const bald: Plugin = { name: 'bald', enforce: 'pre', transform(code, id) {
  const file = id.split('?')[0]
  if (file.endsWith('/src/hair/build.ts')) return once(code, 'const grown = growHead(', 'const grown = true ? [] : growHead(')
  if (file.endsWith('/src/hair/skin.ts')) return once(once(code, 'density = hides * clear', 'density = 0'), 'const soft = hides *', 'const soft = 0 *')
} }
mkdirSync(folder, { recursive: true })
const server = await createServer({ plugins: bare ? [bald] : [], optimizeDeps: { noDiscovery: true, include: [] }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const base = server.resolvedUrls!.local[0], browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems: string[] = []
try {
  for (const one of people) {
    const name = one.slice(0, one.indexOf('=')), to = (view: string) => join(folder, `${name}-${view}.png`), begun = performance.now()
    if (views.every((v) => existsSync(to(v.name)))) continue
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(option('scale', '1.5')) })
    page.on('pageerror', (e) => problems.push(`${name}: ${e}`))
    page.on('console', (m) => void (m.type() === 'error' && problems.push(`${name}: ${m.text().slice(0, 300)}`)))
    await page.goto(`${base}demo?view=face&ui=0&t=0&mood=calm&${one.slice(name.length + 1)}`, { waitUntil: 'domcontentloaded', timeout: 300000 })
    await page.waitForFunction('window.READY === true && window.PERSON === true && window.FACE?.felt', undefined, { timeout: 300000 })
    // the picture is the person alone
    await page.addStyleTag({ content: 'body *:not(:has(canvas)):not(canvas) { visibility: hidden !important }' })
    for (const view of views) {
      await page.evaluate(async ({ turn, mood, force }) => {
        const { stage, feel, settle, life, built: { whole: { head } }, figure } = (window as any).FACE, { en, ex } = head.landmarks
        stage.controls.minDistance = 0.1
        stage.cover(0, 0)
        life.held = { head: { yaw: 0, pitch: 0, roll: 0 }, eyes: [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }], shut: 0 }
        feel(mood, force)
        settle()
        // the same place on everybody: a little under the middle between the eyes
        const at = figure.skull.localToWorld(stage.controls.target.clone().set(0, (en[1] + ex[1]) / 2 - 0.02, head.origin[2])).toArray()
        stage.rig.lock(true)
        stage.reframe()
        stage.look(at, 0.382, turn)
        for (let n = 0; n < 8; n++) await new Promise((done) => requestAnimationFrame(done))
      }, view)
      await page.screenshot({ path: to(view.name), timeout: 300000 })
    }
    await page.close()
    console.log(name, `${((performance.now() - begun) / 1000).toFixed(1)} s`)
  }
} finally {
  await browser.close()
  await server.close()
}
if (problems.length) { console.log(problems.slice(0, 12).join('\n')); process.exitCode = 1 }
