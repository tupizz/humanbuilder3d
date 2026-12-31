/**
 * node site/home/check.ts [<folder for photos>] [<part of the names of the checks to run>] : looks at the start of the built site, in dist or in the folder DIST, on phones and desks, and fails when
 * the name, the buttons or the cast are cut or lie over the face of the shortest or the tallest person, the page is wider than its screen, the scene and the page differ in color, a word of the code cannot be read beside somebody's colors, a tap or a key does not change the person at once,
 * or somebody without JavaScript, without a scene or with an old address finds nothing.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type BrowserContextOptions, type Page } from 'playwright'
import { fromLink, personOf, weigh } from '../../src/index.ts'
import { serve } from '../serve.ts'
import { CAST, FIRST } from './cast.ts'
import { drawing } from './letters.ts'
import { contrast, tonesOf } from './tones.ts'

/** The one the arrow key goes to from the person who opens the page. */
const NEXT = CAST[(CAST.indexOf(FIRST) + 1) % CAST.length]

const to = process.argv[2], wrong: string[] = [], server = await serve(process.env.DIST ?? join(import.meta.dirname, '../../dist'))
if (to) mkdirSync(to, { recursive: true })
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
/** Without a graphics card that draws in 3D. */
const flat = await chromium.launch({ channel: 'chromium', args: ['--disable-gpu', '--disable-3d-apis', '--disable-features=WebGPU'] })
const SCREENS = [[390, 844], [360, 740], [844, 390], [1440, 900], [1920, 1080]] as const
const touch = (width: number): BrowserContextOptions => (width < 900 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {})
const say = (where: string, ...what: unknown[]) => console.log(where.padEnd(24), ...what)
const until = (page: Page) => page.waitForFunction('window.SHOWN', undefined, { timeout: 90_000 })
const photo = (page: Page, name: string) => (to ? page.screenshot({ path: join(to, `${name}.png`) }).then(() => {}) : Promise.resolve())

/** In the page: what is cut (a phone's window grows with a page that is too wide, and its screen does not), and what lies over the head. */
const fits = () => {
  const found: string[] = [], box = (e: Element) => e.getBoundingClientRect(), stage = box(document.querySelector('.stage')!)
  // as home/scene.ts frames everybody: the crown at 14 % and four fifths of the person from top to bottom
  const tall = stage.height / 0.8, face = { left: stage.width / 2 - tall * 0.055, right: stage.width / 2 + tall * 0.055, top: stage.height * 0.14 - tall * 0.02, bottom: stage.height * 0.14 + tall * 0.13 }
  const parts: [string, Element | undefined][] = [['the name', [...document.querySelectorAll('.lettering.still svg')].find((e) => getComputedStyle(e).display !== 'none')], ...[...document.querySelectorAll('.acts a, .cast label, .bar a')].filter((e) => box(e).width).map((e): [string, Element] => [e.textContent!.trim() || 'the cast', e])]
  for (const [name, e] of parts) {
    if (!e) { found.push(`${name} is not there`); continue }
    const b = box(e)
    if (e.matches('.acts a') && b.right > screen.width - 15.5) found.push(`${name} ends ${Math.round(screen.width - b.right)} px before the edge`)
    if (b.left < -0.5 || b.top < -0.5 || b.right > screen.width + 0.5 || b.bottom > innerHeight + 0.5) found.push(`${name} is cut: ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`)
    if (e.matches('a') && b.height < 40) found.push(`${name} is ${b.height} px tall`)
    if (name !== 'the name' && b.left < face.right && b.right > face.left && b.top < face.bottom && b.bottom > face.top) found.push(`${name} lies over the face`)
  }
  if (document.documentElement.scrollWidth > screen.width) found.push(`the page is ${document.documentElement.scrollWidth} wide`)
  return found
}
const ENDS = [['clara', 1.4], ['nilo', 2.08]] as const
/** In the page, `share` of the way from the first screen to where the whole person stands: where the face is in the window, and what lies over it. */
const faceOf = async (share: number) => {
  scrollTo({ top: share * (document.querySelector<HTMLElement>('.panel')!.offsetHeight + innerHeight * 0.3), behavior: 'instant' })
  await new Promise((next) => setTimeout(next, 700))
  interface Bone { isBone?: boolean; name: string; matrixWorld: { elements: number[] } }
  const { scene, camera } = (window as unknown as { PERSONVIEW: { stage: { scene: { traverse(what: (o: Bone) => void): void }; camera: { projectionMatrix: { elements: number[] }; matrixWorldInverse: { elements: number[] } } } } }).PERSONVIEW.stage
  const by = (m: number[], [x, y, z, w]: number[]) => [0, 1, 2, 3].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] * w)
  const stage = document.querySelector('.stage canvas')!.getBoundingClientRect(), xs: number[] = [], ys: number[] = [], over: string[] = []
  // from under the chin to the hairline, and from ear to ear
  scene.traverse((o) => {
    if (!o.isBone || o.name !== 'head') return
    const [x, y, z] = o.matrixWorld.elements.slice(12, 15)
    for (const [a, b] of [[-0.09, -0.04], [0.09, 0.2]]) {
      const [px, py, , w] = by(camera.projectionMatrix.elements, by(camera.matrixWorldInverse.elements, [x + a, y + b, z, 1]))
      xs.push(stage.left + (0.5 + px / w / 2) * stage.width)
      ys.push(stage.top + (0.5 - py / w / 2) * stage.height)
    }
  })
  const face = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  if (!xs.length) over.push('there is no head')
  if (face[0] < 0 || face[1] < 0 || face[2] > screen.width || face[3] > innerHeight) over.push(`the face leaves the window: ${face.map(Math.round)}`)
  for (const e of document.querySelectorAll('.bar > *, .bar nav > *, .acts a, .panel, .cast, .failed:not([hidden]), .home section, .home .film')) {
    const b = e.getBoundingClientRect()
    if (e.contains(document.querySelector('.stage')) || !b.width || getComputedStyle(e).visibility === 'hidden') continue
    if (b.left < face[2] && b.right > face[0] && b.top < face[3] && b.bottom > face[1]) over.push(`${e.className || e.textContent!.trim()} lies over the face`)
  }
  return { face, over }
}
/** The colors of a picture at two places: beside the name and in the middle of its first letter. */
async function colors(page: Page, places: [number, number][]): Promise<string[]> {
  const png = (await page.screenshot()).toString('base64')
  return page.evaluate(async ({ png, places, scale }) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    canvas.drawImage(image, 0, 0)
    return places.map(([x, y]) => `#${[...canvas.getImageData(x * scale, y * scale, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`)
  }, { png, places, scale: await page.evaluate(() => devicePixelRatio) })
}
const far = (a: string, b: string) => Math.max(...[1, 3, 5].map((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))))

