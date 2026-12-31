/** node tools/clothes/photos.ts [gl] */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { Shot } from './show.ts'
import { sample } from './cases.ts'

const first = [sample(12, 34, true), sample(15, 32, true)]
const shots: Record<string, Shot> = {
  first: { who: first, aim: [0, 0.9, 0], wide: 1.91, level: 0 },
  collar: { who: first, aim: [-0.37, 1.35, 0], wide: 0.48, angle: 24 },
  shoes: { who: first, aim: [-0.37, 0.134, 0.06], wide: 0.4, angle: 42 },
  neck: { who: first, aim: [0.37, 1.5, 0], wide: 0.51, angle: 50 },
  shorts: { who: first, aim: [0.37, 0.71, 0], wide: 0.62, angle: 0 },
  pants: { who: [sample(15, 23, true)], aim: [0, 0.71, 0], wide: 0.62, angle: 0 },
  boots: { who: first, aim: [0.37, 0.134, 0.06], wide: 0.4, angle: 29 },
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
      if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue
      const { levels, image } = await page.evaluate((s) => window.show(s), spec)
      console.log(name, levels)
      writeFileSync('out/pr/' + name + (gl ? '-gl' : '') + '.png', Buffer.from(image.split(',')[1], 'base64'))
    }
  } finally { await browser.close() }
} finally { await server.close() }
