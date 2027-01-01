/** ROOT can point at a git archive of the original code, with node_modules linked. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { forward } from '../../src/body/pose.ts'
import { at } from '../../src/clothes/drape.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, data, plan } from '../levels/people.ts'
import { lift } from './armhole.ts'
import { bodies, sample } from './cases.ts'
import type { Shot } from './show.ts'

const root = resolve(process.env.ROOT ?? '.'), movie = !!process.env.FILM
const dir = process.env.OUTPUT ?? (movie ? 'out/shoulder/frames' : 'out/pr')
const ids = process.argv.slice(2).length ? process.argv.slice(2).map(Number) : movie ? [1] : [1, 0, 8]
mkdirSync(dir, { recursive: true })
const server = await createServer({ root, optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    const page = await browser.newPage({ viewport: movie ? { width: 960, height: 640 } : { width: 800, height: 700 } })
    page.on('pageerror', (error) => console.error(error))
    page.on('console', (msg) => { if (msg.type() === 'error') console.error(msg.text().slice(0, 1000)) })
    await page.goto(server.resolvedUrls!.local[0] + 'tools/clothes/show.html')
    await page.waitForFunction('!!window.show', undefined, { timeout: 120000 })
    async function save(name: string, spec: Shot) {
      const { image } = await page.evaluate((s) => window.show(s), spec)
      writeFileSync(dir + '/' + name + '.png', Buffer.from(image.split(',')[1], 'base64'))
      console.log(name)
    }
    for (const id of ids) {
      const { measures } = shapeWhole(data, base, plan, bodies[id])
      const pose = lift(measures, 125.5)
      const [x, y, z] = forward(measures.rest as Vec3[], pose).position[at('upperarm_r')]
      const shot: Shot = { who: [sample(id, 18, true)], aim: [x - 0.04, y + 0.01, z], wide: 0.36, angle: 0, pose, level: 0 }
      if (movie) {
        shot.wide = 0.49
        shot.aim[0] -= 0.045
        shot.aim[1] -= 0.05
        for (let i = Number(process.env.START ?? 0); i < Number(process.env.END ?? 120); i += Number(process.env.STRIDE ?? 1)) {
          const degrees = 7 + 79 * (1 - Math.cos(i * Math.PI / 60))
          await save(String(i).padStart(4, '0'), { ...shot, pose: lift(measures, degrees) })
        }
        continue
      }
      for (const pattern of ['stripes', 'plaid'] as const) {
        shot.who[0].clothes.top.pattern = pattern
        for (const angle of [0, -90]) {
          const key = id === 1 && pattern === 'stripes' && !angle ? 'shoulder' : ['shoulder', id, pattern, angle ? 'side' : 'front'].join('-')
          await save(key, { ...shot, angle })
        }
      }
      if (id === 1) {
        const who = [sample(id, 0)]
        await save('plain-up', { ...shot, who, aim: [0, y - 0.17, 0], wide: 0.94 })
        await save('plain-down', { ...shot, who, aim: [0, y - 0.17, 0], wide: 0.94, pose: lift(measures, 7) })
      }
    }
  } finally { await browser.close() }
} finally { await server.close() }
