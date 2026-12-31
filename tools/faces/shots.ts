/**
 * node tools/faces/shots.ts <folder of another checkout> [twelve|worst|clay ...] : the same people on the page of that checkout and on this one, with the same light and camera -> out/rest/shots/<list>-<n>-<view>-<before|after>.png
 * Then `node tools/faces/sheets.ts` lays them side by side.
 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { CLAY, TWELVE, WORST, type Who } from './people.ts'

const [other, ...asked] = process.argv.slice(2), lists: Record<string, Who[]> = { twelve: TWELVE, worst: WORST, clay: CLAY }, OUT = 'out/rest/shots', SIZE = { width: 480, height: 600 }
const serve = async (root: string) => {
  const server = await createServer({ root: resolve(root), cacheDir: resolve('out/rest/vite', root === '.' ? 'after' : 'before'), server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
  await server.listen()
  return { base: server.resolvedUrls!.local[0], close: () => server.close() }
}
type Aim = Record<string, { at: [number, number, number]; tall: number; turn: number }>
mkdirSync(OUT, { recursive: true })
const servers = { before: await serve(other), after: await serve('.') }
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), problems = new Set<string>()
try {
  const pages = Object.fromEntries(await Promise.all((['before', 'after'] as const).map(async (way) => {
    const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 })
    page.on('console', (m) => void ((m.type() === 'error' || m.type() === 'warning') && problems.add(`${way}: ${m.text().slice(0, 300)}`)))
    page.on('pageerror', (e) => problems.add(`${way}: ${e}`))
    return [way, page]
  })))
  for (const list of asked.length ? asked : Object.keys(lists)) for (const [i, { query }] of lists[list].entries()) {
    await Promise.all((['before', 'after'] as const).map(async (way) => {
      await pages[way].goto(`${servers[way].base}demo?view=face&ui=0&t=0&${query}`)
      await pages[way].waitForFunction('window.READY === true && window.PERSON === true && window.FACE?.built', undefined, { timeout: 120000 })
    }))
    // the picture is the person alone
    for (const way of ['before', 'after']) await pages[way].addStyleTag({ content: 'body *:not(:has(canvas)):not(canvas) { visibility: hidden !important }' })
    // one camera for both: that of the older page
    const aim: Aim = await pages.before.evaluate(() => {
      const { stage, figure, built: { whole: { head } } } = (window as any).FACE, { sto, en } = head.landmarks, o = head.origin
      const world = (p: number[]) => figure.skull.localToWorld(stage.controls.target.clone().set(...p)).toArray()
      return { front: { at: world([0, o[1] + 0.004, o[2]]), tall: 0.34, turn: 0 }, three: { at: world([0, o[1] + 0.004, o[2]]), tall: 0.34, turn: 38 }, mouth: { at: world([0, sto[1], sto[2]]), tall: 0.1, turn: 12 }, brow: { at: world([0, en[1] + 0.008, en[2]]), tall: 0.12, turn: 0 } }
    })
    for (const [view, one] of Object.entries(aim)) await Promise.all((['before', 'after'] as const).map(async (way) => {
      await pages[way].evaluate(async ({ at, tall, turn }: Aim[string]) => {
        const { stage } = (window as any).FACE
        stage.controls.minDistance = 0.01
        // a new look sets the camera and the light that turns with it
        stage.reframe()
        stage.look(at, tall, turn)
        for (let n = 0; n < 4; n++) await new Promise((done) => requestAnimationFrame(done))
      }, one)
      await pages[way].screenshot({ path: `${OUT}/${list}-${String(i + 1).padStart(2, '0')}-${view}-${way}.png` })
    }))
    console.log(list, i + 1, query)
  }
} finally {
  if (problems.size) console.log([...problems].slice(0, 12).join('\n'))
  await browser.close()
  await Promise.all(Object.values(servers).map((s) => s.close()))
}
