/**
 * How many shader programs ten people in ten colors need, in WebGPU and in WebGL 2, and whether they look the same in every commit.
 *   node tools/clothes/colors.ts <folder> <commit>    counts, and takes the pictures; `.` stands for the files as they are now
 *   node tools/clothes/colors.ts <folder>             what is in the folder: the counts of every commit, and how far the pictures are apart; ends with 1 when any is
 * ONLY='ten gl' takes the runs whose name fits, so that several can go at once. The counts are the same with and without a graphics card; the milliseconds are not.
 *
 * alike    ten times the same person in the same clothes: what ten people need anyway
 * ten      the same person in ten pairs of colors
 * seeds    ten different people in what each took from the wardrobe
 * changed  the ten of `ten`, made in the colors of their neighbour and then given their own by people.change: the picture has to be that of `ten`
 * studio   other colors for somebody in `createStudio`: before its first picture, in a scene that was turned and moved, and beside hidden meshes without bones
 * swap     somebody else in the place of two of twelve in the studio, and other colors for them
 */
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'
import { writePng } from '../preview/png.ts'
import type { Count, Pictures } from './colors/look.ts'
import type { Dressing } from './colors/page.ts'
import type { Studio } from './colors/studio.ts'

interface Change { before: Count; after: Count; ms: number; stayed: boolean }
interface Result { run: string; commit: string; backend: string; browser: string; counts: Count[]; changes?: Change[]; views: string[]; problems: string[] }
const [folder, commit] = process.argv.slice(2), KEYS = ['programs', 'cloth', 'clothFragments', 'shaders', 'pipelines'] as const
if (!folder) throw new Error('node tools/clothes/colors.ts <folder> [commit]')
const RUNS = ['gpu', 'gl'].flatMap((card) => (['alike', 'ten', 'seeds', 'changed', 'studio', 'swap'] as const).map((how) => ({ how, card, name: `${how} ${card}` }))).filter(({ name }) => new RegExp(process.env.ONLY ?? '').test(name))
const copies = resolve('out', `colors-${process.pid}`)
/** The library as it is in a commit, with the page of today. */
async function serve(commit: string) {
  let root = resolve('.')
  if (commit !== '.') {
    root = resolve(copies, 'code')
    mkdirSync(root, { recursive: true })
    execFileSync('tar', ['-x', '-C', root], { input: execFileSync('git', ['archive', commit], { maxBuffer: 2 ** 31 - 1 }) })
    symlinkSync(resolve('node_modules'), `${root}/node_modules`)
    cpSync('tools/clothes/colors', `${root}/tools/clothes/colors`, { recursive: true })
  }
  // a package found halfway is packed anew, and the page would get a second copy of three.js
  const server = await createServer({ root, configFile: false, cacheDir: resolve(copies, 'vite'), optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' })
  await server.listen()
  return server
}

async function read(browser: Browser, address: string, { how, card, name }: (typeof RUNS)[number]): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 }), problems: string[] = []
  page.setDefaultTimeout(1_200_000)
  // reading a picture back holds the card up, and the browser says so
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GL Driver Message')) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  await page.addInitScript(() => {
    const asked = ((globalThis as any).ASKED = { shaders: 0, pipelines: 0, sent: 0 })
    const counts = (of: any, names: string[], what: keyof typeof asked) => { for (const name of of ? names : []) { const real = of.prototype[name]; of.prototype[name] = function (...a: unknown[]) { asked[what]++; return real.apply(this, a) } } }
    counts((globalThis as any).GPUDevice, ['createShaderModule'], 'shaders')
    counts((globalThis as any).GPUDevice, ['createRenderPipeline', 'createRenderPipelineAsync'], 'pipelines')
    counts(WebGL2RenderingContext, ['compileShader'], 'shaders')
    counts(WebGL2RenderingContext, ['linkProgram'], 'pipelines')
    counts(Worker, ['postMessage'], 'sent')
  })
  try {
    const inStudio = how === 'studio' || how === 'swap'
    await page.goto(`${address}tools/clothes/colors/${inStudio ? 'studio' : 'index'}.html?${card}`)
    await page.waitForFunction('window.colors?.ready').catch((e) => { throw new Error(problems.join('\n') || e.message) })
    let backend: string, counts: Count[], changes: Change[] | undefined, pictures: Pictures
    if (inStudio) ({ backend, counts, pictures } = await page.evaluate((how) => (window as unknown as { colors: Studio }).colors.play(how), how))
    else {
      const does = <T>(what: (page: Dressing) => T) => page.evaluate(`(${what})(window.colors)`) as Promise<Awaited<T>>
      backend = await does((page) => page.backend)
      counts = await (how === 'changed' ? does((page) => page.dress('ten', 1)) : how === 'ten' ? does((page) => page.dress('ten')) : how === 'alike' ? does((page) => page.dress('alike')) : does((page) => page.dress('seeds')))
      if (how === 'changed') changes = await does((page) => page.recolor())
      pictures = await does((page) => page.pictures())
    }
    for (const [view, { width, height, rgba }] of Object.entries(pictures)) {
      const from = Buffer.from(rgba, 'base64'), rgb = Buffer.alloc(width * height * 3)
      for (let i = 0; i < width * height; i++) from.copy(rgb, i * 3, i * 4, i * 4 + 3)
      writePng(`${folder}/${how}-${card}-${view}-${label}.png`, width, height, rgb)
    }
    const result: Result = { run: name, commit: label, backend, browser: browser.version(), counts, changes, views: Object.keys(pictures), problems: [...new Set(problems)] }
    writeFileSync(`${folder}/${how}-${card}-${label}.json`, JSON.stringify(result, null, 1))
    tell(result)
  } finally {
    await page.close()
  }
}
function tell({ run, commit, backend, counts, changes, problems }: Result) {
  console.log(`${run}, ${commit}, on ${backend}`)
  for (const key of KEYS) console.log(`  ${key.padEnd(15)} ${counts.map((c) => c[key]).join(' ')}   ${counts.at(-1)![key] - counts[1][key]} more after the first`)
  const sum = (key: keyof Count) => changes!.reduce((n, c) => n + c.after[key] - c.before[key], 0)
  if (changes) console.log(`  ten changes     ${sum('shaders')} shaders compiled, ${sum('pipelines')} pipelines, ${sum('sent')} messages to the workers, ${changes.filter((c) => c.stayed).length} of 10 kept their body, ms ${changes.map((c) => Math.round(c.ms)).join(' ')}`)
  if (problems.length) console.log(`  said: ${problems.slice(0, 3).join('\n        ')}`)
}
/** The pixels of a picture of `writePng`, which writes every row as it is, behind one byte. */
function pixels(path: string): Buffer {
  const file = readFileSync(path), width = file.readUInt32BE(16), height = file.readUInt32BE(20), parts: Buffer[] = []
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) if (file.toString('ascii', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)))
  const rows = inflateSync(Buffer.concat(parts)), wide = width * 3 + 1
  return Buffer.concat(Array.from({ length: height }, (_, y) => rows.subarray(y * wide + 1, (y + 1) * wide)))
}
/** How many pixels differ, by how much the worst does, and how many colors there are at all: an empty picture is no proof. */
const differ = (a: Buffer, b: Buffer) => {
  let pixels = 0, most = 0
  const colors = new Set<number>()
  for (let i = 0; i < a.length; i += 3) {
    const by = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]))
    if (by) pixels++
    most = Math.max(most, by)
    colors.add((a[i] << 16) | (a[i + 1] << 8) | a[i + 2])
  }
  return { pixels, most, of: a.length / 3, colors: colors.size }
}

const label = commit === '.' ? 'now' : commit
if (commit) {
  mkdirSync(folder, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    const server = await serve(commit)
    try { for (const run of RUNS) await read(browser, server.resolvedUrls!.local[0], run) } finally { await server.close() }
  } finally {
    await browser.close()
    rmSync(copies, { recursive: true, force: true })
  }
} else {
  const all = readdirSync(folder).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${folder}/${f}`, 'utf8')) as Result), of = ({ run, commit }: Result, view: string) => pixels(`${folder}/${run.replace(' ', '-')}-${view}-${commit}.png`)
  all.forEach(tell)
  let wrong = all.some(({ problems }) => problems.length)
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) if (a.run.replace('changed', 'ten') === b.run.replace('changed', 'ten') && (a.run === b.run || a.commit === b.commit)) for (const view of a.views) {
    const { pixels, most, of: many, colors } = differ(of(a, view), of(b, view))
    wrong ||= pixels > 0
    console.log(`${view.padEnd(7)}  ${a.run} ${a.commit} against ${b.run} ${b.commit}: ${pixels} of ${many} pixels differ, by ${most} of 255 at most; ${colors} colors in it`)
  }
  process.exitCode = wrong ? 1 : 0
}
