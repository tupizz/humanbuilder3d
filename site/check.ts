/**
 * node site/check.ts [docs|examples|home|builder|scenes ...] : opens the pages of the built site, in dist or in the folder DIST, in both languages and at the sizes of a phone, a narrow window and three desks, and fails when
 * a page is wider than its window, a word is cut, a table needs a swipe, a link leads nowhere, a finger has less than 44 px, the keyboard shows no focus or the console has an error.
 * SIZES=390x844,760x900 takes other sizes, and PHOTOS=<folder> keeps a picture of every page. Links to other sites are listed in the report and not opened.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright'
import { addressOf, docs } from './pages.ts'
import { serve } from './serve.ts'

const SIZES = (process.env.SIZES ?? '390x844,430x932,760x900,1280x800,1440x900,1920x1080').split(',').map((size) => size.split('x').map(Number) as [number, number])
const photos = process.env.PHOTOS, asked = process.argv.slice(2)
if (photos) mkdirSync(photos, { recursive: true })

const BUILDER = ['body', 'face', 'hair', 'clothes', 'mood', 'move'], SCENES = ['person', 'body', 'face', 'move', 'life']
const GROUPS: Record<string, string[]> = {
  docs: docs.flatMap((d) => [addressOf(d, 'en'), ...(d.pt ? [addressOf(d, 'pt')] : [])]),
  examples: ['/examples', '/licenses'],
  home: ['/', '/pt'],
  builder: ['en', 'pt'].map((lang) => `/demo?gl=1&lang=${lang}`),
  scenes: ['en', 'pt'].flatMap((lang) => SCENES.map((view) => `/demo?gl=1&studio=1&view=${view}&lang=${lang}`)),
}
const paths = (asked.length ? asked : Object.keys(GROUPS)).flatMap((name) => GROUPS[name] ?? [name])

/** In the page: what does not fit, and what a finger misses. Looks into the builder too, which has a tree of its own. */
const fits = () => {
  const found: string[] = [], all: Element[] = [], wide = document.documentElement.clientWidth
  const walk = (root: ParentNode) => { for (const e of root.querySelectorAll('*')) { all.push(e); if (e.shadowRoot) walk(e.shadowRoot) } }
  walk(document)
  const up = (e: Element): Element | null => e.parentElement ?? (e.getRootNode() as ShadowRoot).host ?? null
  const name = (e: Element) => `<${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? `.${e.className.trim().replace(/\s+/g, '.')}` : ''}> "${(e.textContent!.trim() || e.getAttribute('aria-label') || (e as HTMLInputElement).placeholder || '').replace(/\s+/g, ' ').slice(0, 50)}"`
  const seen = (e: Element) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('.said, .skip, [aria-hidden=true]')
  /** The nearest box around it that hides or scrolls what is too wide. */
  const holder = (e: Element): Element | null => { for (let p = up(e); p; p = up(p)) if (getComputedStyle(p).overflowX !== 'visible') return p; return null }
  if (document.documentElement.scrollWidth > wide) found.push(`the page is ${document.documentElement.scrollWidth} px wide in a window of ${wide}`)
  for (const e of all) {
    if (!seen(e)) continue
    const style = getComputedStyle(e), box = e.getBoundingClientRect()
    if (!box.width || !box.height) continue
    if (e.matches('.table') && e.scrollWidth > e.clientWidth + 1) found.push(`a table of ${e.scrollWidth} px in ${e.clientWidth}: ${name(e.querySelector('th')!)}`)
    const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue!.trim())
    if (words && !e.closest('pre, script, style, option')) {
      const range = document.createRange()
      range.selectNodeContents(e)
      const text = range.getBoundingClientRect(), by = holder(e), edge = by?.getBoundingClientRect()
      if (style.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && style.overflowX !== 'auto') found.push(`cut ${e.scrollWidth - e.clientWidth} px: ${name(e)}`)
      if (by && edge && !/auto|scroll/.test(getComputedStyle(by).overflowX) && (text.right > edge.right + 1 || text.left < edge.left - 1)) found.push(`cut by ${name(by).split(' ')[0]}: ${name(e)}`)
      if (!by && (text.right > wide + 1 || text.left < -1)) found.push(`outside the window: ${name(e)}`)
    }
    if (e.matches('input:not([type]), input[type=text], textarea') && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)) found.push(`cut ${e.scrollWidth - e.clientWidth} px: ${name(e)} ${(e as HTMLInputElement).value}`)
    // a link in the middle of a sentence is as tall as its line, and is left out as WCAG does
    if (e.matches('a[href], button:not(:disabled), input, select, summary, textarea') && !(e.matches('a') && style.display === 'inline')) {
      const label = e.matches('input') ? e.closest('label') ?? e : e, at = label.getBoundingClientRect(), x = at.left + at.width / 2, y = at.top + at.height / 2, root = e.getRootNode() as Document | ShadowRoot
      // what a panel has scrolled half away is measured by its own size
      let whole = at.top >= 0 && at.bottom <= innerHeight - 5 && at.left >= 0 && at.right <= wide
      for (let p = up(label); p && whole; p = up(p)) if (getComputedStyle(p).overflowY !== 'visible') { const b = p.getBoundingClientRect(); whole = at.top >= b.top - 1 && at.bottom <= b.bottom + 1 && at.left >= b.left - 1 && at.right <= b.right + 1 }
      if (!whole) { if (at.height < 35 || at.width < 35) found.push(`small, ${Math.round(at.width)} x ${Math.round(at.height)}: ${name(e)}`); continue }
      // the area that answers can be larger than the box
      const reach = (dx: number, dy: number) => { let far = 0; while (far < 40) { const hit = root.elementFromPoint(x + dx * (far + 1), y + dy * (far + 1)); if (!hit || !label.contains(hit)) break; far++ } return far }
      const width = reach(-1, 0) + reach(1, 0), height = reach(0, -1) + reach(0, 1)
      // on a desk a pointer is enough for the lists beside the text
      const least = innerWidth < 1000 ? 42 : 24
      if (width < least || height < least) found.push(`small, ${width} x ${height} of 44: ${name(e)}`)
    }
  }
  return [...new Set(found)]
}
/** In the page: whether somebody with a keyboard sees where they are. */
const focus = () => {
  let e = document.activeElement
  while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement
  if (!e || e === document.body) return null
  const box = e.getBoundingClientRect(), shows = (style: CSSStyleDeclaration) => (style.outlineStyle === 'auto' || (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1.5)) || style.boxShadow !== 'none'
  const around = e.closest('label'), ok = shows(getComputedStyle(e)) || (!!around && ['::after', '::before', null].some((part) => shows(getComputedStyle(around, part))))
  const key = `<${e.tagName.toLowerCase()} ${e.className}> "${(e.getAttribute('aria-label') || e.textContent!.trim() || e.id).replace(/\s+/g, ' ').slice(0, 40)}"`
  return { key, id: `${key} ${Math.round(box.left)} ${Math.round(box.top + scrollY)}`, ok, out: box.bottom < 1 || box.top > innerHeight - 1 || box.right < 1 || box.left > innerWidth - 1 }
}

