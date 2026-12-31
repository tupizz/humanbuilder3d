/**
 * node tools/cast/look.ts <folder> [names, or a .json with characters] [first] [count] [views] : photographs people for the cast and lays the pictures side by side.
 * One sheet for each name: a row for each view, a column for each who was tried.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { build } from 'vite'
import { serve } from '../../site/serve.ts'
import { toLink, type Character } from '../../src/index.ts'
import { BRIEFS, candidate } from './briefs.ts'

const [to = 'out/cast', who = 'all', first = '0', count = '8', views = 'face,cheek,front,side,walk'] = process.argv.slice(2), all = views.split(',')
mkdirSync(join(to, 'one'), { recursive: true })
const sheets: Record<string, Character[]> = who.endsWith('.json') ? { chosen: JSON.parse(readFileSync(who, 'utf8')) as Character[] } : Object.fromEntries((who === 'all' ? Object.keys(BRIEFS) : who.split(',')).map((name) => [name, Array.from({ length: +count }, (_, i) => candidate(name, +first + i))]))
const root = join(import.meta.dirname, '../..'), made = join(root, to, 'page')
// nobody is photographed in the middle of a blink: the page hears from the gaze how far the lids are closed
const lids = { name: 'lids', transform(code: string, id: string) {
  if (!id.endsWith('/src/head/gaze.ts')) return null
  const told = code.replace(/^(\s*)look\.shut = (.+)$/m, '$1look.shut = globalThis.SHUT = $2')
  if (told === code) throw new Error('src/head/gaze.ts closes the lids in another way now: mend tools/cast/look.ts')
  return told
} }
await build({ plugins: [lids], configFile: false, root, logLevel: 'error', build: { outDir: made, emptyOutDir: true, target: 'es2023', rolldownOptions: { input: join(import.meta.dirname, 'sheet.html') } } })
const server = await serve(made)
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] }), page = await browser.newPage({ viewport: { width: 420, height: 620 }, deviceScaleFactor: Number(process.env.SCALE ?? 1.5) })
page.on('pageerror', (e) => console.error('page:', e.message))
page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text().slice(0, 300)) })
try {
  await page.goto(`${server.base}/tools/cast/sheet.html`)
  await page.waitForFunction('window.CAST', undefined, { timeout: 120_000 })
  for (const [name, people] of Object.entries(sheets)) {
    const files: string[][] = all.map(() => [])
    for (const [i, one] of people.entries()) {
      const link = toLink(one), label = name === 'chosen' ? one.name! : `${name} ${one.person.seed}`
      await page.evaluate(`(CAST.link = ${JSON.stringify(link)}, CAST.meet(CAST.link))`)
      for (const [row, view] of all.entries()) {
        const file = join(to, 'one', `${label.replace(' ', '-')}-${view}.png`)
        await page.evaluate(`CAST.view(${JSON.stringify(view)})`)
        await page.screenshot({ path: file })
        files[row].push(file)
      }
      if (i === 0 || i === people.length - 1) console.log(label, `${(performance.now() / 1000).toFixed(0)} s`)
    }
    const labels = people.map((one) => (name === 'chosen' ? one.name! : `${one.person.seed} ${one.person.hair.style}`))
    execFileSync('magick', ['montage', ...files.flatMap((row, r) => row.flatMap((f, c) => ['-label', r === files.length - 1 ? labels[c] : '', f])), '-tile', `${people.length}x`, '-geometry', '+3+3', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '24', join(to, `${name}.png`)])
  }
  writeFileSync(join(to, 'commit.txt'), execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }))
} finally {
  await browser.close()
  server.close()
}
