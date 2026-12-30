/**
 * node site/drag.ts [<built folder>] : how soon the person of the start answers a finger on height, weight and age, and how near the first answer is to the person who comes at last.
 * Five drags on each screen of SCREENS (wide,phone). The first one begins the moment the page can be used, and the others as DRAGS says.
 * `answers` is from the first `input` event to the first picture in which the body is another one, `follows` the longest such wait while the finger moves, and `exact` from letting go to the person of the record.
 * Each time is told twice: when the picture was handed to the graphics card, and when the card had drawn it. Without a graphics card only the first of the two says anything.
 * `off` is how far head and soles of the last answer are from those of the exact person, in millimeters, `floor` the furthest that the lower sole was from the floor, and `jump` how far the head moved in the picture of the change.
 * MANY=20 drags that often in a row afterwards, and counts who is alive. FILM=<folder> writes a picture for every one that was drawn.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { cpus, loadavg } from 'node:os'
import { join } from 'node:path'
import { chromium, type CDPSession, type Page } from 'playwright'
import { serve } from './serve.ts'

const from = process.argv[2] ?? join(import.meta.dirname, '../dist'), MANY = Number(process.env.MANY ?? 0), FILM = process.env.FILM
const SCREENS = { wide: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } }
type Screen = keyof typeof SCREENS
/** where each drag goes, as a share of the slider, and how long after the last exact person it begins, milliseconds */
const DRAGS = [
  { name: 'height, at once', id: 'height', to: 0.8, after: 0 },
  { name: 'weight', id: 'weight', to: 0.75, after: 3000 },
  { name: 'height, soon again', id: 'height', to: 0.2, after: 0 },
  { name: 'weight, soon again', id: 'weight', to: 0.2, after: 0 },
  { name: 'age', id: 'age', to: 0.8, after: 3000 },
]
const MOVES = 30, EVERY = 33

/** In the page: what was asked, and what every picture showed. */
function watch(film: boolean): void {
  const seen = { asked: [] as { at: number; id: string; value: number }[], ups: [] as number[], pictures: [] as Record<string, unknown>[], alive: 0 }
  Object.assign(window, { DRAG: seen })
  addEventListener('input', (e) => { const { id, value } = e.target as HTMLInputElement; seen.asked.push({ at: e.timeStamp, id, value: Number(value) }) }, true)
  addEventListener('pointerup', (e) => seen.ups.push(e.timeStamp), true)
  // three.js is not here to be asked, so its own objects are
  const made = new WeakMap<object, number>(), crowns = new WeakMap<object, { top: number; soles: number[] }>()
  let count = 0
  const wait = setInterval(() => {
    const stage = (window as any).PERSONVIEW?.stage
    if (!stage) return
    clearInterval(wait)
    let drawn = 0
    const { renderer } = stage, render = renderer.render.bind(renderer)
    renderer.render = (scene: unknown, camera: unknown) => {
      const began = performance.now()
      render(scene, camera)
      const people = Object.values((window as any).ONSTAGE ?? {}) as any[]
      let object: any
      stage.scene.traverse((o: any) => { if (o.name === 'watch' && o.parent) object = o.parent })
      const one = people.find(({ body }) => body.object === object)
      if (!one) return
      const { built, body } = one
      if (!made.has(built)) made.set(built, ++count)
      const head = object.children.find((o: any) => o.isSkinnedMesh && o !== body.mesh && o.geometry.attributes.position.count > 5000 && !o.name.startsWith('hair')) ?? body.mesh
      const ys = (mesh: any, v: number) => mesh.localToWorld(mesh.getVertexPosition(v, mesh.position.clone())).y as number
      let marks = crowns.get(built)
      if (!marks) {
        const high = (mesh: any, better: (a: number, b: number) => boolean, keep: (x: number) => boolean) => { const p = mesh.geometry.attributes.position; let best = -1; for (let v = 0; v < p.count; v++) if (keep(p.getX(v)) && (best < 0 || better(p.getY(v), p.getY(best)))) best = v; return best }
        crowns.set(built, (marks = { top: high(head, (a, b) => a > b, () => true), soles: [high(body.mesh, (a, b) => a < b, (x) => x > 0), high(body.mesh, (a, b) => a < b, (x) => x < 0)] }))
      }
      const picture: Record<string, unknown> = { at: began, sent: performance.now(), done: 0, who: made.get(built), top: ys(head, marks.top), sole: Math.min(...marks.soles.map((v) => ys(body.mesh, v))), wide: body.mesh.geometry.attributes.position.version, n: ++drawn }
      seen.pictures.push(picture)
      const queue = renderer.backend.device?.queue
      if (queue) void queue.onSubmittedWorkDone().then(() => void (picture.done = performance.now()))
      if (film) picture.image = renderer.domElement.toDataURL('image/png')
    }
  }, 5)
}

interface Picture { at: number; sent: number; done: number; who: number; top: number; sole: number; wide: number; image?: string }
interface Seen { asked: { at: number; id: string; value: number }[]; ups: number[]; pictures: Picture[] }

