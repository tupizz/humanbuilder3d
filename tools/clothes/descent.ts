/** Same poses and framing for the original and current shirts. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { record } from '../../src/motion/analyse.ts'
import { createRig } from '../../src/motion/solver.ts'
import { descent, plain, subjects } from './sections.ts'
import type { Shot } from './show.ts'

const root = resolve(process.env.ROOT ?? '.'), movie = !!process.env.FILM
const dir = process.env.OUTPUT ?? (movie ? 'out/descent' : 'out/current')
mkdirSync(dir, { recursive: true })
const server = await createServer({ root, optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    const page = await browser.newPage({ viewport: movie ? { width: 2240, height: 536 } : { width: 510, height: 550 } })
    page.on('pageerror', (error) => console.error(error))
    await page.goto(server.resolvedUrls!.local[0] + 'tools/clothes/show.html')
    await page.waitForFunction('!!window.show', undefined, { timeout: 120000 })
    async function shot(name: string, spec: Shot) {
      const { image } = await page.evaluate((s) => window.show(s), spec)
      writeFileSync(dir + '/' + name + '.png', Buffer.from(image.split(',')[1], 'base64'))
      console.log(name)
    }
    const ids = process.argv.slice(2).length ? process.argv.slice(2) : movie ? subjects.slice(1) : subjects
    if (movie) {
      const clips = ids.map((id) => {
        const { shape, person } = descent(id)
        return record(createRig(shape.measures), person, [
          { at: 0, command: { action: 'crouch', depth: 1 } },
          { at: 1.65, command: { action: 'stop' } },
        ], 3.45, 60).map(({ frame: { pose } }) => ({ ...pose, translation: [0, pose.translation[1], 0] as [number, number, number] }))
      }), who = ids.map(plain)
      const frames = Math.max(...clips.map((c) => c.length))
      for (let f = Number(process.env.START ?? 0); f < Number(process.env.END ?? frames); f++) {
        const pose = clips.map((c) => c[Math.min(f, c.length - 1)])
        await shot(String(f).padStart(4, '0'), { who: [...who, ...who], side: who.length, space: 1, aim: [0, 0.935, 0], angle: 0, wide: 2.08, level: 0, pose: [...pose, ...pose] })
      }
    } else for (const id of ids) {
      const { steps } = descent(id)
      for (const { pose, percent, height } of steps) for (const angle of [0, 90]) {
        await shot([id, percent, angle].join('-'), { who: [plain(id)], aim: [0, height + 0.16, angle ? 0.035 : 0], angle, wide: 1.02, level: 0, pose })
      }
    }
  } finally { await browser.close() }
} finally { await server.close() }
