/**
 * node tools/faces/moods.ts <out.png> <span: face|eyes|mouth|metres> <"query" ...> [-- <mood[!][:force][@azimuth]> ...] : one row for each person, one picture for each expression, taken from our page -> one sheet
 * With ! the eyes are shut. CLOSE=1 keeps the pictures as well, WIDTH and HEIGHT set their size.
 */
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { MOODS, type Mood, type MoodName } from '../../src/head/moods.ts'

const [out, span, ...rest] = process.argv.slice(2), cut = rest.indexOf('--'), people = cut < 0 ? rest : rest.slice(0, cut), asked = cut < 0 ? ['calm', 'smile', 'grin', 'laugh', 'attention', 'doubt', 'worry', 'tired'] : rest.slice(cut + 1)
const [width, height] = [Number(process.env.WIDTH ?? 420), Number(process.env.HEIGHT ?? 520)], folder = out.replace(/\.png$/, '')
mkdirSync(folder, { recursive: true })
mkdirSync(dirname(out), { recursive: true })
const server = await createServer({ root: resolve('.'), cacheDir: resolve('out/lab/vite'), server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems = new Set<string>()
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 }), files: string[] = []
  page.on('console', (m) => void ((m.type() === 'error' || m.type() === 'warning') && problems.add(m.text().slice(0, 400))))
  page.on('pageerror', (e) => problems.add(String(e)))
  for (const [i, query] of people.entries()) {
    await page.goto(`${server.resolvedUrls!.local[0]}demo?view=face&ui=0&t=0&mood=calm&${query}`)
    await page.waitForFunction('window.READY === true && window.PERSON === true && window.FACE?.felt', undefined, { timeout: 60000 })
    await page.addStyleTag({ content: 'body *:not(:has(canvas)):not(canvas) { visibility: hidden !important }' })
    for (const [k, one] of asked.entries()) {
      const [, mood, shut, force = '1', turn = '0'] = one.match(/^(\w+)(!)?(?::([\d.]+))?(?:@(-?[\d.]+))?$/)!, path = `${folder}/${i + 1}-${k + 1}-${mood}.png`
      await page.evaluate(async ({ mood, force, turn, span, aside, held, shut }) => {
        const { stage, figure, feel, settle, life, built: { whole: { head } } } = (window as any).FACE, { sto } = head.landmarks, o = head.origin, pictures = async (n: number) => { while (n--) await new Promise((done) => requestAnimationFrame(done)) }
        life.held = undefined
        feel(mood === 'rest' ? null : mood, force)
        // not while they glance elsewhere, nor while the head is still on its way back
        for (let i = 0; i < 40; i++) { const { head, eyes: [eye] } = settle(); if (Math.hypot(head.yaw + eye.yaw - aside.yaw * force, head.pitch + eye.pitch - aside.pitch * force) < 5 && Math.hypot(head.yaw - held.yaw * force, head.pitch - held.pitch * force) < 8) break }
        if (shut) life.held = structuredClone({ ...settle(), shut: 1 })
        // the head moves with it
        await pictures(3)
        const [y, z] = span === 'face' ? [o[1] + 0.004, o[2]] : span === 'eyes' ? head.eyes[0].slice(1) : [sto[1] - 0.004, sto[2] - 0.004], at = figure.skull.localToWorld(stage.controls.target.clone().set(0, y, z)).toArray()
        stage.controls.minDistance = 0.01
        stage.reframe()
        stage.look(at, span === 'face' ? 0.31 : span === 'mouth' ? 0.085 : span === 'eyes' ? 0.06 : Number(span), turn)
        await pictures(5)
      }, { mood, shut, force: Number(force), turn: Number(turn), span, aside: (MOODS[mood as MoodName] as Mood | undefined)?.gaze ?? { yaw: 0, pitch: 0 }, held: (MOODS[mood as MoodName] as Mood | undefined)?.head ?? { yaw: 0, pitch: 0 } })
      await page.screenshot({ path })
      files.push(path)
    }
  }
  // the browser lays them side by side
  const w = Math.min(width, 3600 / asked.length), h = (w * height) / width
  await page.setViewportSize({ width: Math.round(asked.length * w), height: Math.round(people.length * h) })
  await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${asked.length},1fr);background:#fff">${files.map((f) => `<img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(f).toString('base64')}">`).join('')}</body>`)
  await page.screenshot({ path: out, scale: 'css' })
  if (!process.env.CLOSE) rmSync(folder, { recursive: true })
} finally {
  if (problems.size) console.log([...problems].slice(0, 12).join('\n'))
  await browser.close()
  await server.close()
}
