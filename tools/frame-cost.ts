/**
 * node tools/frame-cost.ts <before> <after> : what a frame of the page costs in two commits, on this computer.
 * Person tab, walking, life tab, and life tab with ten people, each with WebGPU and with ?gl=1. Needs a graphics card: numbers from a computer without one mean nothing.
 * SECONDS=4 of every reading and ROUNDS=2 of both commits, every other round the other way about; ONLY='person' takes the pages whose name fits.
 * One page after another, and nothing else may be drawing meanwhile.
 *
 * frame  from one picture to the next with nothing holding it back, so whichever is slower, processor or card
 * cpu    inside renderer.render, on the processor
 * card   on the graphics card, shadow and picture together; `-` where the browser does not tell
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'

interface Reading { frame: number[]; cpu: number[]; card: number[]; programs: number; calls: number; triangles: number; backend: string }

const commits = process.argv.slice(2), seconds = Number(process.env.SECONDS ?? 4), rounds = Number(process.env.ROUNDS ?? 2)
if (commits.length !== 2) throw new Error('node tools/frame-cost.ts <before> <after>')
const PAGES = Object.entries({ person: 'view=person&do=walk', life: 'view=life', ten: 'view=life&measure=10' }).flatMap(([name, query]) => ['', '&gl=1'].map((gl) => ({ name: `${name}${gl ? ' gl=1' : ''}`, query: `${query}${gl}` }))).filter(({ name }) => new RegExp(process.env.ONLY ?? '').test(name))
const at = (list: number[], share: number) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * share)] ?? NaN
const ms = (value: number) => (Number.isNaN(value) ? '-' : value.toFixed(2)).padStart(7)

const copies = resolve('out', `frame-cost-${process.pid}`)
/** The page as it is in a commit, served from a copy of its own. */
async function serve(commit: string, name: string) {
  const root = resolve(copies, name)
  mkdirSync(root, { recursive: true })
  execFileSync('tar', ['-x', '-C', root], { input: execFileSync('git', ['archive', commit], { maxBuffer: 2 ** 31 - 1 }) })
  symlinkSync(resolve('node_modules'), `${root}/node_modules`)
  const server = await createServer({ root, configFile: `${root}/vite.config.ts`, cacheDir: `${root}/.vite`, optimizeDeps: { entries: ['index.html'] }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
  await server.listen()
  return server
}

async function read(browser: Browser, url: string): Promise<Reading> {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), problems: string[] = []
  page.setDefaultTimeout(600000)
  page.on('pageerror', (e) => problems.push(String(e)))
  // three.js shows its renderer to whoever listens here
  await page.addInitScript(() => {
    const w = window as any
    w.COST = { frame: [], cpu: [], card: [], on: false }
    ;(w.__THREE_DEVTOOLS__ ??= new EventTarget()).addEventListener('observe', ({ detail: r }: any) => {
      if (!r.isWebGPURenderer || w.RENDERER) return
      w.RENDERER = r
      const render = r.render.bind(r), { COST } = w
      let last = 0, inside = false
      r.render = (...a: unknown[]) => {
        // the shadow map is drawn by a render within the render: one frame
        if (inside) return render(...a)
        if (!COST.on) return (last = 0), render(...a)
        const start = performance.now(), timer = r.backend.beginTimer()
        if (last) COST.frame.push(start - last)
        last = start
        inside = true
        try { render(...a) } finally { inside = false }
        COST.cpu.push(performance.now() - start)
        if (timer) void r.backend.endTimer(timer).then((t: { delta: number } | null) => t && COST.card.push(t.delta))
      }
    })
  })
  try {
    await page.goto(url)
    await page.waitForFunction('window.PERSON && window.READY')
    // still when nobody new has come for two seconds: hair and clothes arrive after the first picture
    await page.evaluate(async () => {
      const { RENDERER: r } = window as any
      for (let same = 0, was = -1; same < 4; same = r.info.memory.programs === was ? same + 1 : 0, was = r.info.memory.programs) await new Promise((go) => setTimeout(go, 500))
    })
    const reading = await page.evaluate(async (time) => {
      const { COST, RENDERER: r } = window as any
      COST.on = true
      await new Promise((go) => setTimeout(go, time))
      COST.on = false
      await new Promise((go) => setTimeout(go, 500))
      return { ...COST, programs: r.info.memory.programs, calls: r.info.render.drawCalls, triangles: r.info.render.triangles, backend: r.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2' }
    }, seconds * 1000)
    if (problems.length) throw new Error(problems.join('\n'))
    return reading
  } finally {
    await page.close()
  }
}

const servers = [await serve(commits[0], 'before'), await serve(commits[1], 'after')]
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
try {
  console.log(`before ${commits[0]}, after ${commits[1]}; milliseconds, middle and worst twentieth`)
  for (const { name, query } of PAGES) {
    const all: Reading[][] = [[], []]
    for (let i = 0; i < rounds; i++) for (const side of i % 2 ? [1, 0] : [0, 1]) all[side].push(await read(browser, `${servers[side].resolvedUrls!.local[0]}?${query}`))
    all.forEach((list, side) => {
      const of = (key: 'frame' | 'cpu' | 'card') => { const every = list.flatMap((one) => one[key]); return `${key} ${ms(at(every, 0.5))} ${ms(at(every, 0.95))}` }
      const told = (key: 'programs' | 'calls' | 'triangles') => `${key} ${[...new Set(list.map((one) => one[key]))].join(' or ')}`
      console.log([name.padEnd(12), ['before', 'after '][side], of('frame'), of('cpu'), of('card'), told('programs'), told('calls'), told('triangles'), list[0].backend, `${list.reduce((sum, one) => sum + one.cpu.length, 0)} frames`].join('  '))
    })
  }
} finally {
  await browser.close()
  for (const server of servers) await server.close()
  rmSync(copies, { recursive: true, force: true })
}
