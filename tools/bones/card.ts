/**
 * What joints and weights take on the graphics card, whether another person needs another shader program for them, and whether people look the same in every commit.
 *   node tools/bones/card.ts <folder> <commit>    draws, counts and takes the pictures; `.` stands for the files as they are now
 *   node tools/bones/card.ts <folder>             compares what is in the folder; ends with 1 when a program is added, something complains, or a picture differs by more than an edge
 * ONLY='people gl' takes the runs whose name fits, so that several can go at once: people, near, studio and crowd, and every kind of hair in locks, coils and faces, each on gpu and gl.
 * Without a graphics card the counts, bytes and formats are the same, and times mean nothing; SO_NA_FOTO=0 keeps the pictures large on the machine of the agents.
 */
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'
import { writePng } from '../preview/png.ts'
import type { Told } from './card/page.ts'

interface Result { run: string; commit: string; backend: string; browser: string; asked: { bones: Record<string, number>; buffers: number }; told: Omit<Told, 'pictures'>; problems: string[] }
const [folder, commit] = process.argv.slice(2)
if (!folder) throw new Error('node tools/bones/card.ts <folder> [commit]')
const RUNS = ['gpu', 'gl'].flatMap((card) => ['people', 'near', 'studio', 'crowd', 'locks', 'coils', 'faces'].map((how) => ({ how, card, name: `${how} ${card}` }))).filter(({ name }) => new RegExp(process.env.ONLY ?? '').test(name))
const copies = resolve('out', `card-${process.pid}`), label = commit === '.' ? 'now' : commit, say = (o: object) => Object.entries(o).map(([k, v]) => `${k} ${v}`).join(', ')
/** The library as it is in a commit, with the page of today. */
async function serve(commit: string) {
  let root = resolve('.')
  if (commit !== '.') {
    root = resolve(copies, 'code')
    mkdirSync(root, { recursive: true })
    execFileSync('tar', ['-x', '-C', root], { input: execFileSync('git', ['archive', commit], { maxBuffer: 2 ** 31 - 1 }) })
    symlinkSync(resolve('node_modules'), `${root}/node_modules`)
    cpSync('tools/bones/card', `${root}/tools/bones/card`, { recursive: true })
  }
  // a package found halfway is packed anew, and the page would get a second copy of three.js
  const server = await createServer({ root, configFile: false, cacheDir: resolve(copies, 'vite'), optimizeDeps: { entries: [], include: ['three', 'three/webgpu', 'three/tsl', 'three/addons/controls/OrbitControls.js'], noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' })
  await server.listen()
  return server
}

async function read(browser: Browser, address: string, { how, card, name }: (typeof RUNS)[number]): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 640, height: 720 }, deviceScaleFactor: 1 }), problems: string[] = []
  page.setDefaultTimeout(1_500_000)
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.stack ?? e.message))
  await page.addInitScript(() => {
    const asked = ((globalThis as any).ASKED = { shaders: 0, pipelines: 0, bones: {} as Record<string, number>, buffers: 0 }), note = (what: string) => void (asked.bones[what] = (asked.bones[what] ?? 0) + 1)
    const tells = (of: any, names: string[], tell: (...a: any[]) => void) => { for (const name of of ? names : []) { const real = of.prototype[name]; of.prototype[name] = function (...a: unknown[]) { tell(...a); return real.apply(this, a) } } }
    tells((globalThis as any).GPUDevice, ['createShaderModule'], () => asked.shaders++)
    tells((globalThis as any).GPUDevice, ['createRenderPipeline', 'createRenderPipelineAsync'], ({ vertex: { buffers = [] } }) => {
      asked.pipelines++
      asked.buffers = Math.max(asked.buffers, buffers.length)
      // four whole numbers and four shares: nothing else on a person has these
      for (const { arrayStride, attributes } of buffers) for (const { format } of attributes) if (/^uint|norm|^float32x4/.test(format)) note(`${format} every ${arrayStride}`)
    })
    tells(WebGL2RenderingContext, ['compileShader'], () => asked.shaders++)
    tells(WebGL2RenderingContext, ['linkProgram'], () => asked.pipelines++)
    const TYPES: Record<number, string> = { 5120: 'int8', 5121: 'uint8', 5122: 'int16', 5123: 'uint16', 5125: 'uint32', 5126: 'float32' }
    tells(WebGL2RenderingContext, ['vertexAttribIPointer'], (_, size, type, stride) => note(`whole ${TYPES[type]}x${size} every ${stride}`))
    tells(WebGL2RenderingContext, ['vertexAttribPointer'], (_, size, type, normal, stride) => size === 4 && note(`${normal ? 'share ' : ''}${TYPES[type]}x${size} every ${stride}`))
  })
  try {
    await page.goto(`${address}tools/bones/card/index.html?${card}`)
    await page.waitForFunction('window.card?.ready').catch((e) => { throw new Error(problems.join('\n') || e.message) })
    const { pictures, ...told } = await page.evaluate((how) => window.card.run(how), how).catch((e) => { throw new Error([...problems, e.message].join('\n')) })
    for (const [view, { width, height, rgba }] of Object.entries(pictures)) {
      const from = Buffer.from(rgba, 'base64'), rgb = Buffer.alloc(width * height * 3)
      for (let i = 0; i < width * height; i++) from.copy(rgb, i * 3, i * 4, i * 4 + 3)
      writePng(`${folder}/${how}-${card}-${view.replaceAll(' ', '-')}-${label}.png`, width, height, rgb)
    }
    const { backend, asked } = await page.evaluate(() => ({ backend: window.card.backend, asked: window.card.asked() }))
    const result: Result = { run: name, commit: label, backend, browser: browser.version(), asked, told, problems: [...new Set(problems)] }
    writeFileSync(`${folder}/${how}-${card}-${label}.json`, JSON.stringify(result, null, 1))
    tell(result)
  } finally {
    await page.close()
  }
}
function tell({ run, commit, backend, asked, told: { counts, bytes, share }, problems }: Result) {
  console.log(`${run}, ${commit}, on ${backend}: at most ${asked.buffers} vertex buffers; ${say(asked.bones)}`)
  for (const [name, n] of Object.entries(counts ?? {})) console.log(`  ${name.padEnd(20)} ${say(n)}`)
  for (const [name, b] of Object.entries(bytes ?? {})) console.log(`  ${name.padEnd(20)} ${b.points} points, joints ${b.joints} and weights ${b.weights} bytes, ${b.all} in all in ${b.buffers} buffers`)
  if (share) console.log(`  shares of the hair    ${say(share)}`)
  if (problems.length) console.log(`  said: ${problems.slice(0, 4).join('\n        ')}`)
}
/** What the browser says, without the address of the canvas, which is another in every run. */
const plain = (said: string): string => said.replace(/0x[0-9a-f]+/g, '')
/** The pixels of a picture of `writePng`, which writes every row as it is, behind one byte. */
function pixels(path: string): Buffer {
  const file = readFileSync(path), width = file.readUInt32BE(16), height = file.readUInt32BE(20), parts: Buffer[] = []
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) if (file.toString('ascii', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)))
  const rows = inflateSync(Buffer.concat(parts)), wide = width * 3 + 1
  return Buffer.concat(Array.from({ length: height }, (_, y) => rows.subarray(y * wide + 1, (y + 1) * wide)))
}
/** How many pixels differ at all and by more than an eighth of the range, by how much the worst does, the mean over the picture, and how many colors there are: an empty picture is no proof. */
function differ(a: Buffer, b: Buffer) {
  let any = 0, much = 0, most = 0, sum = 0
  const colors = new Set<number>()
  for (let i = 0; i < a.length; i += 3) {
    const by = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]))
    any += +(by > 0)
    much += +(by > 32)
    most = Math.max(most, by)
    sum += by
    colors.add((a[i] << 16) | (a[i + 1] << 8) | a[i + 2])
  }
  return { any, much, most, mean: (sum * 3) / a.length, of: a.length / 3, colors: colors.size }
}

