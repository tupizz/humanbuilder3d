/** node tools/clothes/photos.ts [gl] */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { Shot } from './show.ts'
import { bodies, sample } from './cases.ts'
import { poses } from './poses.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, data, plan } from '../levels/people.ts'

const first = [sample(12, 34, true), sample(15, 32, true)]
const shots: Record<string, Shot> = {
  first: { who: first, aim: [0, 0.9, 0], wide: 1.91, level: 0 },
  collar: { who: first, aim: [-0.37, 1.35, 0], wide: 0.48, angle: 24 },
  shoes: { who: first, aim: [-0.37, 0.134, 0.06], wide: 0.4, angle: 42 },
  neck: { who: first, aim: [0.37, 1.5, 0], wide: 0.51, angle: 50 },
  shorts: { who: first, aim: [0.37, 0.71, 0], wide: 0.62, angle: 0 },
  sleeve: { who: first, aim: [0.666, 0.97, 0], wide: 0.42, angle: 17 },
  normal: { who: first, aim: [0, 0.9, 0], wide: 1.91, level: 1 },
  lightest: { who: first, aim: [0, 0.9, 0], wide: 1.91, level: 2 },
  distance: { who: first, aim: [0, 0.9, 0], wide: 1.91, distance: 10 },
  turn: { who: first, aim: [0.37, 1.51, 0], wide: 0.49, angle: 10, pose: 'turn' },
  ankle40: { who: [sample(3, 31, true), sample(0, 12, true)], aim: [-0.37, 0.14, 0.025], wide: 0.36, distance: 0.4, angle: 16 },
  nod: { who: first, aim: [-0.37, 1.36, 0], wide: 0.46, angle: 54, pose: 'nod' },
  sneaker40: { who: first, aim: [-0.37, 0.10, 0.075], wide: 0.42, distance: 0.4, angle: 35 },
  boot40: { who: first, aim: [0.405, 0.114, 0.11], wide: 0.54, distance: 0.4, angle: 32 },
  sock40: { who: first, aim: [-0.37, 0.24, 0.01], wide: 0.41, distance: 0.4, angle: 18 },
  random: { who: [sample(3, 34, true), sample(0, 32, true)], aim: [0, 0.94, 0], wide: 1.99, angle: 17, level: 0 },
  pants: { who: [sample(15, 23, true)], aim: [0, 0.71, 0], wide: 0.62, angle: 0 },
  boots: { who: first, aim: [0.37, 0.134, 0.06], wide: 0.4, angle: 29 },
}
const selected = (name: string) => !process.env.ONLY || process.env.ONLY.split(',').includes(name)
const frames = new Map<number, ReturnType<typeof poses>>()
function film(i: number) {
  if (!frames.has(i)) frames.set(i, poses(bodies[i], shapeWhole(data, base, plan, bodies[i]).measures))
  return frames.get(i)!
}
for (const [name, frame, y, wide, angle] of [['walk', 28, 0.91, 1.98, 22], ['crouch', -1, 0.56, 1.97, 16], ['raise', -1, 1.15, 2.48, 6], ['run', 30, 0.9, 1.98, 40], ['stairs', 30, 0.9, 1.98, 55]] as const) {
  if (!selected(name)) continue
  const pose = [12, 15].map((i) => film(i).filter((r) => r.name === name && (frame < 0 || r.frame === frame)).at(-1)!.pose)
  shots[name] = { who: first, pose, aim: [0, y, 0], wide, angle, level: 0, space: 0.78 }
}
const gl = process.argv.includes('gl')
mkdirSync('out/pr', { recursive: true })
const server = await createServer({ optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    const page = await browser.newPage({ viewport: { width: 944, height: 1000 } })
    page.on('pageerror', (e) => console.error(e.message))
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 1200)) })
    await page.goto(server.resolvedUrls!.local[0] + 'tools/clothes/show.html' + (gl ? '?gl' : ''))
    await page.waitForFunction('!!window.show', undefined, { timeout: 120_000 })
    for (const [name, spec] of Object.entries(shots)) {
      if (!selected(name)) continue
      const { levels, image, distance } = await page.evaluate((s) => window.show(s), spec)
      console.log(name, levels, distance)
      writeFileSync('out/pr/' + name + (gl ? '-gl' : '') + '.png', Buffer.from(image.split(',')[1], 'base64'))
    }
  } finally { await browser.close() }
} finally { await server.close() }
