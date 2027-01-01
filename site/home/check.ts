/**
 * node site/home/check.ts [<folder for photos>] [<part of the names of the checks to run>] : looks at the start of the built site, in dist or in the folder DIST, on phones and desks, and fails when
 * the name, the buttons or the cast are cut or lie over the face of the shortest or the tallest person, the page is wider than its screen, the scene and the page differ in color, a word of the code cannot be read beside somebody's colors, a tap or a key does not change the person at once,
 * a picture of the page shows another person, color or name than the one chosen, also while the page loads, the scene is drawn larger than a graphics card takes, a poster on a phone leaves out an end of what its word promises,
 * or somebody without JavaScript, without a scene, with a lost one or with an old address finds nothing.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type BrowserContextOptions, type Page } from 'playwright'
import { fromLink, personOf, weigh } from '../../src/index.ts'
import { BY_NAME, ON_NPM } from '../../tools/library/install.ts'
import { programFrom } from '../code.ts'
import { serve } from '../serve.ts'
import { CAST, FIRST, type CastMember } from './cast.ts'
import { drawing } from './letters.ts'
import { FILMS, RANGES } from './posters.ts'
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
/** Whether the ground and the name are in the scene as the page has them. */
async function painted(page: Page, star: CastMember, where: string): Promise<string> {
  const { id } = star, at = await page.evaluate(() => { const b = [...document.querySelectorAll('.lettering.still svg')].find((e) => getComputedStyle(e).display !== 'none')!.getBoundingClientRect(), v = [...document.querySelectorAll<SVGSVGElement>('.lettering.still svg')].find((e) => getComputedStyle(e).display !== 'none')!.viewBox.baseVal, s = Math.min(b.width / v.width, b.height / v.height), left = b.left + (b.width - v.width * s) / 2; return { left, top: b.top, s, height: v.height } })
  // every letter of the cast has ink at one of these places of its left edge
  const rows = [0.06, 0.3, 0.5, 0.94].map((y): [number, number] => [at.left + 70 * at.s, at.top + at.height * at.s * y]), seen = await colors(page, [[3, at.top + 30], ...rows]), { field, ink } = tonesOf(star.color, star.text)
  if (far(seen[0], field) > 2) wrong.push(`${where}: the ground of ${id} is ${seen[0]} in the scene and ${field} on the page`)
  if (!seen.slice(1).some((c) => far(c, ink) <= 2)) wrong.push(`${where}: the name of ${id} is ${seen.slice(1)} in the scene and ${ink} on the page`)
  return seen[0]
}
/**
 * In the page: whom the page says is chosen, whether the living person can be seen, and from a picture of the screen the ground beside them and who of the cast wears that shirt.
 * The shirts are told apart by the pictures of the cast, which the scene has no part in.
 */
