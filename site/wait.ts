/** Whether the drawing of the wait stands where the living person comes in, and still shows that person. Used by site/fits.ts. */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, Page } from 'playwright'

/** Pixels of the page that the head, the feet and the sides may be apart. */
const APART = 2
/** Pixels of the page between the outlines, in all but the furthest twentieth of the rows under the hair. */
const OUTLINE = 2
/** The same in most rows of the hair: the ends of curls are soft in the picture, and the scene leaves the thinnest of them out where a person is as small as on a phone that lies on its side. */
const CURLS = 3
/** How far the colours may be apart, of 255: over the whole person, and in the head alone, where hair and face change. A phone held upright shows the picture at the size it was made for; elsewhere it is made larger or smaller, which costs sharpness. */
const COLOUR = { upright: { whole: 3, head: 6.6 }, other: { whole: 7, head: 12 } }
/** Share of the lines that may lie beside the person, and how far under the hair they may begin, as a share of the person. */
const BESIDE = 0.02, UNDER = 0.06
const SCREENS = [[320, 844], [390, 844], [844, 390], [1440, 900]] as const
/** Who draws the picture and the lines of each page. */
const AGAIN: Record<string, string> = { start: 'node site/media.ts cast', demo: 'node site/media.ts demo && node site/demo-first.ts' }

/** In the page: time stands still at the moment the page shows the person, and what covered them stays to be looked at. */
function stopAtTheMoment(): void {
  const next = requestAnimationFrame.bind(window)
  let now = 0, shown: number | undefined
  window.requestAnimationFrame = (draw) => next((real) => { if (shown === undefined) now = real; draw(now) })
  Object.defineProperty(window, 'SHOWN', { get: () => shown, set: (ms: number) => void (shown = ms) })
  window.addEventListener('transitionend', (e) => shown !== undefined && e.stopImmediatePropagation(), true)
}

/** In the page, without a graphics card: it takes itself for a tab that nobody sees until the person is there. Such a page is never tired of waiting, and one step alone may take minutes here. */
const patient = () => void Object.defineProperty(document, 'hidden', { get: () => (window as unknown as { SHOWN?: number }).SHOWN === undefined })
/** Until the person is there. A page that gives up says why, and nobody waits any longer. */
async function shown(tab: Page, timeout: number): Promise<void> {
  const end = await tab.waitForFunction(`window.SHOWN !== undefined ? 'shown' : document.querySelector('.failed:not([hidden])')?.innerText`, undefined, { timeout })
  const said = await end.jsonValue()
  if (said !== 'shown') throw new Error(`the page gave up: ${String(said).replace(/\s+/g, ' ')}`)
}

interface Seen { apart: Record<string, number>; outline: number; curls: number; whole: number; head: number; beside: number; under: number }
/** In the page: three pictures on a green ground, `wide` pixels to one of the page. Nobody here is as green as the ground, not even in the shadow on the floor. */
async function compare({ drawing, living, lines, wide }: { drawing: string; living: string; lines: string; wide: number }): Promise<Seen> {
  const read = async (png: string) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), to = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })!
    to.drawImage(image, 0, 0)
    const { data, width, height } = to.getImageData(0, 0, image.width, image.height), there = new Uint8Array(width * height), rows: [number, number][] = []
    const green = (i: number) => (data[i + 1] - Math.max(data[i], data[i + 2])) / Math.max(12, data[i + 1]), ground = green(0)
    for (let y = 0; y < height; y++) {
      const row: [number, number] = [Infinity, -Infinity]
      for (let x = 0; x < width; x++) if (green((y * width + x) * 4) < ground / 2) {
        there[y * width + x] = 1
        row[0] = Math.min(row[0], x)
        row[1] = x
      }
      rows.push(row)
    }
    const filled = rows.map((_, y) => y).filter((y) => rows[y][1] >= rows[y][0])
    // one curl that stands up is not the crown yet
    const crown = filled.find((y) => there.subarray(y * width, (y + 1) * width).reduce((sum, one) => sum + one, 0) >= 3 * wide)
    return { data, width, height, there, rows, box: { head: crown ?? NaN, feet: filled.at(-1)!, left: Math.min(...rows.map((r) => r[0])), right: Math.max(...rows.map((r) => r[1])) } }
  }
  const [a, b, l] = [await read(drawing), await read(living), await read(lines)], { width, height } = b
  const apart = Object.fromEntries((Object.keys(b.box) as (keyof typeof b.box)[]).map((side) => [side, (a.box[side] - b.box[side]) / wide]))
  const under = b.box.head + (b.box.feet - b.box.head) * 0.2, gaps = (all: number, from: number, to: number) => {
    const found = b.rows.flatMap((row, y) => (y < from || y >= to || row[1] < row[0] || a.rows[y][1] < a.rows[y][0] ? [] : [Math.max(Math.abs(row[0] - a.rows[y][0]), Math.abs(row[1] - a.rows[y][1])) / wide])).sort((p, q) => p - q)
    return found[Math.floor(found.length * all)] ?? Infinity
  }
  const colours = (to: number) => {
    let sum = 0, count = 0
    for (let y = b.box.head; y < to; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (!a.there[i] || !b.there[i]) continue
      for (let k = 0; k < 3; k++) sum += Math.abs(a.data[i * 4 + k] - b.data[i * 4 + k])
      count += 3
    }
    return count ? sum / count : 255
  }
  let beside = 0, all = 0
  const near = Math.round(2 * wide), held = (x: number, y: number) => { for (let v = -near; v <= near; v += near) for (let u = -near; u <= near; u += near) if (b.there[(y + v) * width + x + u]) return true; return false }
  for (let y = near; y < height - near; y++) for (let x = near; x < width - near; x++) if (l.there[y * width + x]) all++, held(x, y) || beside++
  return { apart, outline: gaps(0.95, under, height), curls: gaps(0.5, 0, under), whole: colours(b.box.feet), head: colours(b.box.head + (b.box.feet - b.box.head) * 0.14), beside: all ? beside / all : 1, under: Math.abs(l.box.head - b.box.head) / (b.box.feet - b.box.head) }
}

