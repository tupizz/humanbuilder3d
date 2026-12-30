/**
 * What eyes mirror under the lights of a page of its own. `GL=1` takes WebGL 2.
 *   node tools/eyes/look.ts sides <folder> [root]            the same person with the sun on each side, at night, and without a lamp
 *   node tools/eyes/look.ts tones <folder> [root] [who,who]  tones of skin with dark and light eyes, close and from 3 m: day, light from behind, night, no lamp
 *   node tools/eyes/look.ts round <folder> [root] [step]     the sun once round the person: whether the window and the light side of the nose agree, and how many programs there are
 *   node tools/eyes/look.ts kinds <folder> [root]            a bulb, a panel, a wall in the way of each lamp, and another lamp that the wall leaves
 *   node tools/eyes/look.ts two <folder> [root]              two lamps, of which one gets as strong as the other and stronger: no step from one picture to the next
 *   node tools/eyes/look.ts film <folder> [root] [from,to]   pictures of the sun going round, 3 degrees apart; ffmpeg makes a film of them
 *   node tools/eyes/look.ts programs <folder> [root]         whether a lamp that moves, changes or gives way takes a new program from somebody who was prepared
 *   SHADOW=0|1|3 with any of them takes the shadow maps of three.js called Basic, PCF and VSM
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
  await page.goto(`${server.resolvedUrls!.local[0]}tools/eyes/stage/index.html?who=${who}&width=${size.width}&height=${size.height}${GL ? '&gl' : ''}${process.env.SHADOW ? `&shadow=${process.env.SHADOW}` : ''}${extra}`)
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
  if (kind === 'kinds') {
    const page = await open([1], '&kinds', { width: 480, height: 240 }), wrong: string[] = []
    /** whether each half of an iris has a window: the right of the person first */
    const says = async (name: string, scene: Partial<Scene>, right: boolean, left: boolean) => {
      const { data, peaks } = await page.evaluate((s) => window.eyes.sides(s), { who: 1, tall: 0.05, up: 30, turn: 45, light: 'day', ...scene } as Scene)
      writeFileSync(join(out, `${name}.png`), Buffer.from(data.split(',')[1], 'base64'))
      const good = peaks.every(([r, l]) => (r > 500) === right && (l > 500) === left)
      if (!good) wrong.push(name)
      console.log(`${good ? 'ok   ' : 'WRONG'} ${name}: ${JSON.stringify(peaks)}`)
    }
    await says('sun', {}, false, true)
    await says('sun behind a wall', { wall: true }, false, false)
    await says('sun behind a wall, and another lamp', { wall: true, second: 2.5 }, true, false)
    await says('sun, and another lamp half as strong', { second: 1.5 }, false, true)
    await says('post', { light: 'night' }, false, true)
    // with VSM three.js draws no shadow of the wall by this lamp on the face either
    if (process.env.SHADOW !== '3') await says('post behind a wall', { light: 'night', wall: true }, false, false)
    await says('bulb', { light: 'bulb' }, false, true)
    await says('bulb behind a wall', { light: 'bulb', wall: true }, false, false)
    await says('panel', { light: 'panel' }, false, true)
    await says('sun, the whole scene turned', { whole: 130 }, false, true)
    console.log(`${wrong.length} wrong`)
    process.exitCode = wrong.length ? 1 : 0
  }
  if (kind === 'film') {
    const [from, to] = (more ?? '0,120').split(',').map(Number), page = await open([1], '', { width: 640, height: 420 })
    for (let i = from; i < to; i++) await shot(page, String(i).padStart(3, '0'), { who: 1, light: 'day', turn: i * 3 - 180, up: 32, tall: 0.105 })
  }
  if (kind === 'programs') {
    const page = await open([1, 6], '&prepare', { width: 320, height: 160 }), now = () => page.evaluate(() => window.eyes.programs()), rows = [`prepared: ${await page.evaluate(() => window.eyes.ahead)}`]
    const scenes: Partial<Scene>[] = [{}, { turn: -70 }, { turn: 170 }, { light: 'night' }, { light: 'cloudy' }, { light: 'dark' }, { light: 'two', second: 4 }, { wall: true }, { whole: 90 }]
    // the wall has programs of its own, which are none of the eyes' business
    await page.evaluate((s) => void window.eyes.shot(s), { who: 1, light: 'day', turn: 40, wall: true } as Scene)
    const first = await now()
    for (const who of [1, 6]) for (const scene of scenes) {
      await page.evaluate((s) => void window.eyes.shot(s), { who, light: 'day', turn: 40, ...scene } as Scene)
      rows.push(`${who} ${JSON.stringify(scene)}: ${await now()}`)
    }
    console.log(rows.join('\n'))
    if ((await now()) !== first) process.exitCode = 1
  }
  if (kind === 'two') {
    const page = await open([1], '', { width: 480, height: 240 })
    let before: number[] | undefined, most = 0
    for (const second of [1.8, 2.1, 2.3, 2.5, 2.7, 2.9, 3, 3.1, 3.3, 3.5, 3.7, 3.9, 4.1, 4.3, 4.8]) {
      const { data, means } = await page.evaluate((s) => window.eyes.sides(s), { who: 1, tall: 0.05, up: 30, turn: 60, light: 'two', second } as Scene), now = means.flat()
      writeFileSync(join(out, `${second.toFixed(1)}.png`), Buffer.from(data.split(',')[1], 'base64'))
      const step = before ? Math.max(...now.map((v, i) => Math.abs(v - before![i]))) : 0
      most = Math.max(most, step)
      console.log(`first 3, second ${second.toFixed(1)}: half of the iris ${now.map((v) => v.toFixed(0)).join(' ')}, step ${step.toFixed(1)}`)
      before = now
    }
    console.log(`the largest step of half an iris is ${most.toFixed(1)} of 765`)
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