async function who(page: Page, name?: string): Promise<{ chosen: string; alive: boolean; ground: string; shirt: string }> {
  const state = () => page.evaluate(() => { const canvas = document.querySelector<HTMLElement>('.stage canvas')!; return { chosen: document.querySelector<HTMLInputElement>('.cast :checked')!.value, alive: Number(getComputedStyle(canvas).opacity) === 1 } })
  for (;;) {
    const before = await state(), picture = await page.screenshot(), after = await state()
    // a tap between the two says nothing about the picture
    if (before.chosen !== after.chosen || before.alive !== after.alive) continue
    if (name && to) writeFileSync(join(to, `${name}.png`), picture)
    return { ...before, ...await page.evaluate(async (png) => {
      const read = (image: CanvasImageSource, x: number, y: number, r: number) => {
        const canvas = new OffscreenCanvas(2 * r + 1, 2 * r + 1).getContext('2d')!
        canvas.drawImage(image, r - Math.round(x), r - Math.round(y))
        const { data } = canvas.getImageData(0, 0, 2 * r + 1, 2 * r + 1)
        return [0, 1, 2].map((k) => { const all = [...data].filter((_, i) => i % 4 === k).sort((a, b) => a - b); return all[all.length >> 1] })
      }
      const shot = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), { width, height } = document.querySelector('.stage')!.getBoundingClientRect(), scale = shot.width / innerWidth
      const ground = `#${read(shot, 3 * scale, 100 * scale, 0).map((v) => v.toString(16).padStart(2, '0')).join('')}`, chest = read(shot, (width / 2) * scale, height * 0.45 * scale, Math.round(height * 0.012 * scale))
      const near: [number, string][] = []
      for (const image of document.querySelectorAll<HTMLImageElement>('.figure .clip img')) {
        image.loading = 'eager'
        await image.decode()
        const shirt = read(image, image.naturalWidth / 2, (image.naturalHeight * (0.45 + 0.035)) / 1.5, 6)
        near.push([Math.hypot(...shirt.map((v, k) => v - chest[k])), image.className.slice(3)])
      }
      return { ground, shirt: near.sort(([a], [b]) => a - b)[0][1] }
    }, picture.toString('base64')) }
  }
}
/** In the page: whether the shadow and the bones that somebody forms from are those of whoever is chosen. Bones that are theirs lie inside their picture from end to end. */
const form = async () => {
  const found: string[] = [], chosen = document.querySelector<HTMLInputElement>('.cast :checked')!.value, seen = (e: Element) => getComputedStyle(e).display !== 'none'
  const image = document.querySelector<HTMLImageElement>(`.figure .clip .of-${chosen}`)!
  await image.decode()
  const shades = [...document.querySelectorAll<HTMLImageElement>('.figure .shade')].filter(seen), bones = [...document.querySelectorAll<SVGSVGElement>('.figure .bones')].filter(seen)
  if (shades.length !== 1 || shades[0].src !== image.src) found.push(`the shadow is ${shades.map((e) => e.src.split('/').pop())}`)
  if (bones.length !== 1) found.push(`${bones.length} times bones`)
  const { width, height } = bones[0].viewBox.baseVal, to = new OffscreenCanvas(width, height).getContext('2d')!, path = bones[0].querySelector('path')!, long = path.getTotalLength(), COUNT = 1000
  to.drawImage(image, 0, 0, width, height)
  const { data } = to.getImageData(0, 0, width, height)
  let out = 0
  for (let i = 0; i <= COUNT; i++) { const { x, y } = path.getPointAtLength((long * i) / COUNT); if (data[(Math.round(y) * width + Math.round(x)) * 4 + 3] < 128) out++ }
  if (out > COUNT * 0.02) found.push(`${((out / COUNT) * 100).toFixed(1)}% of the bones lie outside of them`)
  return { chosen, found }
}
/** Looks at the page again and again until `end`, and at every picture of it with somebody alive asks that they, their ground and the page are of the same person. */
async function agree(page: Page, where: string, end: () => Promise<boolean>, name = ''): Promise<void> {
  const seen: string[] = [], forms = new Set<string>()
  for (let i = 0, last = false; !last; i++) {
    last = await end()
    const { chosen, alive, ground, shirt } = await who(page, name && `${name}-${String(i).padStart(2, '0')}`), { field } = tonesOf(CAST.find(({ id }) => id === chosen)!.color, CAST.find(({ id }) => id === chosen)!.text)
    seen.push(`${alive ? '' : '*'}${shirt}`)
    const drawn = await page.evaluate(form)
    if (drawn.chosen === chosen && drawn.found.length) drawn.found.forEach((f) => forms.add(f))
    if (far(ground, field) > 2) wrong.push(`${where}, picture ${i}: the ground is ${ground}, and that of ${chosen} is ${field}`)
    if (alive && shirt !== chosen) wrong.push(`${where}, picture ${i}: ${shirt} stands there, and ${chosen} is chosen`)
  }
  wrong.push(...[...forms].map((f) => `${where}: ${f}`))
  say(where, seen.join(' '))
}
/** In the page: how many pictures the scene draws in half a second. */
const draws = async () => {
  const { stage } = (window as unknown as { PERSONVIEW: { stage: { onFrame(what: () => void): () => void } } }).PERSONVIEW
  let count = 0
  const stop = stage.onFrame(() => void count++)
  await new Promise((next) => setTimeout(next, 500))
  stop()
  return count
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
/** Milliseconds after which one check is given up. */
const LIMIT = 80 * SLOW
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
      say(where, id, `${took.ms.toFixed(0)} ms until they live, ground ${await painted(page, star, where)}`)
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
      if (!to || (id !== 'alma' && id !== 'iris')) continue
      // the posters above get their height as they are passed
      for (let i = 0; i < 3; i++) { await page.evaluate(`document.querySelector('.use').scrollIntoView({ behavior: 'instant' })`); await page.waitForTimeout(300) }
      await page.locator('.use').screenshot({ path: join(to, `code-${id}-${width}.png`) })
    }
    await context.close()
  }]),
  // somebody else is chosen while the files come, while the first person is made, while the pictures are counted, and in the moment in which the scene covers the picture
  ...([[1440, 900], [390, 844]] as const).flatMap(([width, height]) => (['files', 'people', 'frames', 'shown'] as const).map((when): [string, () => Promise<void>] => [`chosen while it loads, ${when} ${width}x${height}`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, ...touch(width) }), page = await context.newPage(), where = `chosen while it loads, ${when} ${width}`, star = CAST.find(({ id }) => id === 'oscar')!
    page.on('pageerror', (e) => wrong.push(`${where}: ${e.message}`))
    let go = () => {}
    const wait = new Promise<void>((next) => (go = next))
    if (when === 'files') await page.route(/\.bin/, async (route) => { await wait; await route.continue().catch(() => {}) })
    await page.addInitScript(({ when, id }) => {
      const page = window as unknown as { PERSONVIEW?: unknown; STEPS?: [number, string, number][]; TAPPED?: number }
      const look = () => {
        const now = when === 'files' ? page.PERSONVIEW : when === 'shown' ? document.documentElement?.classList.contains('shown') : page.STEPS?.some(([, part]) => part === when)
        if (!now) return void requestAnimationFrame(look)
        document.querySelector<HTMLInputElement>(`#who-${id}`)!.click()
        page.TAPPED = performance.now()
      }
      look()
    }, { when, id: star.id })
    await page.goto(server.base)
    await page.waitForFunction('window.TAPPED', undefined, { timeout: 90_000 })
    if (when === 'files') setTimeout(go, 600)
    let since = 0
    await agree(page, where, async () => {
      if (await page.evaluate('!!window.SHOWN && !document.documentElement.classList.contains("changing")')) since ||= Date.now()
      return !!since && Date.now() - since > 1500
    }, `choice-${when}-${width}`)
    await painted(page, star, where)
    const label = await page.locator('.stage canvas').getAttribute('aria-label')
    if (!label!.startsWith(`${star.character.name}.`)) wrong.push(`${where}: the picture is called ${label}`)
    await context.close()
  }])),
  // a finger on the height just after a tap on the neighbor, who may be in any part of being made ahead
  ['the height of whoever is on the way', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.on('pageerror', (e) => wrong.push(`the height of whoever is on the way: ${e.message}`))
    await page.goto(server.base)
    await until(page)
    for (const wait of [300, 800, 1300, 1800, 2400, 3200, 1000]) {
      await page.waitForTimeout(wait)
      const metres = await page.evaluate(async () => {
        const all = [...document.querySelectorAll<HTMLInputElement>('.cast input')], height = document.querySelector<HTMLInputElement>('#height')!
        all[(all.findIndex((one) => one.checked) + 1) % all.length].click()
        await new Promise((next) => setTimeout(next, 150))
        height.value = String(Number(height.value) + 0.03)
        height.dispatchEvent(new Event('input', { bubbles: true }))
        return Number(height.value)
      })
      let since = 0
      await agree(page, `the height 150 ms after a tap, ${wait} ms after the last`, async () => {
        const there = await page.evaluate((metres) => !document.documentElement.classList.contains('changing') && document.querySelector('.stage canvas')!.getAttribute('aria-label')!.includes(metres), metres.toFixed(2))
        if (there) since ||= Date.now()
        return !!since && Date.now() - since > 400
      }, `height-${wait}`)
    }
    await page.close()
  }],
  ...([['/', 'Characters', 'Making a person', 'The person is ready'], ['/pt', 'Personagens', 'Fazendo uma pessoa', 'A pessoa está pronta']] as const).map(([path, group, making, ready]): [string, () => Promise<void>] => [`what is said, ${path}`, async () => {
    const page = await browser.newPage(), status = page.locator('.hero').getByRole('status').and(page.locator('p'))
    await page.goto(server.base + path)
    await status.filter({ hasText: making }).waitFor({ state: 'attached', timeout: 10_000 }).catch(() => wrong.push(`${path}: nobody hears "${making}"`))
    await until(page)
    if (await status.textContent() !== ready) wrong.push(`${path}: nobody hears "${ready}", but "${await status.textContent()}"`)
    if (!await page.getByRole('group', { name: group, exact: true }).count()) wrong.push(`${path}: the cast is not called "${group}", but "${await page.locator('.cast legend').textContent()}"`)
    say('what is said', path, await status.textContent())
    await page.close()
  }]),
  ...([[390, 844], [1440, 900]] as const).map(([width, height]): [string, () => Promise<void>] => [`the keyboard in the code, ${width}x${height}`, async () => {
    const context = await browser.newContext({ viewport: { width, height }, ...touch(width) }), page = await context.newPage(), where = `the keyboard in the code at ${width}`
    await page.goto(server.base)
    await page.keyboard.press('Tab')
    for (const [i, pre] of (await page.locator('.home .code pre').all()).entries()) {
      await pre.focus()
      // letters that stand in a corner which the round edge takes away
      const { seen, cut } = await pre.evaluate((pre) => {
        const { left, top, right, bottom } = pre.getBoundingClientRect(), round = Math.min(parseFloat(getComputedStyle(pre).borderTopLeftRadius), (right - left) / 2, (bottom - top) / 2), walk = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT), cut = new Set<string>()
        for (let node; (node = walk.nextNode()); ) for (const { 0: word, index } of node.textContent!.matchAll(/\S/g)) {
          const range = document.createRange()
          range.setStart(node, index), range.setEnd(node, index + 1)
          const b = range.getBoundingClientRect(), x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2
          if (x < left || x > right) continue
          const a = Math.max(0, round - Math.min(x - left, right - x)), c = Math.max(0, round - Math.min(y - top, bottom - y))
          if (a && c && Math.hypot(a, c) > round) cut.add(word)
        }
        return { seen: pre.matches(':focus-visible'), cut: [...cut].join('') }
      })
      if (!seen) wrong.push(`${where}: box ${i} does not show that it has the keyboard`)
      if (cut) wrong.push(`${where}: box ${i} loses ${cut}`)
      if (to) await pre.screenshot({ path: join(to, `focus-${i}-${width}.png`) })
    }
    await context.close()
  }]),
  // wider than a graphics card draws at two pixels to one, opened so and grown to it; and as sharp as ever on the usual ones
  ...([[5120, 1440, false], [5120, 1440, true], [5120, 2880, false], [10240, 2880, false], [3440, 1440, false], [2560, 1440, false], [1440, 900, false]] as const).map(([width, height, grows]): [string, () => Promise<void>] => [`a window of ${width}x${height}${grows ? ', grown' : ''}`, async () => {
    const page = await browser.newPage({ viewport: grows ? { width: 1440, height: 900 } : { width, height } }), where = `a window of ${width}x${height}${grows ? ', grown' : ''}`, problems: string[] = []
    page.on('pageerror', (e) => problems.push(e.message))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text().split('\n')[0]))
    await page.goto(server.base)
    await until(page).catch(() => problems.push('nobody came'))
    if (grows) await page.setViewportSize({ width, height })
    await page.waitForTimeout(1500)
    const size = await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.stage canvas')!; return { wide: c.width, tall: c.height, ratio: c.width / c.clientWidth } }), { chosen, alive, shirt } = await who(page)
    if (Math.max(size.wide, size.tall) > 8192 || size.wide * size.tall > 18e6) problems.push(`${size.wide} x ${size.tall} pixels are drawn`)
    if (width <= 3440 && Math.abs(size.ratio - 2) > 0.01) problems.push(`${size.ratio.toFixed(2)} pixels to one`)
    if (!alive || shirt !== chosen) problems.push('nobody is seen')
    wrong.push(...new Set(problems.map((p) => `${where}: ${p}`)))
    await photo(page, `window-${width}x${height}${grows ? '-grown' : ''}`)
    say(where, `${size.wide} x ${size.tall}, ${size.ratio.toFixed(2)} to one`)
    await page.close()
  }]),
  // both ends of what the word promises stand on the screen of a phone, and nothing has to be swiped
  ...([390, 320] as const).map((width): [string, () => Promise<void>] => [`both ends of the posters, ${width}`, async () => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, ...touch(width) }), page = await context.newPage()
    await page.goto(server.base)
    await until(page)
    for (const { id, metres, narrow } of RANGES) {
      const image = page.locator(`.range.${id} img`), where = `${id} at ${width}`
      for (let i = 0; i < 3; i++) { await image.evaluate((e) => e.scrollIntoView({ block: 'end', behavior: 'instant' })); await page.waitForTimeout(250) }
      if (to) await page.locator(`.range.${id}`).screenshot({ path: join(to, `poster-${id}-${width}.png`) })
      const heads = await image.evaluate(async (image: HTMLImageElement, { metres, narrow }) => {
        await image.decode()
        const box = image.getBoundingClientRect(), from = Math.max(0, -box.left), wide = Math.round(Math.min(screen.width, box.right) - Math.max(0, box.left)), tall = Math.round(box.height), to = new OffscreenCanvas(wide, tall).getContext('2d')!
        to.drawImage(image, -from, 0, box.width, box.height)
        const { data } = to.getImageData(0, 0, wide, tall), metre = tall / (image.currentSrc.includes('narrow') ? narrow : metres)
        const top = Array.from({ length: wide }, (_, x) => { for (let y = 0; y < tall; y++) if (data[(y * wide + x) * 4 + 3] > 128) return y; return tall })
        const light = (x: number, y: number) => { const all: number[] = []; for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) { const at = (Math.round(y + k) * wide + Math.round(x + i)) * 4; all.push((data[at] + data[at + 1] + data[at + 2]) / 3) } return all.sort((a, b) => a - b)[12] }
        const heads: { x: number; height: number; face: number; hair: number }[] = [], near = Math.round(metre * 0.1)
        for (let x = Math.round(metre * 0.06); x < wide - metre * 0.06; x++) {
          const around = top.slice(Math.max(0, x - near), x + near + 1)
          if (top[x] > tall * 0.9 || top[x] > Math.min(...around) || (heads.length && x - heads.at(-1)!.x < near)) continue
          heads.push({ x, height: 1 - top[x] / tall, face: Math.round(light(x, top[x] + metre * 0.13)), hair: Math.round(light(x, top[x] + metre * 0.03)) })
        }
        return heads
      }, { metres, narrow: narrow.metres })
      say(where, heads.map((h) => `${h.x}: ${h.height.toFixed(2)} ${h.face} ${h.hair}`).join(' | '))
      const ends = (key: 'height' | 'face' | 'hair') => { const all = heads.map((h) => h[key]); return Math.min(...all) / Math.max(...all) }
      // 1.40 m beside 2.08 m, with the strip of floor below the feet; the next shortest would be 0.75
      if (id === 'body' && !(ends('height') < 0.72)) wrong.push(`${where}: the shortest person that is seen has ${ends('height').toFixed(2)} of the height of the tallest`)
      if (id === 'age' && !(heads.length > 1 && heads.at(-1)!.hair > 2 * heads[0].hair)) wrong.push(`${where}: nobody is old beside somebody young`)
      if (id === 'skin' && !(ends('face') < 0.45)) wrong.push(`${where}: the darkest face that is seen has ${ends('face').toFixed(2)} of the light of the lightest`)
    }
    await context.close()
  }]),
  // beside each other where there is room, and never larger than they were filmed
  ...([390, 1440, 1920, 2560, 3440] as const).map((width): [string, () => Promise<void>] => [`the films at ${width}`, async () => {
    const context = await browser.newContext({ viewport: { width, height: width < 900 ? 844 : 1000 }, ...touch(width) }), page = await context.newPage(), boxes: { left: number; top: number; width: number }[] = []
    await page.goto(server.base)
    await until(page)
    for (const { id } of FILMS.slice(1)) {
      const film = page.locator(`.film.${id}`)
      for (let i = 0; i < 3; i++) { await film.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(250) }
      const [video, still] = await Promise.all(['video', 'img'].map((kind) => film.locator(kind).evaluate((e) => { const { left, top, width, height } = e.getBoundingClientRect(); return { left, top: top + scrollY, width, height, filmed: e instanceof HTMLImageElement ? e.naturalWidth : 0 } })))
      // one of which a small part is on the screen does not play, and has not been asked for
      await film.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth || new Promise((next) => { v.addEventListener('loadedmetadata', next, { once: true }); v.preload = 'metadata' }))
      const filmed = await film.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth)
      if (video.width > filmed + 0.5) wrong.push(`the film ${id} at ${width} is ${video.width} wide and was filmed ${filmed} wide`)
      if (Math.abs(video.width - still.width) > 0.5 || Math.abs(video.left - still.left) > 0.5) wrong.push(`the film ${id} at ${width} does not lie on its first picture`)
      boxes.push(video)
      say(`the film ${id} at ${width}`, `${video.width} wide, filmed ${filmed}`)
    }
    const [a, b] = boxes
    if (width < 900 ? a.width !== width || b.width !== width : Math.abs(a.top - b.top) > 1 || b.left <= a.left) wrong.push(`the films at ${width} stand at ${boxes.map(({ left, top, width }) => [left, top, width].map(Math.round).join(' ')).join(' and ')}`)
    if (to) await page.screenshot({ path: join(to, `films-${width}.png`) })
    await context.close()
  }]),
  // what the browser takes away comes back with the button, and until then nothing works for nobody
  ...(['in use', 'loading', 'files'] as const).map((when): [string, () => Promise<void>] => [`the scene is lost, ${when}`, async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...touch(390) }), page = await context.newPage(), where = `the scene is lost, ${when}`
    page.on('pageerror', (e) => wrong.push(`${where}: ${e.message}`))
    let go = () => {}
    const wait = new Promise<void>((next) => (go = next))
    if (when === 'files') await page.route(/\.bin/, async (route) => { await wait; await route.abort().catch(() => {}) })
    await page.goto(`${server.base}/?gl=1`)
    if (when === 'in use') await until(page)
    else await page.waitForFunction(when === 'files' ? 'window.PERSONVIEW' : 'window.STEPS?.some(([, part]) => part === "people")', undefined, { timeout: 60_000 })
    await page.waitForTimeout(when === 'in use' ? 1500 : 100)
    if (when === 'files') go()
    else await page.evaluate(() => (window as unknown as { PERSONVIEW: { stage: { renderer: { backend: { gl: WebGL2RenderingContext } } } } }).PERSONVIEW.stage.renderer.backend.gl.getExtension('WEBGL_lose_context')!.loseContext())
    await page.locator('.failed:not([hidden])').waitFor({ timeout: 10_000 }).catch(() => { throw new Error('nobody is told') })
    await page.waitForTimeout(800)
    await photo(page, `lost-${when.replace(' ', '-')}`)
    const state = () => page.evaluate(() => ({ figure: getComputedStyle(document.querySelector('.figure')!).visibility, canvas: getComputedStyle(document.querySelector('.stage canvas')!).opacity, panel: getComputedStyle(document.querySelector('.panel')!).display }))
    if (JSON.stringify(await state()) !== '{"figure":"visible","canvas":"0","panel":"none"}') wrong.push(`${where}: ${JSON.stringify(await state())}`)
    const left = await page.evaluate(draws)
    // away and back, which wakes a scene that rests out of sight
    await page.evaluate('scrollTo({ top: 3000, behavior: "instant" })')
    await page.waitForTimeout(400)
    await page.evaluate('scrollTo({ top: 0, behavior: "instant" })')
    await page.waitForTimeout(400)
    const woken = await page.evaluate(draws)
    if (left || woken) wrong.push(`${where}: ${left} pictures are drawn for nobody in half a second, and ${woken} after a way down and back`)
    await page.evaluate("document.querySelector('#who-oscar').click()")
    await page.waitForTimeout(800)
    if (!await page.locator('.figure .clip .of-oscar').isVisible() || (await state()).figure !== 'visible') wrong.push(`${where}: a tap does not change the picture`)
    say(where, left, woken)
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
      if (copied !== (ON_NPM ? BY_NAME : programFrom(FIRST).trimEnd())) wrong.push(`${path}: the button copied ${copied}`)
      if (!ON_NPM && /npm install/.test(await page.locator('main').innerText())) wrong.push(`${path}: it installs a package that is not on npm`)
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
  const wanted = tasks.filter(([name]) => new RegExp(process.argv[3] ?? '').test(name))
  // whoever waits for something that never comes lets the others go on
  const late = (ms: number) => new Promise<never>((_, no) => void setTimeout(() => no(new Error(`it did not end in ${ms / 1000} s`)), ms).unref())
  const next = async () => { for (let task; (task = wanted.shift()); ) await Promise.race([task[1](), late(LIMIT)]).catch((why: Error) => wrong.push(`${task![0]}: ${why.message.split('\n')[0]}`)) }
  await Promise.all([next(), next(), next()])
} finally {
  await browser.close()
  await flat.close()
  server.close()
}
console.log(wrong.length ? `\n${wrong.join('\n')}` : '\nThe start is as it should be.')
process.exitCode = wrong.length ? 1 : 0