/** All side by side, or without a graphics card one after the other: two pages that draw at once leave neither time for a picture. */
async function each<T>(soft: boolean, list: T[], look: (one: T) => Promise<void>): Promise<void> {
  if (!soft) return void (await Promise.all(list.map(look)))
  for (const one of list) await look(one)
}

const ALONE = (what: string) => `
  *, ::before, ::after { transition: none !important; }
  body *, body :is(canvas, .figure, .figure *) { visibility: hidden !important; }
  html, body, #stage, #making, .stage { background: #0f0 !important; mask-image: none !important; }
  #making { opacity: 1 !important; }
  body :is(${what}) { visibility: visible !important; opacity: 1 !important; }
  .bones { stroke: #fff !important; }`

async function photograph(page: Page, what: string, timeout: number): Promise<string> {
  await page.evaluate((css) => {
    const style = document.querySelector('#alone') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'alone' }))
    style.textContent = css
    const root = document.querySelector('main > div')?.shadowRoot
    const canvas = root?.querySelector('canvas')
    if (canvas) {
      canvas.parentElement!.style.background = '#0f0'
      canvas.style.visibility = css.includes('.stage canvas') ? 'visible' : 'hidden'
    }
  }, ALONE(what))
  // the renderer follows a new size a picture later
  await page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise((next) => setTimeout(() => requestAnimationFrame(next))) })
  const stage = await page.locator('canvas').first().evaluate((canvas) => {
    const { x, y, width, height } = canvas.getBoundingClientRect()
    return { x: x + scrollX, y: y + scrollY, width, height }
  })
  return (await page.screenshot({ clip: stage, fullPage: true, timeout })).toString('base64')
}

