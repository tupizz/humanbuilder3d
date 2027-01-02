/** Run the studio without an earlier GLB. Matched cameras for a contact sheet,
 * optional details and a real-time walk sampled from the GLB timeline. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

interface Result { pictures: Record<string, string>; references: Record<string, unknown>; maxMM: number }

export async function comparePage(names: string[], movie: boolean) {
  const distant = names.includes('--far')
  names = names.filter(n => n !== '--far')
  const folder = 'out/pr/wardrobe'
  const server = await createServer({ optimizeDeps: { entries: ['tools/export/studio.html'] }, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' })
  await server.listen()
  try {
    const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
    try {
      for (const name of names.length ? names : ['3-summer', '3-winter']) {
        const details = ['3-summer', '3-winter', '15-summer', '15-winter', '12-winter', '3-knit', '3-hiking'].includes(name)
        const page = await browser.newPage({ viewport: { width: 400, height: 480 } })
        const errors: string[] = []
        page.on('pageerror', e => { errors.push(e.message); console.error(e.stack) })
        page.on('console', e => { if (e.type() === 'error') console.error(e.text().slice(0, 500)) })
        await page.goto(server.resolvedUrls!.local[0] + 'tools/export/studio.html?wardrobe&model=wardrobe/' + encodeURIComponent(name))
        await page.waitForFunction('typeof window.wardrobe === "function"', undefined, { timeout: 180_000 })
        const run = async (mode: string) => {
          const { pictures, references, maxMM } = await page.evaluate(mode => (window as unknown as {
            wardrobe(mode: string): Promise<Result>
          }).wardrobe(mode), mode)
          if (maxMM > 0.01 || errors.length) throw new Error(JSON.stringify({ name, maxMM, errors }))
          const stem = folder + '/' + name
          const frames = 'out/walk/' + name
          if (movie) mkdirSync(frames, { recursive: true })
          for (const [key, data] of Object.entries(pictures)) {
            const bytes = Buffer.from(data, 'base64')
            if (bytes.length < 4000) throw new Error('Empty view ' + key)
            writeFileSync((movie ? frames + '/' : stem + '-') + key + '.png', bytes)
          }
          for (const [key, ref] of Object.entries(references)) writeFileSync(stem + '-' + key + '.joints.json', JSON.stringify(ref))
          if (movie) execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-threads', '1', '-framerate', '30', '-i', frames + '/%03d.png',
            '-frames:v', String(Object.keys(pictures).length), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '15', '-threads', '2', stem + '-walk.mp4'])
          console.log(name, mode, Object.keys(pictures).length, 'images, maximum joint error', maxMM, 'mm')
        }
        if (movie) await run('movie')
        else if (distant) await run('far')
        else {
          await run('sheet')
          if (details) await run('details')
        }
        await page.close()
      }
    } finally { await browser.close() }
  } finally { await server.close() }
}