mkdirSync(folder, { recursive: true })
if (commit) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    const server = await serve(commit)
    try { for (const run of RUNS) await read(browser, server.resolvedUrls!.local[0], run) } finally { await server.close() }
  } finally {
    await browser.close()
    rmSync(copies, { recursive: true, force: true })
  }
} else {
  const files = readdirSync(folder), results = files.filter((f) => f.endsWith('-now.json')).map((f) => JSON.parse(readFileSync(`${folder}/${f}`, 'utf8')) as Result)
  let bad = !results.length
  for (const now of results) {
    const at = now.run.replace(' ', '-'), before = files.filter((f) => f.startsWith(`${at}-`) && f.endsWith('.json') && !f.endsWith('-now.json')).map((f) => JSON.parse(readFileSync(`${folder}/${f}`, 'utf8')) as Result)
    for (const was of before) {
      tell(was)
      tell(now)
      const added = Object.entries(now.told.counts ?? {}).filter(([k, n]) => n.programs > was.told.counts![k].programs || n.shaders > was.told.counts![k].shaders || n.pipelines > was.told.counts![k].pipelines).map(([k]) => k), known = was.problems.map(plain), fresh = now.problems.filter((p) => !known.includes(plain(p)))
      if (now.told.counts) console.log(`  -> ${added.length ? `MORE PROGRAMS at: ${added.join(', ')}` : 'no program, shader or pipeline more at any step'}`)
      if (fresh.length) console.log(`  -> NEW COMPLAINTS: ${fresh.join('\n     ')}`)
      bad ||= added.length > 0 || fresh.length > 0
      for (const file of files.filter((f) => f.startsWith(`${at}-`) && f.endsWith('-now.png'))) {
        const old = file.replace(/now\.png$/, `${was.commit}.png`)
        if (!existsSync(`${folder}/${old}`)) { console.log(`  ${file}: NO PICTURE from ${was.commit}`); bad = true; continue }
        const [a, b] = [old, file].map((f) => pixels(`${folder}/${f}`)), d = differ(a, b), wide = readFileSync(`${folder}/${file}`).readUInt32BE(16), off = d.colors < 500 || d.much > d.of * 0.0005 || d.mean > 0.25
        console.log(`  ${file.replace('-now.png', '').padEnd(34)} ${d.any} of ${d.of} pixels differ, ${d.much} by more than 32 of 255, the worst by ${d.most}, mean ${d.mean.toFixed(4)}, ${d.colors} colors${off ? '  NOT THE SAME' : ''}`)
        bad ||= off
        // where they differ, eight times as bright, for whoever has to look
        writePng(`${folder}/${file.replace(/now\.png$/, 'differs.png')}`, wide, a.length / 3 / wide, Buffer.from(a.map((v, i) => Math.min(255, Math.abs(v - b[i]) * 8))))
      }
    }
  }
  process.exitCode = bad ? 1 : 0
}
