/** node tools/clothes/photos.ts [gl] */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { Shot } from './show.ts'
import { bodies, sample } from './cases.ts'
import { readMeasurements, worstPerOutfit } from './report.ts'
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
  vest: { who: [sample(13, 9, true), sample(14, 19, true)], aim: [0, 0.91, 0], wide: 1.96, angle: 13, level: 0 },
  shortSocks: { who: [sample(16, 12, true), sample(17, 31, true)], aim: [0, 1, 0], wide: 2.14, angle: 12, level: 0 },
  pairs: { who: [sample(13, 35, true), sample(14, 12, true)], aim: [0, 0.91, 0], wide: 1.96, angle: 10, level: 0 },
  trims: { who: [sample(12, 14, true), sample(15, 31, true)], aim: [0, 0.9, 0], wide: 1.91, angle: 13, level: 0 },
  original: { who: [sample(12, 0), sample(15, 0)], aim: [0, 0.9, 0], wide: 1.91, level: 0 },
  normal: { who: first, aim: [0, 0.9, 0], wide: 1.91, level: 1 },
  lightest: { who: first, aim: [0, 0.9, 0], wide: 1.91, level: 2 },
  distance: { who: first, aim: [0, 0.9, 0], wide: 1.91, distance: 10 },
  tenNormal: { who: first, aim: [0, 0.9, 0], wide: 1.91, distance: 10, level: 1 },
  tenFar: { who: first, aim: [0, 0.9, 0], wide: 1.91, distance: 10, level: 2 },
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
for (const [name, i, outfit, action, frame, y, angle] of [
  ['waist3', 3, 27, 'crouch', 16, 0.68, 5], ['waist1', 1, 9, 'crouch', 17, 0.68, 14],
  ['jaw16', 16, 34, 'run', 25, 1.225, 45], ['back0', 0, 0, 'run', 29, 0.77, 150],
  ['cross13', 13, 27, 'walk', 25, 0.5, 86], ['cross0', 0, 27, 'walk', 28, 0.46, 0],
  ['cross11', 11, 27, 'walk', 29, 0.52, 0], ['cross15', 15, 27, 'walk', 36, 0.55, 179],
  ['arm7', 7, 0, 'raise', 10, 1.53, -18], ['cuff7', 7, 6, 'run', 34, 0.27, 20],
] as const) if (selected(name)) {
  const take = film(i).find((r) => r.name === action && r.frame === frame)!
  shots[name] = { who: [sample(i, outfit, true)], pose: take.pose, aim: [0, y, name === 'back0' ? -0.12 : 0.045], wide: name.startsWith('cross') || name === 'jaw16' ? 0.46 : 0.84, angle, level: 0 }
}
const worst = process.env.WORST
if (worst) {
  for (const name of Object.keys(shots)) delete shots[name]
  for (const hit of worstPerOutfit(readMeasurements(worst))) {
    const { body, outfit, name, frame, point, angle } = hit
    const pose = film(body).find((p) => p.name === name && p.frame === frame)!.pose
    const aim = point.map((mm) => mm / 1000) as Shot['aim']
    const foot = aim[1] < 0.5
    shots['worst-' + String(outfit).padStart(2, '0')] = {
      who: [sample(body, outfit, true)], pose, aim, angle: angle ?? (point[2] < -50 ? 162 : 12),
      wide: foot ? 0.42 : 0.64, level: 0,
    }
  }
}
const movie = !!process.env.FILM
if (movie) {
  mkdirSync('out/film', { recursive: true })
  const takes = [12, 15].map((i) => poses(bodies[i], shapeWhole(data, base, plan, bodies[i]).measures, 60))
  let frame = 0
  for (const name of ['walk', 'crouch', 'raise']) {
    const clips = takes.map((f) => f.filter((p) => p.name === name))
    const count = Math.max(...clips.map((c) => c.length))
    for (let i = 0; i < count; i++) {
      const pose = clips.map((c) => c[Math.min(i, c.length - 1)].pose)
      const number = String(frame++).padStart(4, '0')
      shots[number] = { who: [...first, ...first], pose: [...pose, ...pose], reverse: 2, aim: [0, name === 'raise' ? 1.15 : 0.9, 0], angle: 0, wide: name === 'raise' ? 2.91 : 1.98, level: 0, space: name === 'raise' ? 1.72 : 0.96 }
    }
    console.log(name, count, 'frames')
  }
}
const gl = process.argv.includes('gl')
mkdirSync('out/pr', { recursive: true })
const server = await createServer({ optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    const page = await browser.newPage({ viewport: movie ? { width: 1280, height: 520 } : worst ? { width: 420, height: 420 } : { width: 944, height: 1000 } })
    page.on('pageerror', (e) => console.error(e.message))
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 1200)) })
    await page.goto(server.resolvedUrls!.local[0] + 'tools/clothes/show.html' + (gl ? '?gl' : ''))
    await page.waitForFunction('!!window.show', undefined, { timeout: 120_000 })
    for (const [name, spec] of Object.entries(shots)) {
      if (movie ? !/^\d{4}$/.test(name) : !selected(name)) continue
      if (movie && (+name < Number(process.env.START ?? 0) || +name >= Number(process.env.END ?? Infinity))) continue
      const { levels, image, distance } = await page.evaluate((s) => window.show(s), spec)
      console.log(name, levels, distance)
      writeFileSync((movie ? 'out/film/' : 'out/pr/') + name + (gl ? '-gl' : '') + '.png', Buffer.from(image.split(',')[1], 'base64'))
    }
  } finally { await browser.close() }
} finally { await server.close() }
