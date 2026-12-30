/**
 * What eyes mirror under the lights of a page of its own. `GL=1` takes WebGL 2.
 *   node tools/eyes/look.ts sides <folder> [root]            the same person with the sun on each side, at night, and without a lamp
 *   node tools/eyes/look.ts tones <folder> [root] [who,who]  tones of skin with dark and light eyes, close and from 3 m: day, light from behind, night, no lamp
 *   node tools/eyes/look.ts round <folder> [root] [step]     the sun once round the person: whether the window and the light side of the nose agree, and how many programs there are
 * `root` is the folder of another version of the project, which gets this stage.
 */
import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { Scene } from './stage/stage.ts'

const [kind, out, root = '.', more] = process.argv.slice(2), GL = process.env.GL === '1'
if (resolve(root) !== resolve('.')) cpSync('tools/eyes/stage', join(root, 'tools/eyes/stage'), { recursive: true })
mkdirSync(out, { recursive: true })
const server = await createServer({ root, optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { fs: { strict: false }, port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems = new Set<string>()
const open = async (who: number[], extra = '', size = { width: 900, height: 480 }) => {
  const page = await browser.newPage({ viewport: size }), begun = performance.now()
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !/404/.test(m.text()) && problems.add(m.text().slice(0, 500)))
  page.on('pageerror', (e) => problems.add(String(e)))
  await page.goto(`${server.resolvedUrls!.local[0]}tools/eyes/stage/index.html?who=${who}&width=${size.width}&height=${size.height}${GL ? '&gl' : ''}${extra}`)
  await page.waitForFunction('window.eyes?.ready', undefined, { timeout: 500_000 }).catch((e) => { throw new Error([...problems].join('\n') || e.message) })
  console.log(`ready after ${((performance.now() - begun) / 1000).toFixed(1)} s`)
  return page
}
type Page = Awaited<ReturnType<typeof open>>
const shot = async (page: Page, name: string, scene: Scene) => {
  const data = await page.evaluate((s) => window.eyes.shot(s), scene)
  writeFileSync(join(out, `${name}.png`), Buffer.from(data.split(',')[1], 'base64'))
}
try {
  if (kind === 'sides') {
    const page = await open([0])
    console.log(await page.evaluate(() => window.eyes.backend()))
    for (const turn of [-60, 60]) await shot(page, `sun-${turn < 0 ? 'right' : 'left'}`, { who: 0, light: 'day', turn })
    await shot(page, 'cloudy', { who: 0, light: 'cloudy', turn: 0 })
    await shot(page, 'night', { who: 0, light: 'night', turn: 60 })
    await shot(page, 'behind', { who: 0, light: 'day', turn: 180, up: 25 })
    await shot(page, 'face', { who: 0, light: 'day', turn: 60, tall: 0.3, away: 1.5 })
  }
  if (kind === 'tones') {
    const who = (more ?? '0,1,2,3,4,5,6,7').split(',').map(Number), page = await open(who, '', { width: 640, height: 300 })
    for (const one of who) for (const [name, scene] of Object.entries({ day: { light: 'day', turn: 45 }, behind: { light: 'day', turn: 160, up: 25 }, night: { light: 'night', turn: -50 }, dark: { light: 'dark', turn: 0 } } satisfies Record<string, Partial<Scene>>)) {
      await shot(page, `${one}-${name}-close`, { who: one, tall: 0.05, ...scene } as Scene)
      // as many pixels as a phone 1080 high gives somebody 3 m away
      if (name === 'day' || name === 'night') await shot(page, `${one}-${name}-3m`, { who: one, tall: (1.6 * 300) / 1080, away: 3, ...scene } as Scene)
    }
  }
  if (kind === 'round') {
    const step = +(more ?? 15), page = await open([1], '', { width: 640, height: 480 }), rows: string[] = []
    let wrong = 0
    for (let turn = -180; turn < 180; turn += step) {
      const { data, window: at, nose, programs } = await page.evaluate((t) => window.eyes.sides({ who: 1, light: 'day', turn: t, up: 30, tall: 0.12 }), turn)
      writeFileSync(join(out, `${String(turn + 180).padStart(3, '0')}.png`), Buffer.from(data.split(',')[1], 'base64'))
      // seen from the front the left of the person is on the right; straight ahead and behind there is no side
      const side = Math.abs(Math.sin((turn * Math.PI) / 180)) < 0.2 ? 0 : Math.sign(turn), agree = at.every((x) => x === undefined || !side || (Math.sign(x) === side && Math.sign(nose) === side))
      if (!agree) wrong++
      rows.push([turn, ...at.map((x) => x?.toFixed(2) ?? 'none'), nose.toFixed(2), programs, agree ? 'agree' : 'WRONG'].join('\t'))
    }
    console.log(['turn', 'right eye', 'left eye', 'nose', 'programs', ''].join('\t') + '\n' + rows.join('\n'))
    console.log(`${rows.length} turns, ${wrong} where the window and the light side of the nose do not agree`)
    process.exitCode = wrong ? 1 : 0
  }
} finally {
  console.log(`${kind} took ${(performance.now() / 1000).toFixed(1)} s`)
  if (problems.size) console.log([...problems].slice(0, 12).join('\n---\n'))
  await browser.close()
  await server.close()
}