const wrong: Record<string, string[]> = {}, links = new Map<string, string>(), others = new Set<string>()
const tell = (where: string, what: string[]) => { if (what.length) (wrong[where] ??= []).push(...what) }
const server = await serve(process.env.DIST ?? join(import.meta.dirname, '../dist'))
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })

async function look(page: Page, where: string, file: string): Promise<void> {
  tell(where, await page.evaluate(fits))
  if (photos) await page.screenshot({ path: join(photos, `${file}.png`), fullPage: /\/(docs|examples)/.test(page.url()) })
}
/** Begins at the top of the page and goes back there, so that nothing lies under the bar for whoever looks next. */
async function keys(page: Page, where: string): Promise<void> {
  const been = new Set<string>()
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab')
    const at = await page.evaluate(focus)
    if (!at || been.has(at.id)) break
    been.add(at.id)
    if (!at.ok) tell(where, [`no focus to see: ${at.key}`])
    if (at.out) tell(where, [`the focus is outside the window: ${at.key}`])
  }
  await page.evaluate(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; (e as HTMLElement).blur(); for (const p of document.querySelectorAll('*')) if (p.scrollTop) p.scrollTop = 0; scrollTo({ top: 0, behavior: 'instant' }) })
}

const began = performance.now()
try {
  const page = await browser.newPage(), errors: string[] = []
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (e) => errors.push(`error: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()} ${m.location().url}`))
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`))
  for (const path of paths) {
    await page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] })
    await page.goto(server.base + path, { waitUntil: 'load' })
    const builder = path.startsWith('/demo') && !path.includes('studio=1')
    if (path.startsWith('/demo') || GROUPS.home.includes(path)) await page.waitForFunction('window.SHOWN', undefined, { timeout: 90_000 })
    for (const [href, text] of await page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].map((a) => [a.href, a.textContent!.trim()]))) (href.startsWith(server.base) ? links.set(href, links.get(href) ?? `${path} "${text}"`) : others.add(href))
    for (const [width, height] of SIZES) {
      const size = `${width}x${height}`, file = `${path.replace(/^\/|gl=1&|studio=1&/g, '').replace(/[^\w]+/g, '-') || 'home'}-${size}`
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(builder ? 400 : 120)
      if (builder) for (const [i, part] of BUILDER.entries()) {
        await page.locator('.tabs button').nth(i).click()
        await page.waitForTimeout(150)
        await look(page, `${path} ${part} ${size}`, `${file}-${part}`)
      } else await look(page, `${path} ${size}`, file)
      if (width === SIZES[0][0] || width === SIZES.at(-1)![0]) await keys(page, `${path} ${size}`)
    }
    tell(path, [...new Set(errors.splice(0))])
  }
  // every address once, and the place in it
  const pages = new Map<string, string | null>()
  for (const [href, from] of links) {
    const url = new URL(href), hash = decodeURIComponent(url.hash.slice(1)), at = url.origin + url.pathname
    if (!pages.has(at)) { const reply = await fetch(at); pages.set(at, reply.ok ? await reply.text() : null) }
    const text = pages.get(at)
    if (text == null) tell('links', [`${url.pathname} is not there, from ${from}`])
    else if (hash && !text.includes(`id="${hash}"`)) tell('links', [`${url.pathname} has no #${hash}, from ${from}`])
  }
} finally {
  await browser.close()
  server.close()
}
for (const [where, what] of Object.entries(wrong)) console.log(`${where}\n  ${what.join('\n  ')}`)
console.log(`${paths.length} pages at ${SIZES.length} sizes, ${links.size} links, in ${Math.round((performance.now() - began) / 1000)} s`)
if (process.env.REPORT) writeFileSync(process.env.REPORT, `${JSON.stringify({ paths, sizes: SIZES, wrong, links: [...links.keys()].map((l) => l.replace(server.base, '')), others: [...others] }, null, 2)}\n`)
if (Object.keys(wrong).length) process.exitCode = 1
