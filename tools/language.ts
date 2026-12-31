/**
 * node tools/language.ts [phone|desktop]  -  every tab of the demo in English and in Portuguese: nothing left in the other language, cut or covered;
 * the button, `?lang=`, the memory of the choice and the message of a failed load. Writes out/language/*.png and report-<size>.json; ends with 1 when one is off.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import { fromLink } from '../src/index.ts'

const sizes = { phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, desktop: { viewport: { width: 1280, height: 800 } } }
const size = process.argv[2] === 'desktop' ? 'desktop' : 'phone'
const TABS = { person: '', body: 'view=body&measure=1', face: 'view=face&s=4&sx=0&a=30', move: 'view=move', life: 'view=life', measure: 'view=life&measure=3', pairs: 'view=life&prova=1' }
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const base = `${server.resolvedUrls!.local[0]}demo?studio=1`
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
mkdirSync('out/language', { recursive: true })
const results: { step: string; ok: boolean; more?: unknown }[] = []
const check = (step: string, ok: boolean, more?: unknown) => void results.push({ step, ok, ...(ok ? {} : { more }) })

/** all that is read on the page or read aloud, and what does not fit */
const look = (page: Page) => page.evaluate(() => {
  const shown = [...document.querySelectorAll<HTMLElement>('#stage *, #sheet *')].filter((e) => !['SCRIPT', 'CANVAS', 'IMG'].includes(e.tagName) && e.id !== 'language')
  const words = shown.flatMap((e) => [e.getAttribute('aria-label') ?? '', (e as HTMLOptGroupElement).label ?? '', ...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim())]).filter((t) => /[a-z]/i.test(t))
  const cut = shown.filter((e) => e.matches('.row > span, output, button, .readout') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent)
  const wrapped = shown.filter((e) => e.matches('.row > span, output') && e.getBoundingClientRect().height > 24).map((e) => e.textContent)
  const button = document.querySelector('#language')!.getBoundingClientRect()
  const covered = [...document.querySelectorAll('#tabs button, .meter')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < button.right && b.right > button.left && b.top < button.bottom && b.bottom > button.top }).map((e) => e.textContent)
  const tabs = [...document.querySelectorAll('#tabs button')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < 0 || b.right > innerWidth }).map((e) => e.textContent)
  return { lang: document.documentElement.lang, title: document.title, description: document.querySelector<HTMLMetaElement>('meta[name=description]')!.content, button: document.querySelector('#language')!.textContent, words: [...new Set(words)], cut, wrapped, covered, tabs, inside: button.right <= innerWidth && button.height >= 44 }
})
const problems: string[] = []
const open = async (query: string, page: Page) => {
  await page.goto(`${base}${query && '&'}${query}`)
  // The model can be ready while a screenshot would still contain only the loading drawing.
  await page.waitForFunction("window.PERSON === true && window.SHOWN && !document.querySelector('#making')", undefined, { timeout: 120000 })
}
const context = async () => {
  const made = await browser.newContext(sizes[size]), page = await made.newPage()
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => (m.type() === 'error' || m.text().startsWith('no English')) && problems.push(m.text()))
  return page
}

