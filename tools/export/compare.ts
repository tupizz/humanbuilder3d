/** node tools/export/compare.ts [--blink] [names...] */
import { existsSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

// --page takes the names produced by wardrobe.ts and never reads out/before.
if (process.argv[2] === '--page') {
  const { comparePage } = await import('./page.ts')
  await comparePage(process.argv.slice(3), false)
  process.exit(0)
}

const list = process.argv.slice(2)
const mode = list[0]?.startsWith('--') ? list.shift()!.slice(2) : 'compare'
const cases = list.length ? list : ['sample-01', 'sample-02', 'sample-03', 'sample-05', 'sample-06', 'sample-08', 'laugh']
const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    for (const name of cases) {
      for (const dir of ['before', 'pr']) if (!existsSync('out/' + dir + '/' + name + '.glb')) throw new Error('Missing ' + dir + '/' + name + '.glb')
      const page = await browser.newPage({ viewport: { width: 432, height: mode === 'blink' ? 230 : 600 } })
      const errors: string[] = []
      page.on('pageerror', e => { errors.push(e.message); console.error(e.stack) })
      page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0, 400)) })
      await page.goto(server.resolvedUrls!.local[0] + 'tools/export/studio.html?model=' + encodeURIComponent(name))
      await page.waitForFunction('typeof window.comparisons === "function"', undefined, { timeout: 180_000 })
      const { frames, reference, rows, poses } = await page.evaluate(mode => (window as unknown as {
        comparisons(mode: string): Promise<{ frames: Record<string, string>; reference: { maxMM: number }; poses: Record<string, unknown>; rows: unknown[] }>
      }).comparisons(mode), mode)
      if (errors.length) throw new Error(errors.join('\n'))
      if (reference.maxMM > 0.01) throw new Error('Joint displacement ' + reference.maxMM + ' mm')
      const pose = name === 'laugh' ? 'laugh' : 'stand'
      if (mode === 'compare') writeFileSync('out/pr/' + name + '-' + pose + '.joints.json', JSON.stringify(reference, null, 2))
      for (const [view, data] of Object.entries(poses)) if (view !== 'far') {
        writeFileSync('out/pr/' + name + '-' + view + '.joints.json', JSON.stringify(data, null, 2))
      }
      if (rows.length) writeFileSync('out/pr/' + name + '-' + mode + '.json', JSON.stringify(rows, null, 2))
      for (const [kind, data] of Object.entries(frames)) {
        const bytes = Buffer.from(data, 'base64')
        if (bytes.readUInt32BE(16) !== 1296 || bytes.length < 10000) throw new Error('Empty or reduced comparison ' + kind)
        writeFileSync('out/pr/' + name + '-' + kind + '.png', bytes)
      }
      console.log(name, Object.keys(frames), reference.maxMM, 'mm')
      await page.close()
    }
  } finally { await browser.close() }
} finally { await server.close() }
