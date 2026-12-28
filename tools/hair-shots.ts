/**
 * node tools/hair-shots.ts <set>[,<set>] [--gl] [--dry] : pictures from the hair bench in headless Chromium on the GPU.
 * A set is one of tools/hair-sets.ts; contact sheets and a report land in out/hair/. The set `numbers` measures: growth, drawing, flicker.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import sets, { HEADS, type Cell, type Sheet } from './hair-sets.ts'

async function bench(width = 390, height = 440, scale = 2) {
  const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
  await server.listen()
  const base = server.resolvedUrls!.local[0]
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  const problems: string[] = []
  const open = async (query = '', size = { width, height }, ratio = scale) => {
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: ratio })
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(m.text()))
    page.on('pageerror', (e) => problems.push(String(e)))
    await page.goto(`${base}src/viewer/hair/lab.html${query}`)
    await page.waitForFunction('window.LAB && window.READY', undefined, { timeout: 90000 })
    return page
  }
  return { base, browser, open, problems, close: async () => (await browser.close(), await server.close()) }
}

async function take(page: Page, cell: Cell, last: { key: string; info?: unknown }) {
  const key = cell.query + JSON.stringify(cell.build ?? {})
  if (key !== last.key) {
    last.info = await page.evaluate(([q, build]) => (window as any).LAB.person(q, build), [cell.query, cell.build ?? {}] as const)
    last.key = key
  }
  await page.evaluate((shot) => ((window as any).LAB.aim(shot), (window as any).LAB.frames(3)), cell.shot)
  return page.screenshot()
}

/** Puts pictures side by side, each with a small label. */
async function contact(browser: Awaited<ReturnType<typeof bench>>['browser'], cells: { png: Buffer; label?: string }[], columns: number, width: number, path: string) {
  const page = await browser.newPage({ viewport: { width: columns * width, height: 200 } })
  await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${columns},${width}px);font:13px sans-serif">${cells.map((c) => `<figure style="margin:0;position:relative"><img width="${width}" style="display:block" src="data:image/png;base64,${c.png.toString('base64')}"><figcaption style="position:absolute;left:6px;top:4px">${c.label ?? ''}</figcaption></figure>`).join('')}`)
  await page.screenshot({ path, fullPage: true })
  await page.close()
}


async function sheets(list: Sheet[], query = '') {
  mkdirSync('out/hair', { recursive: true })
  const b = await bench()
  const report: Record<string, unknown> = {}
  try {
    const page = await b.open(query)
    report.backend = await page.evaluate('window.LAB.backend')
    for (const sheet of list) {
      if (sheet.size) await page.setViewportSize({ width: sheet.size[0], height: sheet.size[1] })
      const last: { key: string; info?: unknown } = { key: '' }
      const shots = []
      for (const cell of sheet.cells) {
        shots.push({ png: await take(page, cell, last), label: cell.label })
        report[`${sheet.name} ${cell.label ?? cell.query}`] = last.info
        if (!cell.build?.bald) report[`L* ${sheet.name} ${cell.label ?? cell.query} ${JSON.stringify(cell.shot)}`] = await page.evaluate(() => (window as any).LAB.lightness())
      }
      await contact(b.browser, shots, sheet.columns, sheet.cell, `out/hair/${sheet.name}${query ? '-gl' : ''}.png`)
    }
  } finally {
    report.problems = [...new Set(b.problems)].slice(0, 12)
    writeFileSync('out/hair/report.json', JSON.stringify(report, null, 1))
    console.log(JSON.stringify(report.problems), report.backend)
    await b.close()
  }
}

/** Growth, drawing and flicker of the three heads in numbers. */
async function numbers(query: string) {
  mkdirSync('out/hair', { recursive: true })
  const b = await bench()
  const report: Record<string, unknown> = {}
  try {
    const page = await b.open(query)
    report.backend = await page.evaluate('window.LAB.backend')
    for (const [name, who] of Object.entries(HEADS)) {
      const grow = await page.evaluate((q) => (window as any).LAB.grow(q), who)
      const made = await page.evaluate((q) => (window as any).LAB.person(q), who)
      const measure = async (focus: string) => ({
        flicker: await page.evaluate((focus) => (window as any).LAB.flicker({ focus, azimuth: 10 }), focus),
        gpuMs: await page.evaluate((focus) => ((window as any).LAB.aim({ focus, azimuth: 10 }), (window as any).LAB.gpu()), focus),
      })
      const near = await measure('head'), far = await measure('person')
      const l = await page.evaluate(() => ((window as any).LAB.aim({ azimuth: 10 }), (window as any).LAB.lightness()))
      await page.evaluate((q) => (window as any).LAB.person(q, { bald: true }), who)
      const bald = await page.evaluate(() => ((window as any).LAB.aim({ focus: 'head', azimuth: 10 }), (window as any).LAB.gpu()))
      report[name] = { lightness: l, triangles: made.triangles, megabytes: made.megabytes, grow, near, far, baldGpuMs: bald }
    }
  } finally {
    report.problems = [...new Set(b.problems)].slice(0, 12)
    writeFileSync(`out/hair/numbers${query ? '-gl' : ''}.json`, JSON.stringify(report, null, 1))
    console.log(JSON.stringify(report, null, 1))
    await b.close()
  }
}

const backend = process.argv.includes('--gl') ? '?gl=1' : ''
const names = (process.argv[2] ?? 'first').split(','), list = names.filter((name) => name !== 'numbers').flatMap(sets)
if (process.argv.includes('--dry')) console.log(list.map((s) => `${s.name}: ${s.cells.length}`).join('\n'))
else {
  if (list.length) await sheets(list, backend)
  if (names.includes('numbers')) await numbers(backend)
}
