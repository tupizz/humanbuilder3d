/** Whether the drawing of the wait stands where the living person comes in, and still shows that person. Used by site/fits.ts. */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, Page } from 'playwright'

/** Pixels of the page that the head, the feet and the sides may be apart. */
const APART = 2
/** Pixels of the page between the outlines, in all but the furthest twentieth of the rows. */
const OUTLINE = 2
/** How far the colours may be apart, of 255: over the whole person, and in the head alone, where hair and face change. */
const COLOUR = { whole: 7, head: 12 }
/** Share of the lines that may lie beside the person, and how far under the hair they may begin, as a share of the person. */
const BESIDE = 0.02, UNDER = 0.06
const SCREENS = [[320, 844], [390, 844], [844, 390], [1440, 900]] as const
/** Who draws the picture and the lines of each page. */
const AGAIN: Record<string, string> = { start: 'node site/media.ts first', demo: 'node tools/first.ts && node site/media.ts demo' }

/** In the page: time stands still at the moment the page shows the person, and what covered them stays to be looked at. */
function stopAtTheMoment(): void {
  const next = requestAnimationFrame.bind(window)
  let now = 0, shown: number | undefined
  window.requestAnimationFrame = (draw) => next((real) => { if (shown === undefined) now = real; draw(now) })
  Object.defineProperty(window, 'SHOWN', { get: () => shown, set: (ms: number) => void (shown = ms) })
  window.addEventListener('transitionend', (e) => shown !== undefined && e.stopImmediatePropagation(), true)
}

interface Seen { apart: Record<string, number>; outline: number; whole: number; head: number; beside: number; under: number }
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
    return { data, width, height, there, rows, box: { head: filled[0], feet: filled.at(-1)!, left: Math.min(...rows.map((r) => r[0])), right: Math.max(...rows.map((r) => r[1])) } }
  }
  const [a, b, l] = [await read(drawing), await read(living), await read(lines)], { width, height } = b
  const apart = Object.fromEntries((Object.keys(b.box) as (keyof typeof b.box)[]).map((side) => [side, (a.box[side] - b.box[side]) / wide]))
  const gaps = b.rows.flatMap((row, y) => (row[1] < row[0] || a.rows[y][1] < a.rows[y][0] ? [] : [Math.max(Math.abs(row[0] - a.rows[y][0]), Math.abs(row[1] - a.rows[y][1])) / wide])).sort((p, q) => p - q)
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
  return { apart, outline: gaps[Math.floor(gaps.length * 0.95)] ?? Infinity, whole: colours(b.box.feet), head: colours(b.box.head + (b.box.feet - b.box.head) * 0.14), beside: all ? beside / all : 1, under: Math.abs(l.box.head - b.box.head) / (b.box.feet - b.box.head) }
}

const ALONE = (what: string) => `
  *, ::before, ::after { transition: none !important; }
  body *, body :is(canvas, .figure, .figure *) { visibility: hidden !important; }
  html, body, #stage, #making, .stage { background: #0f0 !important; mask-image: none !important; }
  #making { opacity: 1 !important; }
  body :is(${what}) { visibility: visible !important; opacity: 1 !important; }
  .bones { stroke: #fff !important; }`

async function photograph(page: Page, what: string): Promise<string> {
  await page.evaluate((css) => {
    const style = document.querySelector('#alone') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'alone' }))
    style.textContent = css
  }, ALONE(what))
  // the renderer follows a new size a picture later
  await page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise((next) => setTimeout(() => requestAnimationFrame(next))) })
  const stage = await page.evaluate(() => { const { x, y, width, height } = document.querySelector('canvas')!.getBoundingClientRect(); return { x: x + scrollX, y: y + scrollY, width, height } })
  return (await page.screenshot({ clip: stage, fullPage: true })).toString('base64')
}

