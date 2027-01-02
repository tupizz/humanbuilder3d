/**
 * node site/fits.ts [<folder for photos>] [docs|wait ...] : looks at the built site, in dist or in the folder DIST.
 * `wait` compares the drawing of the wait with the person who comes, on the start and in the demo, and says what to run when they are no longer the same. SOFT=1 does it without a graphics card.
 * `docs` opens every page of the built documentation, in both languages, on a phone 375 and 390 wide and on desks from 1280 to 1920, one of them 1440 less a scrollbar.
 * Fails when a page or a table is wider than its screen, when a cell is cut or a word is broken in two, when a range stands on two lines, when the options are a list where their table has room, when a unit is read twice or not at all, when a list of two columns hides their names, when a row is much taller than what it says,
 * or when the pictures of the options differ in width, leave an empty hole until they arrive, or never arrive.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { addressOf, docs } from './pages.ts'
import { serve } from './serve.ts'
import { waits } from './wait.ts'

const WIDTHS = [375, 390, 1280, 1425, 1440, 1920]
const PARTS = ['docs', 'wait'], asked = process.argv.slice(2), to = asked.find((a) => !PARTS.includes(a)), wants = (part: string) => !asked.some((a) => PARTS.includes(a)) || asked.includes(part), soft = !!process.env.SOFT
const server = await serve(process.env.DIST ?? join(import.meta.dirname, '../dist')), wrong: string[] = []
const browser = await chromium.launch({ channel: 'chromium', args: soft ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-features=WebGPU'] : ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
if (to) mkdirSync(to, { recursive: true })
const paths = [...new Set(docs.flatMap((d) => [addressOf(d, 'en'), addressOf(d, 'pt')])), '/examples', '/pt/examples', '/licenses']
let tables = 0
try {
  if (wants('wait')) wrong.push(...await waits(browser, server.base, soft, to))
  if (wants('docs')) for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, ...(width < 600 && { isMobile: true, hasTouch: true }) }), page = await context.newPage()
    // the pictures of the options wait until the page was looked at without them, as somebody who scrolls fast sees it
    let arrive = () => {}, held = Promise.resolve()
    await page.route('**/option-*.webp', async (route) => { await held; await route.continue().catch(() => {}) })
    for (const path of paths) {
      arrive()
      held = new Promise((done) => { arrive = done })
      if ((await page.goto(server.base + path))!.status() !== 200) { if (path !== '/pt/examples') wrong.push(`${width} ${path}: not there`); continue }
      const seen = await page.evaluate(() => {
        const found: string[] = [], screen = document.documentElement.clientWidth, said = (e: Element) => (e.textContent ?? '').trim().slice(0, 40)
        const boxes = (e: Element) => { const range = document.createRange(); range.selectNodeContents(e); return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0) }
        if (document.documentElement.scrollWidth > screen) found.push(`the page is ${document.documentElement.scrollWidth} wide`)
        const all = [...document.querySelectorAll('table')]
        for (const table of all) {
          const holder = table.parentElement!, shown = (e: Element) => e.checkVisibility(), list = getComputedStyle(table).display === 'block', first = table.querySelector('th')!
          if (list && first.parentElement!.children.length === 2 && !shown(first)) found.push(`a list without the names of its columns: ${said(table)}`)
          for (const row of table.querySelectorAll('.options tbody tr')) {
            const unit = row.querySelector('.unit')
            if (unit && shown(unit) === shown(unit.parentElement!.nextElementSibling!)) found.push(`a unit ${shown(unit) ? 'twice' : 'nowhere'}: ${said(row)}`)
          }
          if (list && screen > 600 && holder.matches('.options')) {
            // as a table, in the same place: more than a few pixels to spare, and it should have been one
            const main = holder.closest('main')!
            main.style.container = 'none'
            table.style.minWidth = '0'
            table.style.width = '0'
            const needs = table.getBoundingClientRect().width, has = holder.parentElement!.clientWidth
            main.style.container = table.style.minWidth = table.style.width = ''
            if (needs + 8 < has) found.push(`a list where the table has room, ${needs.toFixed(0)} of ${has}: ${said(first)}`)
          }
          if (holder.scrollWidth > holder.clientWidth) found.push(`a table scrolls sideways: ${holder.scrollWidth} in ${holder.clientWidth}`)
          for (const cell of table.querySelectorAll('th, td')) if (boxes(cell).some((r) => r.right > screen + 0.5 || r.left < -0.5)) found.push(`cut: ${said(cell)}`)
          const walk = document.createTreeWalker(table, NodeFilter.SHOW_TEXT)
          for (let node; (node = walk.nextNode()); ) for (const { 0: word, index } of node.textContent!.matchAll(/[^\s:-]+/g)) {
            const range = document.createRange()
            range.setStart(node, index), range.setEnd(node, index + word.length)
            if (new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size > 1) found.push(`broken in two: ${word}`)
          }
          for (const row of table.querySelectorAll('tbody tr:not(.seen)')) {
            const cells = [...row.children].filter((c) => boxes(c).length), rects = cells.flatMap(boxes), filled = Math.max(...rects.map((r) => r.bottom)) - Math.min(...rects.map((r) => r.top))
            if (row.getBoundingClientRect().height > filled + 34) found.push(`empty room in the row ${said(cells[0])}`)
            // the text of a column that is squeezed makes the others stand over a gap: four lines are the longest text there is
            const heights = cells.map((c) => { const b = boxes(c); return Math.max(...b.map((r) => r.bottom)) - Math.min(...b.map((r) => r.top)) }).sort((a, b) => a - b)
            if (screen > 600 && row.children.length === 5 && !row.querySelector('.list') && heights.at(-1)! > 90) found.push(`${heights.at(-1)!.toFixed(0)} px for the row ${said(cells[0])}`)
            if (screen < 600 && row.children.length === 5 && !row.querySelector('.list')) {
              const lines = boxes(row.children[2]).map((r) => (r.top + r.bottom) / 2)
              if (Math.max(...lines) - Math.min(...lines) > 8) found.push(`a range on two lines: ${said(cells[0])}`)
            }
          }
        }
        return { found, tables: all.length }
      })
      tables += seen.tables
      wrong.push(...seen.found.map((f) => `${width} ${path}: ${f}`))
      const name = `${path.slice(1).replaceAll('/', '-')}-${width}`, pictures = await page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.seen img')].map((i) => {
        const { width, height } = i.getBoundingClientRect()
        return { src: i.src.split('/').pop(), loaded: i.naturalWidth > 0, width, right: Math.abs(height / width - Number(i.getAttribute('height')) / Number(i.getAttribute('width'))) < 0.02, ground: getComputedStyle(i).backgroundColor }
      }))
      for (const p of pictures) if (p.loaded || p.width !== pictures[0].width || !p.right || p.ground === 'rgba(0, 0, 0, 0)') wrong.push(`${width} ${path}: the place of a picture ${JSON.stringify(p)}`)
      if (to && pictures.length) await page.locator('.table').first().screenshot({ path: join(to, `${name}-waiting.png`) })
      arrive()
      for (const image of await page.locator('.seen img').all()) {
        await image.scrollIntoViewIfNeeded()
        if (!await image.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth > 0, () => false))) wrong.push(`${width} ${path}: a picture did not arrive: ${await image.getAttribute('src')}`)
      }
      if (to && seen.tables) await page.locator('.table').first().screenshot({ path: join(to, `${name}.png`) })
    }
    await context.close()
  }
} finally {
  await browser.close()
  server.close()
}
if (wants('docs')) console.log(`${paths.length} pages at ${WIDTHS.length} widths, ${tables} tables`)
if (wrong.length) console.error(`${wrong.length} wrong\n${wrong.slice(0, 40).join('\n')}`), process.exit(1)