/** Opens the start and the demo, in both languages, with WebGPU and with WebGL 2, and says what is wrong. `soft` is for a computer without a graphics card: WebGL 2 alone, and one screen. */
export async function waits(browser: Browser, base: string, soft: boolean, to?: string): Promise<string[]> {
  const wrong: string[] = [], wide = soft ? 1 : 2, timeout = soft ? 400_000 : 90_000
  for (const gl of soft ? [true] : [false, true]) await each(soft, [['start', '/'], ['start', '/pt'], ['demo', '/demo?lang=en'], ['demo', '/demo?lang=pt'], ['demo', '/demo?view=person']].filter(([, path]) => !soft || !/pt|view/.test(path)), async ([page, path]) => {
    const address = `${path.replace('?lang=en', '')}${gl ? `${path.replace('?lang=en', '').includes('?') ? '&' : '?'}gl=1` : ''}`, context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: wide }), tab = await context.newPage()
    tab.setDefaultTimeout(timeout)
    await tab.addInitScript(stopAtTheMoment)
    if (page === 'demo') await tab.addInitScript(watchLines)
    if (soft) await tab.addInitScript(patient)
    let step = 'opening the page'
    try {
      await tab.goto(base + address)
      step = 'waiting for the person'
      await shown(tab, timeout)
      if (page === 'demo' && !await tab.evaluate('LINES.covered')) wrong.push(`${address}: the loading was never seen`)
      await tab.waitForTimeout(400)
      await tab.evaluate(`{ const { scene } = PERSONVIEW.stage; scene.backgroundNode = null; scene.background = scene.children.find((o) => o.isLight).color.clone().setRGB(0, 1, 0) }`)
      for (const [width, height] of soft || path.includes('view') ? [SCREENS[1]] : SCREENS) {
        await tab.setViewportSize({ width, height })
        const take = (name: string, what: string) => { step = `photographing the ${name} at ${width}`; return photograph(tab, what, timeout) }
        const drawing = await take('drawing', '.figure .clip, .figure .clip *'), lines = await take('lines', '.figure .bones, .figure .bones *'), living = await take('living person', '#stage > canvas, .stage canvas')
        step = `comparing at ${width}`
        const seen = await tab.evaluate(compare, { drawing, living, lines, wide }), where = `${width} ${address}`
        console.log(where.padEnd(28), Object.entries(seen.apart).map(([side, px]) => `${side} ${px.toFixed(1)}`).join('  '), ` outline ${seen.outline.toFixed(1)} px, hair ${seen.curls.toFixed(1)}  colour ${seen.whole.toFixed(1)}, head ${seen.head.toFixed(1)}  lines beside ${(seen.beside * 100).toFixed(1)}%, under the top ${(seen.under * 100).toFixed(1)}%`)
        if (Number.isNaN(seen.apart.head)) { wrong.push(`${where}: no drawing of the wait, or nobody who comes`); continue }
        const colour = COLOUR[width < 600 ? 'upright' : 'other'], found = [
          ...Object.entries(seen.apart).filter(([, px]) => !(Math.abs(px) <= APART)).map(([side, px]) => `the ${side} ${Math.abs(px).toFixed(1)} px ${side === 'left' || side === 'right' ? (px < 0 ? 'too far left' : 'too far right') : px < 0 ? 'too high' : 'too low'}`),
          ...(seen.outline > OUTLINE ? [`the outline ${seen.outline.toFixed(1)} px apart`] : []),
          ...(seen.curls > CURLS ? [`the hair ${seen.curls.toFixed(1)} px apart`] : []),
          ...(seen.whole > colour.whole || seen.head > colour.head ? [`other colours (${seen.whole.toFixed(1)}, in the head ${seen.head.toFixed(1)})`] : []),
          ...(seen.beside > BESIDE ? [`${(seen.beside * 100).toFixed(0)}% of the lines beside the person`] : []),
          ...(!(seen.under <= UNDER) ? [`the head of the lines ${(seen.under * 100).toFixed(0)}% of the person away from the top`] : []),
        ]
        if (found.length) wrong.push(`${where}: the drawing of the wait is not the person who comes: ${found.join(', ')}. If the person has changed, run ${AGAIN[page]}`)
        if (to) for (const [name, png] of Object.entries({ drawing, lines, living })) writeFileSync(join(to, `wait${address.replace(/\W+/g, '-')}-${width}-${name}.png`), Buffer.from(png, 'base64'))
      }
    } catch (why) {
      wrong.push(`${address}, ${step}: ${(why as Error).message.split('\n')[0]}`)
    }
    await context.close()
  })
  wrong.push(...await crossed(browser, base, soft, timeout))
  return wrong
}

/** In the page: counts the pictures in which somebody is in sight with the lines of the wait over them. */
function watchLines(): void {
  const seen = { over: 0, covered: 0 }
  Object.assign(window, { LINES: seen })
  const look = () => {
    const cover = document.querySelector('#making'), lines = cover?.querySelector('.bones')
    // before that the cover is closed; in the stage it never is
    const open = cover && (cover.classList.contains('over') || cover.parentElement!.id === 'stage')
    if (cover && !cover.classList.contains('over') && cover.checkVisibility() && lines?.checkVisibility() && Number(getComputedStyle(lines).opacity) > 0.02) seen.covered++
    if (open && lines?.checkVisibility() && Number(getComputedStyle(lines).opacity) * Number(getComputedStyle(cover).opacity) > 0.02) seen.over++
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
/** Whoever is not the person of the lines never wears them: three people, one seen close, somebody else, and the one who is there when the next tab is tapped. */
async function crossed(browser: Browser, base: string, soft: boolean, timeout: number): Promise<string[]> {
  const wrong: string[] = []
  await each(soft, ['/demo?view=life', '/demo?view=face', '/demo?s=21', '/demo'], async (path) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), tab = await context.newPage(), taps = path === '/demo'
    let step = 'opening the page'
    tab.setDefaultTimeout(timeout)
    await tab.addInitScript(watchLines)
    if (soft) await tab.addInitScript(patient)
    try {
      await tab.goto(`${base}${path}${soft ? (path.includes('?') ? '&gl=1' : '?gl=1') : ''}`)
      step = 'waiting for the person'
      await shown(tab, timeout)
      if (taps) {
        step = 'waiting for the close-up after the tap'
        // the lines go from the first person, who does wear them
        await tab.waitForFunction(`!document.querySelector('#making')`)
        await tab.evaluate('LINES.over = 0')
        await tab.getByRole('button', { name: 'Face', exact: true }).click()
        await tab.locator('canvas[aria-busy=false]').waitFor()
        await tab.locator('button[aria-pressed=true][aria-label=Face]').waitFor()
      }
      await tab.waitForTimeout(600)
      const { over, covered } = await tab.evaluate<{ over: number; covered: number }>('LINES')
      console.log(path.padEnd(28), `${over} pictures with lines over somebody, ${covered} of the initial wait`)
      if (over) wrong.push(`${path}${taps ? ', then Face' : ''}: the lines of the wait over somebody else in ${over} pictures`)
      if (!covered) wrong.push(`${path}: the loading was never seen, so nothing was looked at`)
    } catch (why) {
      wrong.push(`${path}, ${step}: ${(why as Error).message.split('\n')[0]}`)
    }
    await context.close()
  })
  return wrong
}