/** Opens the start and the demo, in both languages, with WebGPU and with WebGL 2, and says what is wrong. `soft` is for a computer without a graphics card: WebGL 2 alone, and one screen. */
export async function waits(browser: Browser, base: string, soft: boolean, to?: string): Promise<string[]> {
  const wrong: string[] = [], wide = soft ? 1 : 2, timeout = soft ? 400_000 : 90_000
  for (const gl of soft ? [true] : [false, true]) await Promise.all([['start', '/'], ['start', '/pt'], ['demo', '/demo?lang=en'], ['demo', '/demo?lang=pt'], ['demo', '/demo?view=person']].filter(([, path]) => !soft || !/pt|view/.test(path)).map(async ([page, path]) => {
    const address = `${path.replace('?lang=en', '')}${gl ? `${path.replace('?lang=en', '').includes('?') ? '&' : '?'}gl=1` : ''}`, context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: wide }), tab = await context.newPage()
    await tab.addInitScript(stopAtTheMoment)
    await tab.goto(base + address)
    try {
      await tab.waitForFunction('window.SHOWN', undefined, { timeout })
      await tab.waitForTimeout(400)
      await tab.evaluate(`{ const { scene } = PERSONVIEW.stage; scene.backgroundNode = null; scene.background = scene.children.find((o) => o.isLight).color.clone().setRGB(0, 1, 0) }`)
      for (const [width, height] of soft || path.includes('view') ? [SCREENS[1]] : SCREENS) {
        await tab.setViewportSize({ width, height })
        const drawing = await photograph(tab, '.figure .clip, .figure .clip *'), lines = await photograph(tab, '.figure .bones, .figure .bones *'), living = await photograph(tab, '#stage > canvas, .stage canvas')
        const seen = await tab.evaluate(compare, { drawing, living, lines, wide }), where = `${width} ${address}`
        console.log(where.padEnd(28), Object.entries(seen.apart).map(([side, px]) => `${side} ${px.toFixed(1)}`).join('  '), ` outline ${seen.outline.toFixed(1)} px  colour ${seen.whole.toFixed(1)}, head ${seen.head.toFixed(1)}  lines beside ${(seen.beside * 100).toFixed(1)}%, under the top ${(seen.under * 100).toFixed(1)}%`)
        if (Number.isNaN(seen.apart.head)) { wrong.push(`${where}: no drawing of the wait, or nobody who comes`); continue }
        const found = [
          ...Object.entries(seen.apart).filter(([, px]) => !(Math.abs(px) <= APART)).map(([side, px]) => `the ${side} ${Math.abs(px).toFixed(1)} px ${side === 'left' || side === 'right' ? (px < 0 ? 'too far left' : 'too far right') : px < 0 ? 'too high' : 'too low'}`),
          ...(seen.outline > OUTLINE ? [`the outline ${seen.outline.toFixed(1)} px apart`] : []),
          ...(seen.whole > COLOUR.whole || seen.head > COLOUR.head ? [`other colours (${seen.whole.toFixed(1)}, in the head ${seen.head.toFixed(1)})`] : []),
          ...(seen.beside > BESIDE ? [`${(seen.beside * 100).toFixed(0)}% of the lines beside the person`] : []),
          ...(!(seen.under <= UNDER) ? [`the head of the lines ${(seen.under * 100).toFixed(0)}% of the person away from the top`] : []),
        ]
        if (found.length) wrong.push(`${where}: the drawing of the wait is not the person who comes: ${found.join(', ')}. If the person has changed, run ${AGAIN[page]}`)
        if (to) for (const [name, png] of Object.entries({ drawing, lines, living })) writeFileSync(join(to, `wait${address.replace(/\W+/g, '-')}-${width}-${name}.png`), Buffer.from(png, 'base64'))
      }
    } catch (why) {
      wrong.push(`${address}: ${(why as Error).message.split('\n')[0]}`)
    }
    await context.close()
  }))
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
    if (open && !cover.classList.contains('over')) seen.covered++
    if (open && lines?.checkVisibility() && Number(getComputedStyle(lines).opacity) * Number(getComputedStyle(cover).opacity) > 0.02) seen.over++
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
/** Whoever is not the person of the lines never wears them: three people, one seen close, somebody else, and the one who is there when Life is tapped. */
async function crossed(browser: Browser, base: string, soft: boolean, timeout: number): Promise<string[]> {
  const wrong: string[] = []
  await Promise.all(['/demo?view=life', '/demo?view=face', '/demo?s=21', '/demo'].filter((_, i) => !soft || !i).map(async (path) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), tab = await context.newPage(), taps = path === '/demo'
    await tab.addInitScript(watchLines)
    try {
      await tab.goto(`${base}${path}${soft ? '&gl=1' : ''}`)
      await tab.waitForFunction('window.SHOWN', undefined, { timeout })
      if (taps) {
        // the lines go from the first person, who does wear them
        await tab.waitForFunction(`!document.querySelector('#making')`)
        await tab.evaluate(`LINES.over = 0; document.querySelector('#tabs button:last-child').click()`)
        await tab.waitForTimeout(500)
        await tab.waitForFunction(`!document.querySelector('.held, #making:not(.over)')`, undefined, { timeout })
      }
      await tab.waitForTimeout(600)
      const { over, covered } = await tab.evaluate<{ over: number; covered: number }>('LINES')
      console.log(path.padEnd(28), `${over} pictures with lines over somebody${taps ? `, ${covered} of the wait for Life` : ''}`)
      if (over) wrong.push(`${path}${taps ? ', then Life' : ''}: the lines of the wait over somebody else in ${over} pictures`)
    } catch (why) {
      wrong.push(`${path}: ${(why as Error).message.split('\n')[0]}`)
    }
    await context.close()
  }))
  return wrong
}