async function thumb(page: Page, id: string, share?: number): Promise<{ x: number; y: number }> {
  return page.evaluate(({ id, share }) => {
    const e = document.querySelector<HTMLInputElement>(`#${id}`)!, { left, top, width, height } = e.getBoundingClientRect(), at = share ?? (Number(e.value) - Number(e.min)) / (Number(e.max) - Number(e.min))
    return { x: left + 8 + (width - 16) * at, y: top + height / 2 }
  }, { id, share })
}
function finger(page: Page, cdp: CDPSession, touch: boolean) {
  const tell = (type: string, points: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points })
  return touch ? { down: (p: { x: number; y: number }) => tell('touchStart', [p]), move: (p: { x: number; y: number }) => tell('touchMove', [p]), up: () => tell('touchEnd', []) } : {
    down: async ({ x, y }: { x: number; y: number }) => { await page.mouse.move(x, y); await page.mouse.down() }, move: ({ x, y }: { x: number; y: number }) => page.mouse.move(x, y), up: () => page.mouse.up(),
  }
}
const settled = (page: Page) => page.waitForFunction(() => { const { pictures, ups } = (window as any).DRAG, last = pictures.at(-1), one = (window as any).ONSTAGE; return last && last.at > ups.at(-1) && (Object.values(one) as any[]).some(({ built }) => Math.abs(built.person.height - Number(document.querySelector<HTMLInputElement>('#height')!.value)) < 0.006 && Math.abs(built.person.age - Number(document.querySelector<HTMLInputElement>('#age')!.value)) < 0.6 && built !== (window as any).BEFORE) }, undefined, { timeout: 120_000 })

const server = await serve(from), browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const ms = (v: number) => (Number.isFinite(v) ? v.toFixed(0) : '-').padStart(6), mm = (v: number) => (v * 1000).toFixed(1).padStart(6)
try {
  for (const screen of (process.env.SCREENS ?? 'wide,phone').split(',') as Screen[]) {
    const page = await browser.newPage(SCREENS[screen]), cdp = await page.context().newCDPSession(page), touch = screen === 'phone', hand = finger(page, cdp, touch), problems: string[] = []
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    await page.addInitScript(watch, !!FILM)
    await page.goto(server.base)
    await page.waitForFunction('window.SHOWN', undefined, { timeout: 180_000, polling: 20 })
    console.log(`\n== ${screen}, load ${loadavg()[0].toFixed(1)} on ${cpus().length} cores\n${'drag'.padEnd(20)} answers, drawn | follows, drawn |  exact, drawn |    off  floor   jump`)
    const drag = async (id: string, to: number, moves = MOVES) => {
      await page.evaluate(() => { const w = window as any; w.BEFORE = (Object.values(w.ONSTAGE) as any[])[0]?.built; w.DRAG.asked = []; w.DRAG.ups = []; w.DRAG.pictures = w.DRAG.pictures.slice(-1) })
      const a = await thumb(page, id), b = await thumb(page, id, to), start = performance.now()
      await hand.down(a)
      for (let k = 1; k <= moves; k++) {
        await new Promise((next) => setTimeout(next, Math.max(0, start + k * EVERY - performance.now())))
        await hand.move({ x: a.x + ((b.x - a.x) * k) / moves, y: a.y })
      }
      await hand.up()
    }
    for (const [i, { name, id, to, after }] of DRAGS.entries()) {
      await page.waitForTimeout(after)
      await drag(id, to)
      await settled(page)
      await page.waitForTimeout(600)
      const { asked, ups, pictures } = await page.evaluate<Seen>('DRAG'), up = ups.at(-1)!, first = asked[0].at, was = pictures.filter((p) => p.at < first).at(-1)!
      const other = (p: Picture, q: Picture) => p.who !== q.who || p.wide !== q.wide || Math.abs(p.top - q.top) > 0.0015
      const answer = pictures.find((p) => p.at > first && other(p, was)), exact = pictures.findIndex((p) => p.at > up && p.who !== was.who && !pictures.some((q) => q.at > p.at && q.who !== p.who))
      const changes = pictures.filter((p, k) => k && p.at > first && p.at <= up && other(p, pictures[k - 1])).map((p) => p.sent), gaps = [first, ...changes, up].slice(1).map((t, k) => t - [first, ...changes][k])
      const last = pictures[exact], before = pictures[exact - 1]
      console.log(name.padEnd(20), ms((answer?.sent ?? NaN) - first), ms((answer?.done ?? NaN) - first), ' | ', ms(Math.max(...gaps)), ms(changes.length), ' | ', ms(last.sent - up), ms(last.done - up), ' | ', mm(before.top - before.sole - (last.top - last.sole)), mm(Math.max(...pictures.map((p) => Math.abs(p.sole)))), mm(last.top - before.top), `  pictures ${pictures.length}`)
      if (FILM) {
        const folder = join(FILM, screen, `${i}-${id}`)
        mkdirSync(folder, { recursive: true })
        pictures.forEach(({ image }, k) => image && writeFileSync(join(folder, `${String(k).padStart(4, '0')}.png`), Buffer.from(image.split(',')[1], 'base64')))
        writeFileSync(join(folder, 'pictures.json'), JSON.stringify({ asked, ups, pictures: pictures.map(({ image: _, ...p }) => p) }))
      }
    }
    if (problems.length) console.log('errors:', problems.join('\n'))
    await page.context().close()
  }
} finally {
  await browser.close()
  server.close()
}
