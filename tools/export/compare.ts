/** node tools/export/compare.ts [names...] */
import { existsSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const list = process.argv.slice(2)
const cases = list.length ? list : ['sample-01', 'sample-02', 'sample-03', 'sample-05', 'sample-06', 'sample-08', 'laugh']
const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    for (const name of cases) {
      for (const dir of ['before', 'pr']) if (!existsSync('out/' + dir + '/' + name + '.glb')) throw new Error('Missing ' + dir + '/' + name + '.glb')
      const page = await browser.newPage({ viewport: { width: 432, height: 600 } })
      const errors: string[] = []
      page.on('pageerror', e => { errors.push(e.message); console.error(e.stack) })
      page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0, 400)) })
      await page.goto(server.resolvedUrls!.local[0] + 'tools/export/studio.html?model=' + encodeURIComponent(name))
      await page.waitForFunction('typeof window.comparisons === "function"', undefined, { timeout: 180_000 })
      const { frames, reference } = await page.evaluate(() => (window as unknown as {
        comparisons(): Promise<{ frames: Record<string, string>; reference: { maxMM: number } }>
      }).comparisons())
      if (errors.length) throw new Error(errors.join('\n'))
      if (reference.maxMM > 0.01) throw new Error('Joint displacement ' + reference.maxMM + ' mm')
      const pose = name === 'laugh' ? 'laugh' : 'stand'
      writeFileSync('out/pr/' + name + '-' + pose + '.joints.json', JSON.stringify(reference, null, 2))
      for (const [kind, data] of Object.entries(frames)) {
        const bytes = Buffer.from(data, 'base64')
        if (bytes.readUInt32BE(16) !== 1296 || bytes.length < 25000) throw new Error('Empty or reduced comparison ' + kind)
        writeFileSync('out/pr/' + name + '-' + kind + '.png', bytes)
      }
      console.log(name, Object.keys(frames), reference.maxMM, 'mm')
      await page.close()
    }
  } finally { await browser.close() }
} finally { await server.close() }