for (const star of CAST) {
  const { field, ink, text, onInk } = tonesOf(star.color, star.text), pairs = { 'words on the ground': [text, field, 4.5], 'the name': [ink, field, 3], 'the controls': [onInk, ink, 4.5] } as const
  for (const [what, [a, b, least]] of Object.entries(pairs)) if (contrast(a, b) < least) wrong.push(`${star.character.name}: ${what} ${contrast(a, b).toFixed(2)} to 1`)
}
/** Columns of the picture in which the color of the name goes on over or under it, which is what a texture does that is cut at a letter. */
async function streaks(page: Page, ink: string): Promise<string[]> {
  const png = (await page.screenshot()).toString('base64')
  return page.evaluate(async ({ png, ink }) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), scale = devicePixelRatio, to = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    to.drawImage(image, 0, 0)
    const svg = [...document.querySelectorAll<SVGSVGElement>('.lettering.still svg')].find((e) => getComputedStyle(e).display !== 'none')!, v = svg.viewBox.baseVal, b = svg.getBoundingClientRect(), s = Math.min(b.width / v.width, b.height / v.height), stage = document.querySelector('.stage')!.getBoundingClientRect()
    const wanted = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)), left = b.left + (b.width - v.width * s) / 2, right = left + v.width * s, found: string[] = []
    // round letters stand a little over and under the line
    const over = v.height * s * 0.04 + 2
    const look = (what: string, x: number, y: number, wide: number, tall: number, across: boolean) => {
      const w = Math.floor(wide * scale), h = Math.floor(tall * scale)
      if (w < 1 || h < 1) return
      const { data } = to.getImageData(Math.ceil(x * scale), Math.ceil(y * scale), w, h), lines = across ? h : w, long = across ? w : h
      let bad = 0
      for (let i = 0; i < lines; i++) {
        let same = 0
        for (let k = 0; k < long; k++) { const at = (across ? i * w + k : k * w + i) * 4; if (wanted.every((c, j) => Math.abs(data[at + j] - c) < 14)) same++ }
        if (same > long * 0.6) bad++
      }
      if (bad) found.push(`${bad} lines of the name ${what}`)
    }
    look('above it', 0, 0, innerWidth, b.top - over, false)
    look('below it', 0, b.top + v.height * s + over, innerWidth, stage.bottom - b.top - v.height * s - over, false)
    look('left of it', 0, b.top, left - over, v.height * s, true)
    look('right of it', right + over, b.top, innerWidth - right - over, v.height * s, true)
    return found
  }, { png, ink })
}
/** In the page: every color that a word of the code has, and the ground it stands on, as the browser paints them. */
const words = () => {
  const hex = (color: string) => `#${color.match(/[\d.]+/g)!.slice(0, 3).map((v) => Math.round(Number(v)).toString(16).padStart(2, '0')).join('')}`, found = new Map<string, { word: string; color: string; ground: string }>()
  for (const code of document.querySelectorAll('.code')) {
    const walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT)
    for (let node; (node = walk.nextNode()); ) {
      const word = node.textContent!.trim()
      if (!word) continue
      let under = node.parentElement!
      while (getComputedStyle(under).backgroundColor === 'rgba(0, 0, 0, 0)') under = under.parentElement!
      const color = hex(getComputedStyle(node.parentElement!).color), ground = hex(getComputedStyle(under).backgroundColor)
      found.set(color + ground, { word: word.split('\n')[0], color, ground })
    }
  }
  return [...found.values()]
}
/** In the page: behind the person one color that nobody wears, and nothing over them. */
const alone = () => {
  const { scene } = (window as unknown as { PERSONVIEW: { stage: { scene: { backgroundNode: unknown; background: unknown; traverse(what: (o: { isLight?: boolean; color?: { constructor: new (r: number, g: number, b: number) => unknown } }) => void): void } } } }).PERSONVIEW.stage
  scene.backgroundNode = null
  scene.traverse((o) => { if (o.isLight) scene.background = new o.color!.constructor(1, 0, 1) })
  document.head.append(Object.assign(document.createElement('style'), { textContent: '.bar, .acts, .lettering { visibility: hidden !important }' }))
}
/** How many pixels of the screen are free to the left and to the right of the person, from the chest to the thighs. */
async function margins(page: Page): Promise<[number, number]> {
  const png = (await page.screenshot({ clip: { x: 0, y: 0, ...(await page.evaluate(() => { const { width, height } = document.querySelector('.stage')!.getBoundingClientRect(); return { width, height } })) } })).toString('base64')
  return page.evaluate(async (png) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), { width, height } = image, to = new OffscreenCanvas(width, height).getContext('2d')!
    to.drawImage(image, 0, 0)
    const top = Math.round(height * 0.36), { data } = to.getImageData(0, top, width, height - top), ground = to.getImageData(2, 2, 1, 1).data
    let left = width, right = -1
    for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - ground[0]) + Math.abs(data[i + 1] - ground[1]) + Math.abs(data[i + 2] - ground[2]) > 60) { const x = (i / 4) % width; left = Math.min(left, x); right = Math.max(right, x) }
    const scale = width / document.querySelector('.stage')!.getBoundingClientRect().width
    return [Math.round(left / scale), Math.round((width - 1 - right) / scale)] as [number, number]
  }, png)
}
/** How many pixels whoever stands above the cast has on the picture and how light their head is, where the finger was then, and whether they had come, once `alone` ran. */
interface Seen { value: number; came: boolean; area: number; head: number }
async function outline(page: Page): Promise<Seen> {
  const png = (await page.screenshot({ scale: 'css' })).toString('base64')
  return page.evaluate(async (png) => {
    const { VALUE: value } = window as unknown as { VALUE: number }, came = !document.documentElement.classList.contains('changing')
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), { width } = image, height = Math.round(document.querySelector('.cast')!.getBoundingClientRect().top) - 2, to = new OffscreenCanvas(width, height).getContext('2d')!
    to.drawImage(image, 0, 0)
    const { data } = to.getImageData(0, 0, width, height)
    // the head is the upper eighth
    const rows: [number, number][] = []
    for (let y = 0; y < height; y++) {
      let count = 0, light = 0
      for (let i = y * width * 4; i < (y + 1) * width * 4; i += 4) if (Math.abs(data[i] - data[0]) + Math.abs(data[i + 1] - data[1]) + Math.abs(data[i + 2] - data[2]) > 90) { count++; light += (data[i] + data[i + 1] + data[i + 2]) / 3 }
      if (count > 2) rows.push([count, light])
    }
    const sum = (list: [number, number][], what: 0 | 1) => list.reduce((all, row) => all + row[what], 0), head = rows.slice(0, rows.length / 8)
    return { value, came, area: sum(rows, 0), head: sum(head, 1) / sum(head, 0) }
  }, png)
}
/** Milliseconds in which the finger goes to one end; SLOW=12000 where a processor draws. */
const SLOW = Number(process.env.SLOW ?? 3000)
/** What the finger takes, where it is seen, and the share by which that is another one at the end and past the middle of the way. The width would say less: somebody who shifts their weight is a tenth wider. Age moves the outline by half a percent and turns black hair white, so there it is Dario who comes last. */
const FINGER = [['alma', 'weight', 'area', 0.08, 0.02], ['alma', 'height', 'area', 0.2, 0.08], ['dario', 'age', 'head', 0.1, 0.03]] as const
const tasks: [string, () => Promise<void>][] = [
  // the longest and the shortest name that a cast may have, and the ones it has
  ...[['Jô', 'Maximiliana'], CAST.map(({ character }) => character.name!)].map((names): [string, () => Promise<void>] => [`the name: ${names}`, async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await page.goto(server.base)
    await until(page)
    // nobody's letters cover the streaks that are looked for
    await page.addStyleTag({ content: '.bar, .acts { visibility: hidden !important }' })
    for (const [i, name] of names.entries()) {
      const { width, height, inner } = drawing(name), id = CAST[i].id
      await page.evaluate(({ id, width, height, inner }) => {
        document.querySelector(`#of-${id}`)!.innerHTML = inner
        for (const svg of document.querySelectorAll(`.lettering svg.of-${id}`)) svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
      }, { id, width, height, inner })
    }
    for (const [wide, tall] of [[360, 740], [390, 844], [768, 1024], [1100, 800], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width: wide, height: tall })
      for (const [i, name] of names.entries()) {
        const id = CAST[i].id, { ink } = tonesOf(CAST[i].color, CAST[i].text), where = `${name} at ${wide}`
        await page.evaluate((id) => { document.querySelector<HTMLInputElement>('.cast input:not(:checked)')!.click(); document.querySelector<HTMLInputElement>(`#who-${id}`)!.click() }, id)
        await page.waitForTimeout(60)
        if (await page.evaluate(`document.documentElement.classList.contains('changing')`)) wrong.push(...(await streaks(page, ink)).map((f) => `${where}, on the way: ${f}`))
        await page.waitForFunction(`!document.documentElement.classList.contains('changing')`, undefined, { timeout: 30_000 })
        await page.waitForTimeout(350)
        wrong.push(...(await streaks(page, ink)).map((f) => `${where}: ${f}`))
        if (wide === 390 || wide === 1440) await photo(page, `name-${name}-${wide}`)
      }
    }
    say('the name', names.join())
    await page.close()
  }]),
  ...SCREENS.flatMap(([width, height]) => ['/', '/pt'].map((path): [string, () => Promise<void>] => [`${width}x${height} ${path}`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, ...touch(width) }), page = await context.newPage(), where = `${width}x${height} ${path}`
    page.on('pageerror', (e) => wrong.push(`${where}: ${e.message}`))
    await page.goto(server.base + path)
    wrong.push(...(await page.evaluate(fits)).map((f) => `${where}, loading: ${f}`))
    await until(page)
    await page.waitForTimeout(1500)
    wrong.push(...(await page.evaluate(fits)).map((f) => `${where}: ${f}`))
    await photo(page, `${width}x${height}${path.replace('/', '-')}`)
    if (path === '/') for (const star of CAST) {
      const { id } = star
      const took = await page.evaluate(async (id) => {
        const from = performance.now(), root = document.documentElement
        document.querySelector<HTMLElement>(`#who-${id}`)!.click()
        const named = document.querySelector('.lettering.still svg:not([style])') && [...document.querySelectorAll('.lettering.still svg')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.getAttribute('class')).join()
        while (root.classList.contains('changing')) await new Promise(requestAnimationFrame)
        return { named, ms: performance.now() - from }
      }, id)
      if (took.named !== `of-${id}`) wrong.push(`${where}: a tap on ${id} showed ${took.named}`)
      await page.waitForTimeout(400)
      const at = await page.evaluate(() => { const b = [...document.querySelectorAll('.lettering.still svg')].find((e) => getComputedStyle(e).display !== 'none')!.getBoundingClientRect(), v = [...document.querySelectorAll<SVGSVGElement>('.lettering.still svg')].find((e) => getComputedStyle(e).display !== 'none')!.viewBox.baseVal, s = Math.min(b.width / v.width, b.height / v.height), left = b.left + (b.width - v.width * s) / 2; return { left, top: b.top, s, height: v.height } })
      // every letter of the cast has ink at one of these places of its left edge
      const rows = [0.06, 0.3, 0.5, 0.94].map((y): [number, number] => [at.left + 70 * at.s, at.top + at.height * at.s * y]), seen = await colors(page, [[3, at.top + 30], ...rows]), { field, ink } = tonesOf(star.color, star.text)
      if (far(seen[0], field) > 2) wrong.push(`${where}: the ground of ${id} is ${seen[0]} in the scene and ${field} on the page`)
      if (!seen.slice(1).some((c) => far(c, ink) <= 2)) wrong.push(`${where}: the name of ${id} is ${seen.slice(1)} in the scene and ${ink} on the page`)
      say(where, id, `${took.ms.toFixed(0)} ms until they live, ground ${seen[0]}`)
    }
    // further down, the whole person stands between the bar and the cast, and everything that changes them is there
    const below = await page.evaluate(async () => {
      const panel = document.querySelector<HTMLElement>('.panel')!
      scrollTo({ top: panel.offsetHeight + innerHeight * 0.3, behavior: 'instant' })
      await new Promise((next) => setTimeout(next, 700))
      const found = [...panel.querySelectorAll('input, a, button')].filter((e) => { const b = e.getBoundingClientRect(); return b.top < 0 || b.bottom > innerHeight + 0.5 || b.left < 0 || b.right > screen.width || b.height < 40 }).map((e) => `${e.id || 'the link'} of the panel is cut or small`)
      if (getComputedStyle(document.querySelector('.acts')!).visibility !== 'hidden') found.push('the buttons lie over the legs')
      const { scene, camera } = (window as unknown as { PERSONVIEW: { stage: { scene: { traverse(what: (o: { isBone?: boolean; name: string; matrixWorld: { elements: number[] } }) => void): void }; camera: { projectionMatrix: { elements: number[] }; matrixWorldInverse: { elements: number[] } } } } }).PERSONVIEW.stage
      const by = (m: number[], [x, y, z, w]: number[]) => [0, 1, 2, 3].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] * w)
      let foot = 0
      scene.traverse((o) => { if (o.isBone && /^(ball|foot)_l$/.test(o.name)) { const [, y, , w] = by(camera.projectionMatrix.elements, by(camera.matrixWorldInverse.elements, o.matrixWorld.elements.slice(12, 16))); foot = Math.max(foot, (0.5 - y / w / 2) * document.querySelector<HTMLElement>('.stage')!.offsetHeight) } })
      const edge = document.querySelector('.cast')!.getBoundingClientRect().top
      if (!foot || foot > edge) found.push(`the feet are at ${Math.round(foot)}, and the cast begins at ${Math.round(edge)}`)
      return found
    })
    wrong.push(...below.map((f) => `${where}, below: ${f}`))
    await photo(page, `${width}x${height}${path.replace('/', '-')}-below`)
    await context.close()
  }])),
  // the shortest and the tallest that a person can be: at no place of the page does anything lie over the face, and nobody leaves the picture
  ...SCREENS.filter(([width]) => width < 900).flatMap(([width, height]) => ENDS.map(([id, meters]): [string, () => Promise<void>] => [`${id} at ${meters} m, ${width}x${height}`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, ...touch(width) }), page = await context.newPage(), where = `${id} at ${meters} m, ${width}x${height}`
    await page.goto(`${server.base}/pt`)
    await until(page)
    await page.evaluate(`document.querySelector('#who-${id}').click()`)
    await page.waitForFunction('!document.documentElement.classList.contains("changing")', undefined, { timeout: 60_000 })
    await page.evaluate(`(() => { const height = document.querySelector('#height'); height.value = ${meters}; height.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await page.waitForFunction((meters) => document.querySelector('.stage canvas')!.getAttribute('aria-label')!.replaceAll(',', '.').includes(meters), meters.toFixed(2), { timeout: 60_000 })
    const seen: string[] = []
    for (const share of [0, 0.15, 0.3, 0.5, 0.75, 1]) {
      const { face, over } = await page.evaluate(faceOf, share)
      wrong.push(...over.map((f) => `${where}, ${share * 100} % down: ${f}`))
      seen.push(face.map(Math.round).join(' '))
      if (share === 0 || share === 1) await photo(page, `${meters.toFixed(2)}m-${width}x${height}${share ? '-below' : ''}`)
    }
    say(where, seen.join(' | '))
    await context.close()
  }])),
  // everybody stands in the middle of a phone, as soon as they are there and while they wait, also after many others
  ...([[390, 844], [360, 740]] as const).flatMap(([width, height]) => [0, 1].map((half): [string, () => Promise<void>] => [`in the middle, ${width}x${height} ${half + 1}`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, ...touch(width) }), page = await context.newPage()
    await page.goto(server.base)
    await until(page)
    await page.evaluate(alone)
    const here = async (id: string) => { await page.evaluate(`document.querySelector('#who-${id}').click()`); await page.waitForFunction(`!document.documentElement.classList.contains('changing')`, undefined, { timeout: 60_000 }) }
    const watch = async (who: string) => {
      const seen: [number, number][] = [], from = Date.now()
      for (let i = 0; i < 5; i++) { await page.waitForTimeout(Math.max(0, from + i * 2000 - Date.now())); seen.push(await margins(page)) }
      if (seen.some(([a, b]) => Math.abs(a - b) > 24 || Math.min(a, b) < 12)) wrong.push(`${who} stands beside the middle at ${width}x${height}: ${seen.map((s) => s.join(' and ')).join(', ')} px are free`)
      say(`the middle of ${width}`, who.padEnd(14), seen.map((s) => s.join(' ')).join(' | '))
    }
    if (half) for (const { id } of [...CAST, ...CAST]) await here(id)
    for (const { id } of CAST.filter((_, i) => i % 2 === half)) { await here(id); await watch(id) }
    const [id, meters] = ENDS[half]
    await here(id)
    await page.evaluate(`(() => { const height = document.querySelector('#height'); height.value = ${meters}; height.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await page.waitForFunction((meters) => document.querySelector('.stage canvas')!.getAttribute('aria-label')!.replaceAll(',', '.').includes(meters), meters.toFixed(2), { timeout: 60_000 })
    await watch(`${id} at ${meters} m`)
    await context.close()
  }])),
  // the body follows the finger, also that of somebody who was chosen a moment ago and is still on the way
  ...([[390, 844], [1440, 900]] as const).flatMap(([width, height]) => FINGER.flatMap(([last, what, where, most, some]) => [500, 1500, 4000].map((wait): [string, () => Promise<void>] => [`the finger, ${what} ${width}x${height} ${wait}`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, ...touch(width) }), page = await context.newPage(), name = `${what} at ${width}, ${wait} ms after the tap`
    await page.goto(server.base)
    await until(page)
    await page.evaluate(alone)
    await page.evaluate(`scrollTo({ top: document.querySelector('.panel').offsetHeight + innerHeight * 0.3, behavior: 'instant' })`)
    // timed in the page, as pictures of it take their time
    const [start, end] = await page.evaluate(async ({ last, what, wait }) => {
      const pause = (ms: number) => new Promise((next) => setTimeout(next, ms))
      for (const [i, id] of ['oscar', 'nilo', last].entries()) { if (i) await pause(900); document.querySelector<HTMLInputElement>(`#who-${id}`)!.click() }
      const input = document.querySelector<HTMLInputElement>(`#${what}`)!, [a, least, most] = [input.value, input.min, input.max].map(Number)
      Object.assign(window, { VALUE: a })
      await pause(wait)
      return [a, a + ((most - a > a - least ? most : least) - a) * 0.8]
    }, { last, what, wait })
    /** The finger goes there, and then rests until the very body it asked for has come. */
    const go = async (to: number): Promise<{ way: Seen[]; there: number; after: number }> => {
      const way: Seen[] = []
      let moves = true
      const moved = page.evaluate(({ what, to, SLOW }) => new Promise<void>((done) => {
        const input = document.querySelector<HTMLInputElement>(`#${what}`)!, a = Number(input.value), start = performance.now()
        const step = () => {
          const p = Math.min(1, (performance.now() - start) / SLOW), before = input.value
          input.value = String(a + (to - a) * p)
          if (input.value !== before) input.dispatchEvent(new Event('input', { bubbles: true }))
          Object.assign(window, { VALUE: Number(input.value) })
          p < 1 ? requestAnimationFrame(step) : done()
        }
        step()
      }), { what, to, SLOW }).finally(() => { moves = false })
      while (moves) way.push(await outline(page))
      await moved
      const since = Date.now()
      await page.waitForFunction((what) => {
        const canvas = document.querySelector<HTMLElement>('.stage canvas')!, value = Number(document.querySelector<HTMLInputElement>(`#${what}`)!.value)
        return !document.documentElement.classList.contains('changing') && (what === 'weight' ? canvas.dataset.shown!.endsWith(` ${Math.round(value)}`) : canvas.getAttribute('aria-label')!.includes(what === 'height' ? value.toFixed(2) : `${Math.round(value)}`))
      }, what, { timeout: 20 * SLOW })
      const after = Date.now() - since, sizes: number[] = []
      for (let i = 0; i < 3; i++) sizes.push((await outline(page))[where])
      return { way, there: sizes.reduce((a, b) => a + b) / sizes.length, after }
    }
    try {
      const up = await go(end), down = await go(start), rest = down.there, share = (size: number) => Math.abs(size / rest - 1)
      // of the pictures past the middle of the way, those that show the person and not what stands in for them
      const [there, back] = [up, down].map(({ way }) => way.filter(({ value, came }) => came && Math.abs(value - start) > Math.abs(end - start) * 0.4).map((s) => share(s[where])))
      const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length, percent = (n: number) => (Number.isNaN(n) ? 'nobody yet' : `${(n * 100).toFixed(1)}%`)
      say(`the ${name}`, `the ${where} is another one by ${percent(mean(there))} on the way there, ${percent(share(up.there))} at the end, ${percent(mean(back))} on the way back; the very body ${up.after} and ${down.after} ms after the finger rests; ${up.way.length} and ${down.way.length} pictures`)
      if (process.env.EACH) say('', [...up.way, ...down.way].map(({ value, came, area, head }) => `${value}${came ? '' : '*'}=${area}/${Math.round(head)}`).join(' '), '|', Math.round(up.there), Math.round(rest))
      if (share(up.there) < most) wrong.push(`${name}: the body at ${end} is the one at ${start}, ${percent(share(up.there))} apart`)
      for (const [way, list] of [['there', there], ['back', back]] as const) if (list.length && mean(list) < some) wrong.push(`${name}: on the way ${way} the body does not go with the finger, ${percent(mean(list))}`)
      if (!back.length) wrong.push(`${name}: nobody was seen on the way back`)
    } catch (why) {
      throw new Error(`${name}: they never came as they were asked for. ${(why as Error).message}`)
    }
    await context.close()
  }]))),
  ...([[390, 844], [1440, 900]] as const).map(([width, height]): [string, () => Promise<void>] => [`words of the code, ${width}x${height}`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, ...touch(width) }), page = await context.newPage()
    await page.goto(server.base)
    await until(page)
    for (const { id } of CAST) {
      await page.evaluate(`document.querySelector('#who-${id}').click()`)
      await page.waitForFunction(`!document.documentElement.classList.contains('changing') && document.querySelector('#made code').textContent.includes("'${id}'")`, undefined, { timeout: 60_000 })
      // a change of the person brings the numbers into the code
      await page.evaluate(`(() => { const age = document.querySelector('#age'); age.value = 51; age.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      await page.waitForFunction(`document.querySelector('#made .number')`, undefined, { timeout: 30_000 })
      const seen = (await page.evaluate(words)).map((w) => ({ ...w, by: contrast(w.color, w.ground) })), least = seen.reduce((a, b) => (b.by < a.by ? b : a))
      wrong.push(...seen.filter(({ by }) => by < 4.5).map(({ word, color, ground, by }) => `${width}x${height}, the code of ${id}: ${word} is ${color} on ${ground}, ${by.toFixed(2)} to 1`))
      say(`the code at ${width}`, id, `${seen.length} colors, the least ${least.by.toFixed(2)} to 1 (${least.word})`)
      if (!to || (id !== 'alma' && id !== FIRST.id)) continue
      // the posters above get their height as they are passed
      for (let i = 0; i < 3; i++) { await page.evaluate(`document.querySelector('.use').scrollIntoView({ behavior: 'instant' })`); await page.waitForTimeout(300) }
      await page.locator('.use').screenshot({ path: join(to, `code-${id}-${width}.png`) })
    }
    await context.close()
  }]),
  ['create a character', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...touch(390) }), page = await context.newPage(), star = CAST.at(-1)!
    page.on('pageerror', (e) => wrong.push(`create a character: ${e.message}`))
    await page.goto(`${server.base}/pt`)
    await until(page)
    await page.locator('.cast label').nth(CAST.indexOf(star)).tap()
    await page.waitForFunction('!document.documentElement.classList.contains("changing")', undefined, { timeout: 60_000 })
    const said = { height: 1.9, weight: 95, age: 60 }
    await page.evaluate((said) => { for (const [id, value] of Object.entries(said)) { const input = document.querySelector<HTMLInputElement>(`#${id}`)!; input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true })) } }, said)
    // both buttons lead to the person as they are by now
    const links = await page.locator(`.acts .create.of-${star.id}, .panel a`).evaluateAll((all) => all.map((a) => a.getAttribute('href')))
    if (links.length !== 2 || links[0] !== links[1]) wrong.push(`create a character: the buttons lead to ${links.join(' and ')}`)
    await page.locator(`.acts .create.of-${star.id}`).tap()
    await page.waitForURL((url) => url.pathname === '/demo')
    await page.locator('canvas[aria-busy=false]').waitFor({ timeout: 90_000 })
    // the builder writes the address up to 120 ms after a change
    await page.waitForTimeout(200)
    const there = fromLink(page.url()), here = star.character, name = await page.locator('main .name').inputValue()
    const wanted = { name: here.name, clothes: here.clothes, mood: here.mood, move: here.move, ...said }, got = { name: there.name, clothes: there.clothes, mood: there.mood, move: there.move, height: there.person.height, weight: Math.round(weigh(personOf(there))), age: there.person.age }
    if (JSON.stringify(wanted) !== JSON.stringify(got)) wrong.push(`create a character: ${JSON.stringify(got)} came, and it was ${JSON.stringify(wanted)}`)
    if (there.person.seed !== here.person.seed || name !== here.name) wrong.push(`create a character: ${name} with seed ${there.person.seed}`)
    await page.waitForTimeout(1500)
    await photo(page, 'create')
    say('create a character', JSON.stringify(got))
    await context.close()
  }],
  ['keys', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    await page.goto(server.base)
    await until(page)
    await page.locator('.cast :checked').focus()
    await page.keyboard.press('ArrowRight')
    const chosen = await page.evaluate('document.querySelector(".cast :checked").value')
    if (chosen !== NEXT.id) wrong.push(`keys: the arrow chose ${chosen}`)
    await page.waitForFunction(`document.querySelector('.stage canvas').getAttribute('aria-label').startsWith('${NEXT.character.name}.')`, undefined, { timeout: 30_000 })
    await photo(page, 'keys')
    if (await page.evaluate('[...document.querySelectorAll("video")].some((v) => !v.controls || !v.paused)')) wrong.push('less movement: a film plays by itself')
    say('keys', chosen)
    await page.close()
  }],
  ['no JavaScript', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false, ...touch(390) }), page = await context.newPage()
    await page.goto(server.base)
    await page.waitForTimeout(500)
    await photo(page, 'no-javascript')
    await page.locator('.cast label').nth(CAST.indexOf(NEXT)).tap()
    await page.waitForTimeout(700)
    if (!await page.locator(`.figure .clip .of-${NEXT.id}`).isVisible() || !await page.locator(`.create.of-${NEXT.id}`).isVisible()) wrong.push('no JavaScript: the tap does not change the person')
    await photo(page, 'no-javascript-tapped')
    await context.close()
  }],
  ...([[390, 844, '/'], [360, 740, '/pt'], [844, 390, '/pt'], [1440, 900, '/']] as const).map(([width, height, path]): [string, () => Promise<void>] => [`no scene, ${width}x${height}`, async () => {
    const context = await flat.newContext({ viewport: { width, height }, ...touch(width) }), page = await context.newPage(), where = `no scene, ${width}x${height}`
    await page.goto(server.base + path)
    await page.locator('.failed:not([hidden])').waitFor({ timeout: 60_000 })
    await page.waitForTimeout(500)
    wrong.push(...(await page.evaluate(fits)).map((f) => `${where}: ${f}`))
    // what went wrong is told on the screen, under the face and beside the buttons
    const { x, y, width: w, height: h } = (await page.locator('.failed').boundingBox())!, stage = (await page.locator('.stage').boundingBox())!.height
    const links = await page.locator('.acts a:visible, .cast label').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON() as DOMRect))
    if (x < 0 || x + w > width || y < stage * 0.35 || links.some((b) => b.left < x + w && b.right > x && b.top < y + h && b.bottom > y)) wrong.push(`${where}: what went wrong is told at ${[x, y, w, h].map(Math.round)}`)
    if (!await page.locator(`.figure .clip .of-${FIRST.id}`).isVisible()) wrong.push(`${where}: no picture`)
    await photo(page, `no-scene-${width}x${height}`)
    await context.close()
  }]),
  // the posters on the way there get their height only when somebody comes near them
  ...([[390, 844], [844, 390], [1440, 900]] as const).map(([width, height]): [string, () => Promise<void>] => [`use in your project, ${width}x${height}`, async () => {
    for (const soon of [true, false]) {
      const context = await browser.newContext({ viewport: { width, height }, ...touch(width) }), page = await context.newPage(), where = `use in your project, ${width}x${height}, ${soon ? 'at once' : 'later'}`
      await page.goto(server.base, { waitUntil: 'commit' })
      await page.locator('.acts a[href$="#use"]').waitFor()
      if (!soon) await until(page)
      await page.evaluate(`document.querySelector('.acts a[href$="#use"]').click()`)
      const at = () => page.evaluate(() => Math.round(document.querySelector('#use')!.getBoundingClientRect().top))
      const seen: number[] = []
      for (let i = 0; i < 6; i++) { await page.waitForTimeout(500); seen.push(await at()) }
      if (Math.abs(seen.at(-1)!) > 2) wrong.push(`${where}: it stands ${seen.at(-1)} px from the top`)
      say(where, seen.join(' '))
      await context.close()
    }
  }]),
  ['what is copied', async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }), page = await context.newPage()
    for (const path of ['/', '/pt']) {
      await page.goto(server.base + path)
      await page.locator('.use .copy').first().click()
      const copied = await page.evaluate(() => navigator.clipboard.readText())
      if (copied !== 'npm install humanbuilder3d three@0.188') wrong.push(`${path}: the button copied ${copied}`)
      say('what is copied', path, copied)
    }
    await context.close()
  }],
  ['old addresses', async () => {
    const page = await browser.newPage()
    for (const [from, path] of [['/?s=7&h=1.8', '/demo?s=7&h=1.8'], ['/?view=face', '/demo?view=face'], ['/?lang=pt', '/pt'], ['/pt?s=7', '/demo?s=7'], ['/pt', '/pt'], ['/#use', '/#use']]) {
      await page.goto(server.base + from, { waitUntil: 'commit' })
      await page.waitForURL((url) => url.pathname.replace(/\/$/, '') + url.search + url.hash === path.replace(/^\/#/, '#'), { timeout: 8000, waitUntil: 'commit' }).catch(() => wrong.push(`${from} led to ${page.url()}`))
    }
    await page.close()
  }],
]
try {
  // three at a time: more of them draw at once than one graphics card shows in time
  const wanted = tasks.filter(([name]) => new RegExp(process.argv[3] ?? '').test(name)), next = async () => { for (let task; (task = wanted.shift()); ) await task[1]().catch((why: Error) => wrong.push(`${task![0]}: ${why.message.split('\n')[0]}`)) }
  await Promise.all([next(), next(), next()])
} finally {
  await browser.close()
  await flat.close()
  server.close()
}
console.log(wrong.length ? `\n${wrong.join('\n')}` : '\nThe start is as it should be.')
process.exitCode = wrong.length ? 1 : 0
