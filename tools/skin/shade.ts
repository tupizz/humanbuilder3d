/**
 * How light goes over into shade on skin, in numbers and in pictures. `GL=1` takes WebGL 2.
 *   node tools/skin/shade.ts profile <folder> [root]        across the edge of the shade on forehead, cheek and wing of the nose, four tones: profile-<part>.json
 *   node tools/skin/shade.ts <set>[,<set>] <folder> [root]  a picture for each cell of a sheet, and the sheet; the sets are in `SHEETS`
 *   node tools/skin/shade.ts film <folder> [root]           the key once round a head, 5 degrees a picture; ffmpeg makes a film of them
 *   node tools/skin/shade.ts odd <folder> [root]            what pages do to a scene, the three versions of a person, programs and buffers
 *   node tools/skin/shade.ts own <folder> [root]            the same skin in a scene without the studio, under a sun and a lamp of three.js
 * The set `rest` has black skin: two versions that differ in nothing but the skin give the same files.
 * `root` is another version of the project, which gets this stage: two folders then hold the same people under the same light.
 * PART=0/2 takes every second cell, so that two runs share the work; whoever comes last lays the sheet.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { PersonOptions } from '../../src/human/fields.ts'
import type { Scene } from './stage/stage.ts'
import type {} from './stage/own.ts'

/** Skin from the lightest to the darkest that people have, and the years. */
const TONES = [0.04, 0.35, 0.65, 0.95], AGES = [20, 40, 60, 80]
const who = (tone: number, age: number, man: boolean): PersonOptions => ({ seed: man ? 3 : 33, sex: man ? 'male' : 'female', age, skin: { melanin: tone }, hair: { type: 'straight', style: man ? 'crewcut' : 'pixie', ...(man && { beard: 'none' as const }) } })
const people = TONES.map((tone, i) => who(tone, 40, i % 2 === 1))

interface Cell { name: string; label: string; scene: Scene }
interface Sheet { columns: number; size: [number, number]; cells: Cell[] }
/** the head from chin to crown with some room, and the same height for all */
const HEAD = { at: 'n', off: [0, -0.02, -0.04] as [number, number, number], tall: 0.32 }
const LIGHTS = { front: 0, side: -75, behind: 150 }
const SHEETS: Record<string, Sheet> = {
  // hard light from the side and nothing else, tones across and years down
  side: { columns: 4, size: [390, 440], cells: AGES.flatMap((age, i) => TONES.map((tone, j) => ({ name: `${age}-${tone}`, label: `${age} years, melanin ${tone}`, scene: { ...HEAD, who: who(tone, age, (i + j) % 2 === 1), turn: -65, up: 15, hard: true } }))) },
  tones: { columns: 4, size: [390, 440], cells: Object.entries(LIGHTS).flatMap(([light, turn]) => people.map((who, i) => ({ name: `${light}-${TONES[i]}`, label: `${light}, melanin ${TONES[i]}`, scene: { ...HEAD, who, turn } }))) },
  nose: { columns: 4, size: [390, 390], cells: people.map((who, i) => ({ name: `${TONES[i]}`, label: `melanin ${TONES[i]}`, scene: { who, at: 'al', off: [0, 0.008, 0], tall: 0.07, azimuth: 35, turn: -60, up: 20 } })) },
  close: { columns: 4, size: [390, 390], cells: people.map((who, i) => ({ name: `${TONES[i]}`, label: `melanin ${TONES[i]}`, scene: { who, at: 'sn', off: [0, 0.018, 0], tall: 0.09, turn: -72, up: 15, hard: true } })) },
  rest: { columns: 3, size: [390, 440], cells: [people[0], people[1], people[3]].flatMap((who, i) => ([['face', { ...HEAD, turn: -65 }], ['behind', { ...HEAD, turn: 150 }], ['feet', { at: 'foot_l', tall: 0.7, azimuth: 30 }]] as [string, Omit<Scene, 'who'>][]).map(([part, scene]) => ({ name: `${part}-${i}`, label: part, scene: { ...scene, who, others: true } }))) },
  parts: { columns: 4, size: [390, 390], cells: [people[0], people[2]].flatMap((who, i) => ([
    ['ear', { at: 't', tall: 0.1, azimuth: 80, turn: -5 }], ['neck', { at: 'gn', off: [0.01, -0.05, -0.05], tall: 0.22, azimuth: 25, turn: -70, up: 20 }],
    ['hand', { at: 'middle_01_l', tall: 0.24, azimuth: 70, turn: 0 }], ['back of the hand', { at: 'middle_01_l', tall: 0.13, azimuth: 90, turn: 170, up: 20 }],
  ] as [string, Omit<Scene, 'who'>][]).map(([part, scene]) => ({ name: `${part.replaceAll(' ', '-')}-${i ? TONES[2] : TONES[0]}`, label: part, scene: { ...scene, who } }))) },
}

