/**
 * node site/drag.ts [<built folder>] : how soon the person of the start answers a finger on height, weight and age, and how near what it shows is to the person who comes at last.
 * Five drags on each screen of SCREENS (wide,phone). The first one begins the moment the page can be used, and the others as DRAGS says.
 * `touch` is from the first touch that moves the slider to the first picture with another size, handed to the graphics card, and `heard` the same from when the page got to hear of it: what lies between is a page that is busy.
 * `drawn` is `touch` until the card had drawn it, `follows` the longest `touch` of all the other steps, and `exact` from letting go to the person of the record, handed over and drawn.
 * Without a graphics card the page is busy drawing: only one version against another says something then, and ESCALA=0.1 (on the machine of the agents) makes the picture small enough to see the rest.
 * `off` is how much taller the last answer stood than the exact person, `floor` the furthest that the lower sole was from the floor, `face` how much the breadth of the head changed before a new body came, all in millimeters.
 * `asked` is for how many exact people the worker was asked in that drag, and `taken back` how many of them were no longer wanted.
 * All pictures go to out/drag-<screen>.json, or to the folder OUT.
 * ALONE=1 keeps the worker that follows a finger from ever being ready, as in the first seconds of the page: then only the stretching answers.
 * MANY=20 drags that often in a row instead, and counts who is alive before and after. FILM=1 writes the page as it was seen beside the pictures.
 */
import { cpus, loadavg } from 'node:os'
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, type CDPSession, type Page } from 'playwright'
import { serve } from './serve.ts'

const from = process.argv[2] ?? join(import.meta.dirname, '../dist'), MANY = Number(process.env.MANY ?? 0), OUT = process.env.OUT ?? 'out', FILM = !!process.env.FILM
mkdirSync(OUT, { recursive: true })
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
/** pictures of a second in which the finger is on its way */
const MOVES = 30, EVERY = 33

/** In the page: what was asked, and what every picture showed. */
function watch(alone: boolean): void {
  const seen = { asked: [] as object[], touched: NaN, ups: [] as number[], pictures: [] as object[], makes: 0, forgets: 0 }
  Object.assign(window, { DRAG: seen })
  const say = Worker.prototype.postMessage as (...what: unknown[]) => void
  Worker.prototype.postMessage = function (...what: unknown[]) {
    const message = what[0] as object
    if ('follows' in message && alone) return
    if ('make' in message) seen.makes++
    if ('forget' in message) seen.forgets++
    say.apply(this, what)
  }
  for (const kind of ['pointerdown', 'pointermove', 'touchmove']) addEventListener(kind, (e) => void (seen.touched = e.timeStamp), true)
  addEventListener('input', (e) => { const { id, value } = e.target as HTMLInputElement; seen.asked.push({ at: seen.touched, heard: performance.now(), id, value: Number(value) }) }, true)
  addEventListener('pointerup', (e) => seen.ups.push(e.timeStamp), true)
  const numbers = new WeakMap<object, number>(), marks = new WeakMap<object, { head: any; crown: number; ears: number[]; soles: number[] }>()
  let count = 0
  const wait = setInterval(() => {
    const stage = (window as any).PERSONVIEW?.stage
    if (!stage) return
    clearInterval(wait)
    const { renderer, scene } = stage, render = renderer.render.bind(renderer)
    let inside = false
    renderer.render = (...what: unknown[]) => {
      // the map of the lamp is drawn by the same call, in the middle of the picture
      if (inside) return render(...what)
      const at = performance.now()
      inside = true
      try { render(...what) } finally { inside = false }
      const sent = performance.now(), group = scene.getObjectByName('people'), object = group?.getObjectByName('watch')?.parent
      const one = object && (Object.values((window as any).ONSTAGE ?? {}) as any[]).find(({ body }) => body.object === object)
      if (!one) return
      const { built, body: { mesh } } = one
      if (!numbers.has(built)) numbers.set(built, ++count)
      if (!marks.has(built)) {
        // the places are found on the body as it was made, and stay what they are on every other one
        const head = object.children.find((o: any) => o.isSkinnedMesh && o !== mesh && o.geometry.getAttribute('position').count === built.whole.worn.positions.length / 3)
        const best = (of: any, how: (x: number, y: number) => number) => { const p = of.geometry.getAttribute('position'); let found = 0, most = -Infinity; for (let v = 0; v < p.count; v++) { const n = how(p.getX(v), p.getY(v)); if (n > most) (most = n), (found = v) } return found }
        const crown = best(head, (_, y) => y), top = head.geometry.getAttribute('position').getY(crown), beside = (side: number) => best(head, (x, y) => (y > top - 0.12 ? x * side : -Infinity))
        marks.set(built, { head, crown, ears: [beside(1), beside(-1)], soles: [1, -1].map((side) => best(mesh, (x, y) => (x * side > 0 ? -y : -Infinity))) })
      }
      const { head, crown, ears, soles } = marks.get(built)!, place = (of: any, v: number) => of.localToWorld(of.getVertexPosition(v, of.position.clone())), [left, right] = ears.map((v) => place(head, v))
      const picture = { at, sent, done: 0, who: numbers.get(built), body: mesh.geometry.getAttribute('position').version, top: place(head, crown).y, sole: Math.min(...soles.map((v) => place(mesh, v).y)), face: left.distanceTo(right), up: group.scale.y, side: group.scale.x }
      seen.pictures.push(picture)
      void renderer.backend.device?.queue.onSubmittedWorkDone().then(() => void (picture.done = performance.now()))
    }
  }, 5)
}
interface Picture { at: number; sent: number; done: number; /** which exact person, and which shape of them */ who: number; body: number; top: number; sole: number; face: number; up: number; side: number }
interface Seen { asked: { at: number; heard: number; id: string; value: number }[]; ups: number[]; pictures: Picture[]; makes: number; forgets: number }
type Point = { x: number; y: number }

