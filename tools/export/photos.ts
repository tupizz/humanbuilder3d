/** node tools/export/photos.ts [--before] [model:pose ...] */
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const shots = process.argv.slice(2), before = shots[0] === '--before'
if (before) shots.shift()
const todo = shots.length ? shots : ['stand:stand', 'stand:walk', 'armsUp:armsUp', 'laugh:laugh']
const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
try {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
  try {
    const width = 560, height = 780
    const page = await browser.newPage({ viewport: { width, height } })
    const pair = await browser.newPage({ viewport: { width: width * 2, height } })
    const errors: string[] = []
    page.on('pageerror', e => { errors.push(e.message); console.error(e.stack) })
    page.on('console', m => { if (m.type() === 'error') console.error(m.text().slice(0, 600)) })
    page.setDefaultTimeout(180000)
    let last = ''
    for (const item of todo) {
      const [file, pose] = item.split(':'), stem = 'out/pr/' + file + '-' + pose
      if (file !== last) {
        await page.goto(server.resolvedUrls!.local[0] + 'tools/export/studio.html?model=' + encodeURIComponent(file) + (before ? '&before' : ''))
        await page.waitForFunction('typeof window.show === "function"')
        last = file
      }
      const pictures = []
      for (const exported of [false, true]) {
        const result = await page.evaluate(([name, next]) => (window as unknown as { show(n: string, b: boolean): Promise<{ maxMM: number }> }).show(name, next), [pose, exported] as const)
        if (result.maxMM > 0.01 || errors.length) throw new Error(JSON.stringify({ ...result, errors }))
        if (exported) {
          // A manually rotated jaw is a viewer test. It has no animation track for the import scripts.
          writeFileSync(stem + (pose === 'jawBone' ? '.pose.json' : '.joints.json'), JSON.stringify(result, null, 2))
          console.log(stem, result.maxMM, 'mm')
        }
        pictures.push((await page.screenshot()).toString('base64'))
      }
      await pair.setContent('<style>body{margin:0;display:flex}</style>' + pictures.map(p => '<img src="data:image/png;base64,' + p + '">').join(''))
      await pair.screenshot({ path: stem + (before ? '-before-after.png' : '.png') })
    }
  } finally { await browser.close() }
} finally { await server.close() }