const [kind, folder, root = '.', only] = process.argv.slice(2), GL = process.env.GL === '1', [part, parts] = (process.env.PART ?? '0/1').split('/').map(Number), mine = (_: unknown, i: number) => i % parts === part
if (resolve(root) !== resolve('.')) cpSync('tools/skin/stage', join(root, 'tools/skin/stage'), { recursive: true })
mkdirSync(folder, { recursive: true })
// everything the page needs is packed before it opens: a package found halfway is packed anew, and the page would get a second copy of three.js
const server = await createServer({ root, cacheDir: `${resolve(root)}/out/.vite-skin-${process.pid}`, optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl', 'three/addons/controls/OrbitControls.js'], noDiscovery: true }, server: { fs: { strict: false }, port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems = new Set<string>()
const open = async ([width, height]: [number, number], ratio = 2, file = 'index') => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: ratio })
  page.setDefaultTimeout(600_000)
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !/404/.test(m.text()) && problems.add(m.text().slice(0, 600)))
  page.on('pageerror', (e) => problems.add(String(e)))
  await page.goto(`${server.resolvedUrls!.local[0]}tools/skin/stage/${file}.html${GL ? '?gl' : ''}`)
  await page.waitForFunction('window.skin?.ready').catch((e) => { throw new Error([...problems].join('\n') || e.message) })
  return page
}
/** Pictures side by side, each with its name. */
async function contact(cells: { png: Buffer; label: string }[], columns: number, width: number, path: string) {
  const page = await browser.newPage({ viewport: { width: columns * width, height: 200 } })
  await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${columns},${width}px);font:13px sans-serif;color:#fff">${cells.map((c) => `<figure style="margin:0;position:relative"><img width="${width}" style="display:block" src="data:image/png;base64,${c.png.toString('base64')}"><figcaption style="position:absolute;left:6px;top:4px;text-shadow:0 0 3px #000">${c.label}</figcaption></figure>`).join('')}`)
  await page.screenshot({ path, fullPage: true })
  await page.close()
}
const shot = async (page: Awaited<ReturnType<typeof open>>, scene: Scene) => Buffer.from((await page.evaluate((s) => window.skin.shot(s), scene)).split(',')[1], 'base64')
try {
  if (kind === 'profile') {
    const page = await open([390, 440], 1), all: unknown[] = []
    // the middle of one side of the forehead, the side of the cheek under the cheekbone, and the wing of the nose
    const PLACES: Record<string, { at: string; off: [number, number, number]; wide: number }> = { forehead: { at: 'g', off: [0.022, 0.028, 0], wide: 0.05 }, cheek: { at: 'sn', off: [0.05, 0.004, -0.02], wide: 0.05 }, wing: { at: 'al', off: [-0.0025, 0.002, 0.002], wide: 0.02 } }
    for (const [i, who] of people.entries()) if (mine(who, i)) for (const [place, { wide, ...at }] of Object.entries(PLACES)) for (const shadow of [0, 1]) {
      const points = await page.evaluate(([s, wide, shadow]) => window.skin.profile(s, wide, shadow), [{ who, tall: 0.32, ...at } as Scene, wide, shadow] as const)
      all.push({ melanin: TONES[i], place, shadow, points })
      console.log(TONES[i], place, shadow ? 'with shadow' : 'alone', points.length)
    }
    writeFileSync(join(folder, `profile-${part}.json`), JSON.stringify(all))
  } else if (kind === 'own') {
    const page = await open([480, 540], 1.5, 'own')
    for (const [name, png] of await page.evaluate(() => window.own())) writeFileSync(join(folder, `${name}.png`), Buffer.from(png.split(',')[1], 'base64'))
  } else if (kind === 'odd') {
    const page = await open([390, 440], 1), scene: Scene = { ...HEAD, who: people[1], turn: -65, up: 15, hard: true }, save = (name: string, png: string) => writeFileSync(join(folder, `${name}.png`), Buffer.from(png.split(',')[1], 'base64'))
    const take = (s: Partial<Scene>) => page.evaluate((s) => window.skin.shot(s), { ...scene, ...s }), against = (a: string, b?: string) => page.evaluate(([a, b]) => window.skin.middle(a, b), [a, b] as const), programs = () => page.evaluate(() => window.skin.programs())
    const first = await take({}), says = async (name: string, picture: string, to?: string) => { save(name.replaceAll(' ', '-'), picture); console.log(name, JSON.stringify(await against(picture, to))) }
    await says('as it stands', first)
    await says('drawn again', await take({}), first)
    await says('scene turned and moved', await take({ carried: [130, [1.5, 0.2, -2]] }), first)
    await page.evaluate(() => { const { THREE, scene } = window.skin, mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardNodeMaterial()); mesh.visible = false; scene.add(mesh) })
    await says('a hidden mesh without a skeleton', await take({}), first)
    for (const light of ['hard', 'front'] as const) {
      const near = await take({ ...(light === 'front' && { hard: false, turn: 0, up: undefined }), level: 0 })
      for (const level of [1, 2] as const) await says(`${light} version ${level} against 0`, await take({ ...(light === 'front' && { hard: false, turn: 0, up: undefined }), level }), near)
    }
    const alone = await programs()
    await take({ who: people[3] })
    const two = await programs()
    await take({ who: { ...people[3], seed: 5, age: 66, skin: { melanin: 0.5 } } })
    console.log('programs with one, two and three people', alone, two, await programs())
    const buffers = await page.evaluate(() => window.skin.buffers())
    console.log('vertex buffers of the skins', buffers.join(' '))
    // in the closest of these pictures the shadow of the nose lies across the middle
    const near = SHEETS.close.cells[0].scene, coloured = await take({ ...near })
    await says('shadow of the nose', coloured)
    await says('shadow of the nose without colour', await take({ ...near, grey: true }), coloured)
    const group = await page.evaluate(async () => {
      const { people, humans, scene, camera, renderer, canvas, look } = window.skin
      for (const [name, one] of humans) { people.remove(one.human); humans.delete(name) }
      const all = await Promise.all(Array.from({ length: 12 }, (_, i) => people.add({ seed: 100 + i }, { at: [(i % 6) * 0.6 - 1.5, 0, -Math.floor(i / 6) * 0.9] }))), draw = () => { people.step(0); renderer.render(scene, camera); return canvas.toDataURL() }
      await Promise.all(all.map((h) => h.ready))
      look([0, 1.3, 0], 2.2, 0)
      const before = draw(), at = all[2].at
      people.remove(all[2])
      all[2] = await people.add({ seed: 217, sex: 'female', skin: { melanin: 0.92 } }, { at })
      await all[2].ready
      return [before, draw()]
    })
    await says('twelve people', group[0])
    await says('and somebody else in the place of the third', group[1], group[0])
  } else if (kind === 'film') {
    const page = await open([480, 480], 1)
    for (let i = 0; i < 72; i++) if (mine(0, i)) writeFileSync(join(folder, `${String(i).padStart(3, '0')}.png`), await shot(page, { ...HEAD, who: people[+(only ?? 0)], turn: -180 + i * 5, up: 20 }))
  } else {
    const names = kind.split(','), page = await open(SHEETS[names[0]].size)
    for (const name of names) {
      const sheet = SHEETS[name], path = (cell: Cell) => join(folder, name, `${cell.name}.png`), began = Date.now()
      mkdirSync(join(folder, name), { recursive: true })
      await page.setViewportSize({ width: sheet.size[0], height: sheet.size[1] })
      await page.evaluate(() => window.skin.settled())
      for (const cell of sheet.cells.filter((c) => !only || c.name.includes(only)).filter(mine)) {
        writeFileSync(path(cell), await shot(page, cell.scene))
        console.log(name, cell.name, `${((Date.now() - began) / 1000).toFixed(0)} s`)
      }
      if (sheet.cells.every((cell) => existsSync(path(cell)))) await contact(sheet.cells.map((cell) => ({ png: readFileSync(path(cell)), label: cell.label })), sheet.columns, sheet.size[0], join(folder, `${name}.png`))
    }
  }
} finally {
  if (problems.size) console.log([...problems].slice(0, 12).join('\n---\n'))
  await browser.close()
  await server.close()
}