/** A mouse or a finger that keeps its own time: the page is told where it is and not waited for, as with a hand. */
function finger(cdp: CDPSession, touch: boolean) {
  const mouse = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', { x, y }: Point) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
  const tell = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Point[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const hand = touch ? { down: (p: Point) => tell('touchStart', [p]), move: (p: Point) => tell('touchMove', [p]), up: () => tell('touchEnd', []) } : { down: (p: Point) => mouse('mousePressed', p), move: (p: Point) => mouse('mouseMoved', p), up: (p: Point) => mouse('mouseReleased', p) }
  /** `to` is a share of the slider. */
  return async (page: Page, id: string, to: number, moves = MOVES) => {
    const [a, b] = await page.evaluate(({ id, to }) => {
      const e = document.querySelector<HTMLInputElement>(`#${id}`)!, { left, top, width, height } = e.getBoundingClientRect(), now = (Number(e.value) - Number(e.min)) / (Number(e.max) - Number(e.min))
      return [now, to].map((share) => ({ x: left + 8 + (width - 16) * share, y: top + height / 2 }))
    }, { id, to })
    const start = performance.now(), sent = [hand.down(a)] as Promise<unknown>[]
    for (let k = 1; k <= moves; k++) {
      await new Promise((next) => setTimeout(next, Math.max(0, start + k * EVERY - performance.now())))
      sent.push(hand.move({ x: a.x + ((b.x - a.x) * k) / moves, y: a.y }))
    }
    sent.push(hand.up(b))
    await Promise.all(sent)
  }
}
/** Until whoever is on the screen is the exact person of the sliders. */
const settled = (page: Page) => page.waitForFunction(() => {
  const { pictures, ups } = (window as any).DRAG, value = (id: string) => Number(document.querySelector<HTMLInputElement>(`#${id}`)!.value), last = pictures.at(-1)
  return last?.at > ups.at(-1) && last.who > (window as any).BEFORE && (Object.values((window as any).ONSTAGE) as any[]).some(({ built: { person } }) => Math.abs(person.height - value('height')) < 0.006 && Math.abs(person.age - value('age')) < 0.6 && Math.abs((person.muscle * person.height ** 2) / (1 - person.fat) - value('weight')) < 0.6)
}, undefined, { timeout: 120_000 })
const forget = (page: Page) => page.evaluate(() => { const { DRAG } = window as any; DRAG.asked = []; DRAG.ups = []; DRAG.makes = DRAG.forgets = 0; DRAG.pictures = DRAG.pictures.slice(-1); (window as any).BEFORE = DRAG.pictures[0].who })

/** What is there of people once nothing is being made any more. */
async function alive(page: Page, cdp: CDPSession): Promise<Record<string, number>> {
  const look = () => page.evaluate(() => { const { stage } = (window as any).PERSONVIEW; let bodies = 0; stage.scene.traverse((o: any) => void (bodies += Number(o.name === 'watch'))); return { bodies, geometries: stage.renderer.info.memory.geometries as number, textures: stage.renderer.info.memory.textures as number } })
  for (let last = '', same = 0; same < 6; ) {
    await page.waitForTimeout(1000)
    const now = JSON.stringify(await look())
    same = now === last ? same + 1 : 0
    last = now
  }
  await cdp.send('HeapProfiler.collectGarbage')
  return { ...(await look()), MB: Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6) }
}

