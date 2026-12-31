/** Render reviewed cases through the studio. ROOT points at an optional git archive
 * with tools/clothes/show.{ts,html} copied into it for the plain shirt comparison. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { BOOT, HIGH, LONG, SHORT, TRAINER } from '../../src/character/lists.ts'
import { createCharacter, fromLink, personOf, toLink } from '../../src/character/character.ts'
import { forward } from '../../src/body/pose.ts'
import { at } from '../../src/clothes/drape.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, data, plan } from '../levels/people.ts'
import { bodies, sample } from './cases.ts'
import { poses } from './poses.ts'
import type { Shot } from './show.ts'

const root = resolve(process.env.ROOT ?? '.'), dir = process.env.OUTPUT ?? 'out/pr'
const asked = process.argv.slice(2)
const cases: Record<string, Shot> = {}
const id = 13
const checked = (outfit: number) => {
  const c = sample(id, outfit, true)
  c.clothes.top.pattern = 'plaid'
  return c
}
cases.checks = { who: [checked(18)], aim: [0.1, 0.32, 0], wide: 0.34, angle: 90 }
for (const [name, outfit, height, wide] of [['plaid-pants', 18, 0.45, 0.9], ['plaid-top', 18, 1.14, 0.85], ['plaid-shorts', 27, 0.69, 0.63]] as const) {
  for (const angle of [0, 45, 90, 180]) cases[name + '-' + angle] = { who: [checked(outfit)], aim: [0, height, 0], wide, angle }
}
const plain = createCharacter({ person: { seed: 7, height: 1.68, weight: 64 }, clothes: { top: { color: '#bd624c' }, bottom: { color: '#374365' } } })
const actions = (person: typeof bodies[number]) => poses(person, shapeWhole(data, base, plan, person).measures)
const motion = actions(personOf(plain))
for (const [name, angle, y, wide] of [['squat-front', 0, 0.68, 1.19], ['squat-side', 90, 0.68, 1.19], ['arms', 0, 1.18, 1.48]] as const) {
  cases[name] = { who: [plain], aim: [0, y, angle ? 0.04 : 0], wide, angle, pose: motion.filter((p) => p.name === (name === 'arms' ? 'raise' : 'crouch')).at(-1)!.pose }
}
cases['collar-gap'] = {
  who: [sample(1, 18, true)], aim: [-0.075, 1.468, -0.051], wide: 0.32, angle: 0,
  pose: actions(bodies[1]).find((p) => p.name === 'raise' && p.frame === 9)!.pose,
}
const ids = [12, 13, 14, 15, 8]
cases.sleeves = { who: ids.map((i) => sample(i, 27, true)), aim: [0, 1.21, 0], wide: 1.24, angle: 0, space: 0.82 }
for (const [name, n] of [['trainer', 1], ['boot', 2]] as const) {
  const pair = { who: ids.map((i) => sample(i, n, true)), aim: [0, 0.51, 0] as Shot['aim'], wide: 1.2, angle: 0, space: 0.82 }
  cases[name + '-stand'] = pair
  cases[name + '-run'] = { ...pair, pose: ids.map((i) => actions(bodies[i]).find((p) => p.name === 'run' && p.frame === 30)!.pose) }
}
if (!asked.length || asked.some((q) => q === 'shorts' || q.startsWith('shorts-'))) {
  for (const i of [8, 13, 15, 16]) {
    const { measures } = shapeWhole(data, base, plan, bodies[i]), film = poses(bodies[i], measures)
    for (const action of ['stop', 'walk', 'crouch']) {
      const { pose } = film.filter((f) => f.name === action && (action !== 'walk' || f.frame === 28)).at(-1)!
      const J = forward(measures.rest as Vec3[], pose).position
      const hip = J[at('thigh_l')], knee = J[at('calf_l')]
      const y = hip[1] + 0.35 * (knee[1] - hip[1]), z = hip[2] + 0.35 * (knee[2] - hip[2])
      cases['shorts-' + i + '-' + action] = { who: [sample(i, 9, true)], pose, aim: [0, y, z], wide: 0.86, angle: 90 }
    }
  }
}
mkdirSync(dir, { recursive: true })
const server = await createServer({ root, optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    const page = await browser.newPage()
    page.on('pageerror', (error) => console.error(error))
    page.on('console', (msg) => { if (msg.type() === 'error') console.error(msg.text().slice(0, 1200)) })
    await page.goto(server.resolvedUrls!.local[0] + 'tools/clothes/show.html')
    await page.waitForFunction('!!window.show', undefined, { timeout: 120000 })
    for (const [name, shot] of Object.entries(cases)) {
      if (asked.length && !asked.some((q) => name === q || name.startsWith(q + '-'))) continue
      await page.setViewportSize(shot.who.length === 5 ? { width: 2080, height: 560 } : name === 'checks' ? { width: 512, height: 512 } : { width: 670, height: 700 })
      const { image, levels } = await page.evaluate((s) => window.show({ ...s, level: 0 }), shot)
      writeFileSync(dir + '/' + name + '.png', Buffer.from(image.split(',')[1], 'base64'))
      console.log(name, levels)
      if (name === 'checks') {
        // Count rising and falling edges in the middle 10 cm of the calf.
        // A grey field with horizontal bars alone has no such edges.
        const median = await page.evaluate(async (url) => {
          const bit = await createImageBitmap(await (await fetch(url)).blob())
          const canvas = new OffscreenCanvas(512, 512), context = canvas.getContext('2d')!
          context.drawImage(bit, 0, 0)
          const { data } = context.getImageData(180, 171, 152, 170)
          const rows = Array.from({ length: 170 }, (_, y) => {
            let edges = 0
            for (let x = 3; x < 152; x++) {
              const p = (y * 152 + x) * 4
              if (Math.abs(data[p] - data[p - 12]) > 25) { edges++; x += 4 }
            }
            return edges
          })
          return rows.sort((a, b) => a - b)[85]
        }, image)
        console.log('Median number of plaid edges in a horizontal scan of the outer calf:', median)
        if (median < 4) process.exitCode = 1
      }
    }
    if (!asked.length || asked.includes('switches')) {
      await page.setViewportSize({ width: 670, height: 700 })
      for (const drag of [false, true]) {
        const c = createCharacter({ person: personOf(plain), clothes: {
          top: { piece: LONG, color: '#136766', pattern: 'stripes' },
          bottom: { ...(drag && { piece: SHORT }), color: '#334260', pattern: 'plaid' },
          ...(drag && { socks: { piece: HIGH, color: '#f1dfb6' } }),
          shoes: { piece: drag ? BOOT : TRAINER, color: '#8e482b' },
        } })
        const photos = await page.evaluate(({ c, drag }) => window.switches(c, drag), { c, drag })
        for (const [name, url] of Object.entries(photos)) {
          writeFileSync(dir + '/' + name + '.png', Buffer.from(url.split(',')[1], 'base64'))
          console.log(name)
        }
      }
    }
    if (!asked.length || asked.includes('demo')) {
      const c = sample(13, 35, true)
      await page.setViewportSize({ width: 1050, height: 820 })
      await page.goto(server.resolvedUrls!.local[0] + 'demo?' + toLink(c))
      await page.waitForFunction(() => Reflect.get(window, 'PERSON'), undefined, { timeout: 120000 })
      const cut = (age: number) => page.waitForFunction(({ age, seed }) => {
        const one = Reflect.get(window, 'ONSTAGE')?.[seed]?.built
        const o = one?.outfit
        return one?.person.age === age && o?.long && o.ankle[0] < 0 && o.layers.length === 2 && one.person.cut.shoe === 'boot'
      }, { age, seed: c.person.seed }, { timeout: 60000 })
      await cut(c.person.age)
      await page.locator('#making').waitFor({ state: 'hidden', timeout: 120000 })
      await page.locator('#panel input[max="90"]').evaluate((range: HTMLInputElement) => {
        range.value = '40'
        range.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await cut(40)
      const saved = fromLink(new URL(page.url()).search)
      if (saved.person.age !== 40 || JSON.stringify(saved.clothes) !== JSON.stringify(c.clothes)) throw new Error('Changed clothes in the link')
      await page.locator('#poster').waitFor({ state: 'hidden', timeout: 120000 })
      await page.screenshot({ path: dir + '/demo.png' })
      console.log('Demo cut, age and saved link match')
    }
  } finally { await browser.close() }
} finally { await server.close() }