try {
  // three pages at once in the one browser
  const words: Record<string, Record<string, string[]>> = { en: {}, pt: {} }
  const tabs = async (lang: 'en' | 'pt') => {
    const page = await context()
    if (lang === 'en') {
      await open('', page)
      const first = await look(page)
      check('opens in English with nothing chosen', first.lang === 'en' && first.title === 'humanbuilder3d: 3D people for three.js' && first.description.startsWith('humanbuilder3d makes') && first.button === 'Português', first)
    }
    for (const [tab, query] of Object.entries(TABS)) {
      await open([query, `lang=${lang}`].filter(Boolean).join('&'), page)
      await page.waitForTimeout(tab === 'person' || tab === 'face' ? 1500 : 800)
      const seen = await look(page)
      words[lang][tab] = seen.words
      check(`${tab} ${lang}: fits`, !seen.cut.length && !seen.wrapped.length && !seen.covered.length && !seen.tabs.length && seen.inside, seen)
      check(`${tab} ${lang}: lang of the page`, seen.lang === (lang === 'en' ? 'en' : 'pt-BR'), seen.lang)
      await page.screenshot({ path: `out/language/${size}-${tab}-${lang}.png` })
    }
    await page.context().close()
  }
  const choice = async () => {
    const page = await context()
    const has = (lang: string, height: number) => page.waitForURL((url) => {
      if (url.searchParams.get('lang') !== lang || !url.searchParams.has('character')) return false
      const { person } = fromLink(url.search)
      return person.seed === 3 && person.height === height
    }, { timeout: 15000 }).then(() => true, () => false)
    await open('lang=pt', page)
    await open('', page)
    check('remembers Portuguese from the address', (await look(page)).lang === 'pt-BR')
    await open('lang=en&s=3&view=body', page)
    check('an old address with lang=en is English', (await look(page)).lang === 'en')
    await page.getByRole('slider', { name: 'Height', exact: true }).fill('180')
    check('a moved slider keeps lang=en in the address', await has('en', 1.8), page.url())
    await page.locator('#language').click()
    // The studio translates the tab bar before it finishes mounting the translated panel.
    const height = page.getByRole('slider', { name: 'Altura', exact: true })
    await height.waitFor()
    const turned = await look(page)
    check('the button changes the words, keeps the tab and the person', turned.lang === 'pt-BR' && turned.title === 'humanbuilder3d: pessoas 3D para three.js' && turned.description.startsWith('humanbuilder3d faz') && turned.button === 'English' && turned.words.includes('Altura') && turned.words.includes('180 cm') && !turned.words.includes('Height'), turned)
    await height.fill('176')
    check('a moved slider keeps lang=pt in the address', await has('pt', 1.76), page.url())
    await open('', page)
    check('remembers the button', (await look(page)).lang === 'pt-BR')
    await page.context().close()

    // files that do not arrive
    for (const [lang, said] of [['en', 'The person did not load'], ['pt', 'A pessoa não carregou']] as const) {
      const lost = await (await browser.newContext(sizes[size])).newPage()
      await lost.route('**/*.bin*', (route) => route.fulfill({ status: 404, body: '' }))
      await lost.goto(`${base}&lang=${lang}`)
      await lost.waitForFunction("document.querySelector('#panel').children.length === 0 && document.querySelector('#panel').textContent", undefined, { timeout: 60000 })
      const text = await lost.locator('#panel').textContent()
      check(`failed load ${lang}`, text!.startsWith(said), text)
      await lost.context().close()
    }
  }
  const editor = async () => {
    const page = await context()
    await page.goto(server.resolvedUrls!.local[0] + 'demo?lang=en&s=3')
    await page.locator('canvas[aria-busy=false]').waitFor({ timeout: 120000 })
    const canvas = await page.locator('canvas').elementHandle()
    await page.getByRole('button', { name: 'Hair', exact: true }).click()
    const cut = page.getByRole('combobox', { name: 'Cut', exact: true })
    const previous = await cut.inputValue()
    await cut.selectOption(previous === 'bald' ? 'buzz' : 'bald')
    await page.locator('nav button').click()
    check('the builder keeps its canvas and the hair tab', await canvas!.evaluate((c) => c.isConnected) && await page.locator('.tabs [aria-pressed=true]').innerText() === 'Cabelo')
    const undo = page.getByRole('button', { name: 'Desfazer', exact: true })
    check('undo stays available across languages', await undo.isEnabled())
    if (await undo.isEnabled()) {
      await undo.click()
      check('undo restores the original cut', await page.getByRole('combobox', { name: 'Corte', exact: true }).inputValue() === previous)
      await page.locator('nav button').click()
      check('redo also survives the language change', await page.getByRole('button', { name: 'Redo', exact: true }).isEnabled())
    }
    await page.context().close()
  }
  await editor()
  await Promise.all([tabs('en'), tabs('pt'), choice()])

  // names that are the same in both languages
  const same = /^(humanbuilder3d|Pixie|Bixie|Long bob|Shag|Wolf cut|Puff|Box braids|Twists|[\d.,]+ (cm|kg|km\/h)|\d+ kg)$/
  for (const tab of Object.keys(TABS)) {
    const mixed = words.en[tab].filter((w) => words.pt[tab].includes(w) && !same.test(w)), accents = words.en[tab].filter((w) => /[ãõçáéíóúâêô]/i.test(w))
    check(`${tab}: no word of one language in the other`, !mixed.length && !accents.length, { mixed, accents })
  }

  check('no errors', !problems.length, [...new Set(problems)].slice(0, 10))
  writeFileSync(`out/language/report-${size}.json`, JSON.stringify({ results, words }, null, 1))
} finally {
  await browser.close()
  await server.close()
}
for (const r of results) console.log(r.ok ? 'ok  ' : 'FAIL', r.step, r.more ? JSON.stringify(r.more) : '')
process.exit(results.every((r) => r.ok) ? 0 : 1)