const server = await serve(from), browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const ms = (v = NaN) => (Number.isFinite(v) ? v.toFixed(0) : '-').padStart(6), mm = (v: number) => (v * 1000).toFixed(1).padStart(6)
try {
  for (const screen of (process.env.SCREENS ?? 'wide,phone').split(',') as Screen[]) {
    const context = await browser.newContext({ ...SCREENS[screen], ...(FILM && { recordVideo: { dir: OUT, size: SCREENS[screen].viewport } }) }), page = await context.newPage(), cdp = await context.newCDPSession(page), drag = finger(cdp, screen === 'phone'), problems: string[] = []
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    await page.addInitScript(watch, !!process.env.ALONE)
    const all: Record<string, Seen> = {}
    await page.goto(server.base)
    await page.waitForFunction('window.SHOWN', undefined, { timeout: 180_000, polling: 20 })
    console.log(`\n== ${screen}, load ${loadavg()[0].toFixed(1)} on ${cpus().length} cores`)
    if (MANY) {
      console.log('before', await alive(page, cdp))
      for (let k = 0; k < MANY; k++) await drag(page, k % 2 ? 'weight' : 'height', [0.8, 0.7, 0.2, 0.3][k % 4], 10)
      console.log(`after ${MANY} drags`, await alive(page, cdp))
    } else {
      console.log(`${''.padEnd(20)}  touch  heard  drawn | follows, bodies |  exact, drawn |    off  floor   face`)
      for (const { name, id, to, after } of DRAGS) {
        await page.waitForTimeout(after)
        await forget(page)
        await drag(page, id, to)
        await settled(page)
        await page.waitForTimeout(600)
        const { asked, ups, pictures, makes, forgets } = (all[name] = await page.evaluate<Seen>('DRAG')), up = ups.at(-1)!, [{ at: first, heard }] = asked, was = pictures.filter((p) => p.at < heard).at(-1) ?? pictures[0]
        const other = (p: Picture, q: Picture) => p.who !== q.who || p.body !== q.body || p.up !== q.up || p.side !== q.side
        const answer = pictures.find((p) => p.at > heard && other(p, was)), exact = pictures.findIndex((p) => p.who === pictures.at(-1)!.who), last = pictures[exact], before = pictures[exact - 1]
        const waits = asked.slice(1).map(({ at, heard }) => { const k = pictures.findIndex((p) => p.at > heard); return (pictures.slice(k).find((p) => other(p, pictures[k - 1]))?.sent ?? NaN) - at }), slowest = Math.max(...pictures.slice(1).map((p, k) => (p.at < up ? p.at - pictures[k].at : 0))), bodies = pictures.filter((p, k) => k && p.body !== pictures[k - 1].body && p.who === was.who).length
        const faces = pictures.map((p, k) => (k && p.who === pictures[k - 1].who && p.body === pictures[k - 1].body ? Math.abs(p.face - pictures[k - 1].face) : 0))
        console.log(name.padEnd(20), ms((answer?.sent ?? NaN) - first), ms((answer?.sent ?? NaN) - heard), ms((answer?.done || NaN) - first), ' | ', ms(Math.max(...waits)), ms(bodies), ' | ', ms(last.sent - up), ms((last.done || NaN) - up), ' | ', mm(before.top - last.top), mm(Math.max(...pictures.map((p) => Math.abs(p.sole)))), mm(Math.max(...faces)), `  widest pull ${Math.max(...pictures.map((p) => Math.abs(p.side - 1))).toFixed(2)}, tallest ${Math.max(...pictures.map((p) => Math.abs(p.up - 1))).toFixed(2)}, ${pictures.length} pictures, at most ${slowest.toFixed(0)} ms apart, ${asked.length} steps in ${(up - first).toFixed(0)} ms, asked ${makes}, taken back ${forgets}`)
      }
      writeFileSync(join(OUT, `drag-${screen}.json`), JSON.stringify(all))
    }
    if (problems.length) console.log('errors:', problems.join('\n'))
    await context.close()
    if (FILM) await page.video()!.saveAs(join(OUT, `drag-${screen}.webm`))
  }
} finally {
  await browser.close()
  server.close()
}
