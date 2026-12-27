// node src/viewer/face/shots.ts : pictures of the real page in headless Chromium on the GPU, plus timings.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import { createPerson } from '../../person/person.ts'
import { toQuery } from '../../person/url.ts'

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const base = server.resolvedUrls!.local[0]
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
mkdirSync('out', { recursive: true })

const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
const problems: string[] = []
const report: Record<string, unknown> = {}

// Close pictures carry no page furniture.
const bare = (page: Page, query: string) => (query.includes('ui=0') ? page.addStyleTag({ content: '#tabs { display: none }' }) : undefined)

async function open(page: Page, query: string) {
  await page.goto(`${base}?view=face&${query}`)
  await page.waitForFunction('window.READY === true && window.PERSON === true', undefined, { timeout: 60000 })
  await bare(page, query)
  await page.waitForTimeout(250)
  if (!(await page.evaluate('!!window.FACE'))) throw new Error(`The face view did not mount: ${problems.join('\n')}`)
}

try {
  const page = await browser.newPage(phone)
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(String(e)))

  const man = toQuery(createPerson(2, { sex: 1, age: 32 }))
  await open(page, man)
  await page.screenshot({ path: 'out/page-phone.png' })
  await open(page, `${man}&gl=1`)
  await page.screenshot({ path: 'out/page-phone-webgl.png' })

  // Touch: the seed button gives another person, a drag turns the head.
  await open(page, man)
  const times: number[] = []
  for (let i = 0; i < 6; i++) {
    await page.getByRole('button', { name: 'Another person' }).tap()
    await page.waitForTimeout(500)
    times.push(await page.evaluate('window.FACE.buildMs'))
  }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: string, x: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: type === 'touchEnd' ? [] : [{ x, y: 250 }] })
  await touch('touchStart', 280)
  for (let x = 270; x >= 160; x -= 10) await touch('touchMove', x)
  await touch('touchEnd', 160)
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'out/page-after-touch.png' })
  await page.waitForTimeout(1500)
  report.changePersonMs = times.map((t) => Math.round(t))
  report.frame = await page.evaluate('window.FACE.stats')
  report.webgpu = await page.evaluate('!!navigator.gpu')

  // One face that fills a phone, with the light from three sides.
  const lightFrom = async (view: string, degrees: number) => {
    await page.evaluate(`window.${view}.stage.rig.face(${degrees}); window.${view}.stage.rig.lock(true)`)
    await page.waitForTimeout(150)
  }
  for (const [name, degrees] of [['left', 0], ['right', 80], ['behind', 180]] as const) {
    await open(page, `${man}&ui=0&az=20`)
    await lightFrom('FACE', degrees)
    await page.screenshot({ path: `out/large-skin-${name}.png` })
    await open(page, `${man}&ui=0&az=20&clay=1`)
    await lightFrom('FACE', degrees)
    await page.screenshot({ path: `out/large-clay-${name}.png` })
  }
  for (const focus of ['eye', 'nose', 'mouth', 'ear']) {
    await open(page, `${man}&ui=0&focus=${focus}&az=${focus === 'ear' ? 80 : focus === 'eye' ? 0 : 25}`)
    await page.screenshot({ path: `out/close-skin-${focus}.png` })
  }

  // The whole person on a phone: walking, the neck from the side in raking light, the head turned.
  const person = async (name: string, query: string, light = 0) => {
    await page.goto(`${base}?view=person&${man}&${query}`)
    await page.waitForFunction('window.PERSON === true', undefined, { timeout: 90000 })
    await bare(page, query)
    if (light) await lightFrom('PERSONVIEW', light)
    await page.waitForTimeout(600)
    await page.screenshot({ path: `out/${name}.png` })
  }
  await person('person-walking', 't=0.3&az=35')
  await person('person-page', 'az=35')
  report.person = await page.evaluate('({ buildMs: window.PERSONVIEW.buildMs, changeMs: window.PERSONVIEW.changeMs, ...window.PERSONVIEW.stats })')
  await person('person-neck-raking', 't=0.3&ui=0&focus=neck&az=90', 60)
  await person('person-turned', 't=0.3&ui=0&focus=head&az=0&turn=60')
  await person('person-turned-side', 't=0.3&ui=0&focus=neck&az=30&turn=60', 60)

  // The twelve people, with skin and eyes.
  const small = await browser.newPage({ viewport: { width: 300, height: 380 }, deviceScaleFactor: 1.5 })
  small.on('pageerror', (e) => problems.push(String(e)))
  for (const [name, az] of [['front', 0], ['three', 38], ['profile', 90]] as const) {
    const cells: string[] = []
    for (let i = 0; i < 12; i++) {
      await open(small, `${toQuery(createPerson(i + 1, { sex: i % 2 }))}&ui=0&az=${az}`)
      cells.push((await small.screenshot()).toString('base64'))
    }
    const grid = await browser.newPage({ viewport: { width: 1800, height: 1140 }, deviceScaleFactor: 1 })
    await grid.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,450px);gap:0">${cells.map((c) => `<img width="450" src="data:image/png;base64,${c}">`).join('')}`)
    await grid.screenshot({ path: `out/twelve-skin-${name}.png`, fullPage: true })
    await grid.close()
  }
} finally {
  report.problems = [...new Set(problems)].slice(0, 20)
  writeFileSync('out/report.json', JSON.stringify(report, null, 2))
  console.log(report)
  await browser.close()
  await server.close()
}
