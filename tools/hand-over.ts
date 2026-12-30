/**
 * node tools/hand-over.ts <package> [<package>] : what the workers of a package say to the page, in Chrome, how much of it is copied and how long that takes.
 * `node tools/library/build.ts <folder>` writes a package. Its people are added, changed, dyed, held and removed while they are made. Of two packages every point
 * of everybody and every picture must be the same. Writes out/hand-over; ends with 1 when somebody is missing, something fails or something differs.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { basename, extname, join, resolve } from 'node:path'
import { chromium, type Page } from 'playwright'
import type { People } from '../src/three/people.ts'

interface Said { id?: number; what: string; MB: number; copied: number; gives: number }
type Tab = typeof globalThis & { SAID: Said[]; TAKES: { what: string; ms: number }[]; T: { people: People; drawing(on: boolean): void; still(taught: number): Promise<Record<string, string>>; until(what: string, times: number): Promise<void> } }
type Found = { costs: Record<string, Record<string, Record<string, number>>>; people: Record<string, Record<string, string>>; problems: string[] }

const packages = process.argv.slice(2).map((folder) => resolve(folder)), out = 'out/hand-over'
if (!packages.length || packages.length > 2) throw new Error('name one or two folders that tools/library/build.ts wrote')
// a picture of an earlier run would pass for one of this
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

/** Stands before the code of the worker: notes what each message weighs, what of it is gone afterwards because it was given, and for how long the worker is held up. */
const PRELUDE = `{
  const real = self.postMessage.bind(self), log = new BroadcastChannel('hand-over')
  const buffers = (v, all = new Set()) => { if (ArrayBuffer.isView(v)) all.add(v.buffer); else if (v && typeof v === 'object') for (const k in v) buffers(v[k], all); return all }
  self.postMessage = (message, options) => {
    const all = [...buffers(message)], sizes = all.map((b) => b.byteLength), from = performance.now()
    real(message, options)
    const gives = performance.now() - from
    log.postMessage({ id: message.id, what: Object.keys(message).find((k) => k !== 'id'), MB: sizes.reduce((n, b) => n + b, 0) / 1e6, copied: sizes.reduce((n, b, i) => n + (all[i].byteLength ? b : 0), 0) / 1e6, gives })
  }
}
`
const PAGE = `<!doctype html><meta charset="utf-8"><title>hand over</title><style>html,body,canvas{margin:0;width:100%;height:100%;display:block}</style><canvas></canvas>
<script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js","three/addons/":"/three/examples/jsm/","humanbuilder3d/three":"/package/dist/three.js"}}</script>
<script type="module">
window.SAID = []; window.TAKES = []
const heard = {}, waits = []
/** Comes true in the very moment in which the page unpacks the last of so many messages, counted from the start. */
const until = (what, times) => new Promise((yes) => { heard[what] >= times ? yes() : waits.push({ what, times, yes }) })
new BroadcastChannel('hand-over').onmessage = ({ data }) => SAID.push(data)
// a message is unpacked when somebody first asks for what is in it
const { get } = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'data'), known = new WeakSet()
Object.defineProperty(MessageEvent.prototype, 'data', { configurable: true, get() {
  if (known.has(this) || !(this.target instanceof Worker)) return get.call(this)
  known.add(this)
  const from = performance.now(), data = get.call(this), ms = performance.now() - from
  const what = Object.keys(data).find((k) => k !== 'id')
  TAKES.push({ what, ms })
  heard[what] = (heard[what] ?? 0) + 1
  for (const one of waits) if (one.what === what && one.times === heard[what]) one.yes()
  return data
} })
const { createStudio, People } = await import('humanbuilder3d/three')
const studio = await createStudio(document.querySelector('canvas')), people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.look([0, 0.9, 0], 2.4)
// Pictures are drawn only when somebody looks at them: without a graphics card they would take most of the time, and so everybody is compared after the same number of them.
const draw = studio.renderer.getAnimationLoop(), drawing = (on) => studio.renderer.setAnimationLoop(on ? draw : null)
drawing(false)
/** Everybody as they stand after the same number of ticks: every array of what is drawn, by its place. \`taught\` people have learnt all there is by then. */
const still = async (taught) => {
  await until('lap', taught)
  await Promise.all([...people.humans.values()].map((human) => human.ready))
  // whoever took the place of another is ready at once, and learns how the lids move in so many turns as well
  for (let i = 0; i < 150; i++) await new Promise((next) => setTimeout(next))
  const step = async () => { people.step(1 / 60); draw(await new Promise(requestAnimationFrame)) }
  await step()
  // their clothes go over from how they lay on the one before in a third of a second by the clock
  await new Promise((settled) => setTimeout(settled, 500))
  for (let i = 0; i < 4; i++) await step()
  const found = {}, sums = []
  for (const [id, { object }] of people.humans) {
    let n = 0
    object.traverse(({ geometry }) => {
      if (!geometry) return
      const at = id + ' ' + n++
      for (const [name, a] of [...Object.entries(geometry.attributes), ['index', geometry.index]]) if (a) { const { array } = a.data ?? a; sums.push(crypto.subtle.digest('SHA-256', array).then((sum) => { found[at + ' ' + name] = array.constructor.name + ' ' + array.length + ' ' + Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('') })) }
    })
  }
  await Promise.all(sums)
  return Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1)))
}
window.T = { people, still, until, drawing }
</script>`
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html' }
const serve = async (folder: string) => {
  const server = createServer(({ url }, answer) => {
    const path = decodeURIComponent(new URL(url!, 'http://x').pathname), from = path.startsWith('/three/') ? join('node_modules', path) : join(folder, path.replace(/^\/package/, ''))
    // a clock of microseconds is only for pages that stand alone
    const head = { 'content-type': TYPES[extname(path)] ?? (path === '/' ? 'text/html' : 'application/octet-stream'), 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' }
    try {
      const body = path === '/' ? PAGE : path.endsWith('/worker.js') ? PRELUDE + readFileSync(from, 'utf8') : readFileSync(from)
      answer.writeHead(200, head).end(body)
    } catch { answer.writeHead(404).end() }
  })
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, end: () => server.close() }
}

/** What the messages about people cost since the last time somebody asked. */
const costs = (page: Page) => page.evaluate(() => {
  const { SAID, TAKES } = window as unknown as Tab, said = SAID.splice(0), takes = TAKES.splice(0), sum = (all: number[]) => +all.reduce((n, one) => n + one, 0).toFixed(3)
  const row = (of: (what: string) => boolean) => { const mine = said.filter(({ what }) => of(what)); return { messages: mine.length, MB: sum(mine.map((one) => one.MB)), 'MB copied': sum(mine.map((one) => one.copied)), 'worker, ms': sum(mine.map((one) => one.gives)), 'page, ms': sum(takes.filter(({ what }) => of(what)).map(({ ms }) => ms)) } }
  const names = ['made', 'hung', 'lids', 'moves', 'lap']
  return { ...Object.fromEntries(names.map((name) => [name, row((what) => what === name)])), all: row((what) => names.includes(what)) }
})

type Step = (page: Page, found: Found, shot: (name: string) => Promise<void>) => Promise<void>
/** Each of these opens the page for itself. */
const PARTS: Record<string, Step> = {
  async five(page, found, shot) {
    found.people['five people'] = await page.evaluate(async () => {
      const { people, still } = (window as unknown as Tab).T, wanted = {
        beard: { seed: 11, sex: 'male', hair: { style: 'crop', type: 'wavy', beard: 'full' } }, shaved: { seed: 14, sex: 'male', hair: { style: 'buzz' } }, bald: { seed: 12, sex: 'male', hair: { length: 'bald' } },
        braids: { seed: 13, sex: 'female', hair: { type: 'coily', length: 'braids' } }, tied: { seed: 15, sex: 'female', hair: { type: 'straight', length: 'tied' } },
      } as const
      await Promise.all(Object.entries(wanted).map(([id, who], i) => people.add(who, { id, at: [(i - 2) * 0.55, 0, 0] })))
      return still(5)
    })
    found.costs['five people'] = await costs(page)
    await shot('five people')
  },
  async one(page, found, shot) {
    let taught = 0
    const change = async (name: string, does: (tab: Tab['T']) => Promise<void>) => {
      found.people[name] = await page.evaluate(`(${does})(T).then(() => T.still(${++taught}))`) as Record<string, string>
      if (taught === 1) found.costs[name] = await costs(page)
      await shot(name)
    }
    await change('one person', async ({ people }) => void (await people.add({ seed: 7 }, { id: 'ana' })))
    await change('heavier', ({ people }) => people.change(people.humans.get('ana')!, { weight: 105 }))
    await change('other colours', ({ people }) => people.change(people.humans.get('ana')!, {}, { shirt: '#7a2e2e', trousers: '#22344f' }))
    // the second worker carries hair and clothes along, between clothes that were made for four weights
    await change('held and lighter', async ({ people, until }) => {
      const ana = people.humans.get('ana')!
      people.hold(ana)
      // a package from before 2026-12-30 says it for each of four weights
      await Promise.all([until('holds', 1), Promise.race([until('ends', 1), until('fitted', 4)])])
      await Promise.all([until('near', 1), people.change(ana, { weight: 70 })])
    })
    await change('somebody else', ({ people }) => people.change(people.humans.get('ana')!, { ...people.humans.get('ana')!.person, seed: 8 }))
  },
  async leaving(page, found, shot) {
    found.people['after others left'] = await page.evaluate(async () => {
      const { people, still, until } = (window as unknown as Tab).T, stop = new AbortController(), said = (why: unknown) => String(why)
      const nobody = people.add({ seed: 21 }, { id: 'nobody', signal: stop.signal }).then(() => 'came', said)
      // the body and the hair are here, and the clothes do not hang yet
      await until('made', 1)
      stop.abort('not wanted')
      // lids and clothes have not been learnt yet
      people.remove(await people.add({ seed: 22 }, { id: 'early' }))
      const changed = await people.add({ seed: 23 }, { id: 'changed' }), change = people.change(changed, { weight: 90 }).then(() => 'ended', said)
      await until('made', 4)
      people.remove(changed)
      const ends = [await nobody, await change]
      await people.add({ seed: 22 }, { id: 'last' })
      // of those who left, only the one who stayed to be changed may have learnt everything
      return { ...(await still(1)), ends: ends.join(', ') }
    })
    await shot('after others left')
    if (found.people['after others left'].ends !== 'not wanted, ended') found.problems.push(`leaving: ${found.people['after others left'].ends}`)
  },
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const visits = await Promise.all(packages.map(async (folder) => {
  const { address, end } = await serve(folder), found: Found = { costs: {}, people: {}, problems: [] }
  return { found, end, does: async (part: string) => {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 }, deviceScaleFactor: 1 }), problem = (why: string) => found.problems.push(`${part}: ${why}`)
    // without a graphics card and beside others a picture may take longer than the usual half minute
    page.setDefaultTimeout(180_000)
    page.on('pageerror', (e) => problem(e.message))
    page.on('console', (m) => (m.type() === 'error' || /humanbuilder3d/.test(m.text())) && !/favicon/.test(m.location().url) && problem(m.text()))
    try {
      await page.goto(address)
      await page.waitForFunction('window.T')
      let since = performance.now()
      await PARTS[part](page, found, async (name) => {
        console.log(`${basename(folder)}, ${name}: ${((performance.now() - since) / 1000).toFixed(0)} s`)
        since = performance.now()
        await page.evaluate(() => (window as unknown as Tab).T.drawing(true))
        await page.screenshot({ path: join(out, `${basename(folder)}, ${name}.png`) })
        await page.evaluate(() => (window as unknown as Tab).T.drawing(false))
      })
    } catch (why) { problem(String(why)) }
    await page.close()
  } }
}))
try {
  // both packages at once, so that whatever else the machine does holds both up alike
  await Promise.all(visits.flatMap(({ does }) => [does('one'), does('five').then(() => does('leaving'))]))
} finally {
  await browser.close()
  for (const { end } of visits) end()
}
const all = visits.map(({ found }) => found), problems = all.flatMap(({ problems }, i) => problems.map((one) => `${basename(packages[i])}, ${one}`))
all.forEach(({ costs }, i) => { for (const [name, table] of Object.entries(costs)) { console.log(`\n${basename(packages[i])}, ${name}`); console.table(table) } })
for (const name of new Set(all.flatMap(({ people }) => Object.keys(people)))) {
  const print = all[0].people[name] ?? {}, arrays = Object.keys(print).length, other = all[1]?.people[name]
  if (!arrays) problems.push(`${name}: nobody is there`)
  if (!all[1]) { console.log(`${name}: ${arrays} arrays`); continue }
  const differ = [...new Set([...Object.keys(print), ...Object.keys(other ?? {})])].filter((key) => print[key] !== other?.[key]), [a, b] = packages.map((folder) => join(out, `${basename(folder)}, ${name}.png`)).map((file) => (existsSync(file) ? readFileSync(file) : undefined)), same = !!a && !!b && a.equals(b)
  console.log(`${name}: ${arrays} arrays, ${differ.length} differ, ${same ? 'same picture' : a && b ? 'another picture' : 'a picture is missing'}`)
  if (differ.length || !same) problems.push(`${name} differs: ${differ.slice(0, 5).join('; ') || 'the picture'}`)
}
writeFileSync(join(out, 'found.json'), JSON.stringify({ packages, browser: browser.version(), found: all, problems }, null, 1))
console.log(problems.length ? `\n${problems.join('\n')}` : '\nnothing failed')
process.exitCode = problems.length ? 1 : 0
