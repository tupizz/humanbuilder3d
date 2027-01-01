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
 * CLOTHES=1 looks at the clothes in every picture, which takes milliseconds of each: `far` is how far they are from the skin that they were cut on, millimeters, and `sharp` how much they bend from one triangle to the next, degrees,
 * both for the twentieth of the cloth that has most of it; `jump` is how far the twentieth that moved most went from one picture to the next, while the skin is taken to stand still: a hem in any direction, and the rest of the cloth in or out, since plain cloth that slides along itself looks the same. Trousers under the shirt bend and jump unseen, and are left out. `limbs` is how far an arm or a leg turned at most from one picture to the next, degrees. A drag fails, and the tool ends with 1, where that is more than what the exact people at both ends of it really wear, as LIMITS says.
 * STORY=usual,heavy,light,old names the rows of drags, each on a page of its own: `usual` are the five above. WHO=alma, or another name of the cast, is who stands there, and GL=1 draws on WebGL 2.
 * MANY=20 drags that often in a row instead, and counts who is alive before and after. FILM=1 writes the page as it was seen beside the pictures.
 */
import { cpus, loadavg } from 'node:os'
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, type CDPSession, type Page } from 'playwright'
import { CAST, FIRST } from './home/cast.ts'
import { serve } from './serve.ts'

const from = process.argv[2] ?? join(import.meta.dirname, '../dist'), MANY = Number(process.env.MANY ?? 0), OUT = process.env.OUT ?? 'out', FILM = !!process.env.FILM
mkdirSync(OUT, { recursive: true })
const SCREENS = { wide: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } }
type Screen = keyof typeof SCREENS
/** where each drag goes, as a share of the slider, and how long after the last exact person it begins, milliseconds */
interface Drag { name: string; /** the slider, or whoever is next in the cast */ id: 'height' | 'weight' | 'age' | 'another'; to: number; after: number }
const USUAL: Drag[] = [
  { name: 'height, at once', id: 'height', to: 0.8, after: 0 },
  { name: 'weight', id: 'weight', to: 0.75, after: 3000 },
  { name: 'height, soon again', id: 'height', to: 0.2, after: 0 },
  { name: 'weight, soon again', id: 'weight', to: 0.2, after: 0 },
  { name: 'age', id: 'age', to: 0.8, after: 3000 },
]
const soon = (id: Drag['id'], to = 0): Drag => ({ name: id === 'another' ? 'somebody else' : `${id} to ${to}`, id, to, after: 0 })
/** Every slider as the first that is touched, from heavy to light and back, after each of the others and after somebody else came. */
const STORIES: Record<string, Drag[]> = {
  usual: USUAL,
  heavy: [soon('weight', 0.9), soon('weight', 0.1), soon('weight', 0.9), soon('height', 0.8), soon('weight', 0.1)],
  light: [soon('height', 0.8), soon('weight', 0.9), soon('another'), soon('weight', 0.9), soon('weight', 0.1), soon('age', 0.8)],
  old: [soon('age', 0.95), soon('weight', 0.9), soon('weight', 0.1), soon('height', 0.2), soon('age', 0.1)],
}
/** millimeters, a share of what the exact clothes have, millimeters, and degrees in a sixtieth of a second */
const LIMITS = { far: 12, sharp: 1.25, jump: 12, limbs: 2.5 }
/** pictures of a second in which the finger is on its way */
const MOVES = 30, EVERY = 33

/** In the page: what was asked, and what every picture showed. */
function watch({ alone, clothes }: { alone: boolean; clothes: boolean }): void {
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
  const most = (all: Float32Array) => all.sort()[Math.floor(all.length * 0.95)]
  /** the outside of a garment: its triangles, four corners for every edge between two of them, and the points where it ends */
  interface Drawn { triangles: number[]; edges: number[]; hem: Set<number> }
  /** both garments: their meshes, what each point was cut on, and how they are drawn */
  let looked: { mesh: any; from: any; outer: number; drawn: Drawn }[] = [], lookedAt: unknown, seed: number | undefined, before: Float32Array | undefined, cloth = { far: 0, sharp: 0, jump: 0 }, own = { far: 0, sharp: 0, leap: 0 }, made: Float32Array | undefined, versions = '', drawn = 0
  /** the twentieth of all points that is furthest, millimeters */
  const length = (all: Float32Array) => most(Float32Array.from({ length: all.length / 3 }, (_, v) => 1000 * Math.hypot(all[v * 3], all[v * 3 + 1], all[v * 3 + 2])))
  /** millimeters from one picture to the next, over the skin; `ways` tells in which direction each point is seen to move */
  const jumped = (now: Float32Array, then: Float32Array, ways: Float32Array) => {
    const all: number[] = []
    for (let v = 0; v < now.length; v += 3) {
      const x = now[v] - then[v], y = now[v + 1] - then[v + 1], z = now[v + 2] - then[v + 2]
      if (ways[v] === ANY) all.push(1000 * Math.hypot(x, y, z))
      else if (ways[v] !== NONE) all.push(1000 * Math.abs(x * ways[v] + y * ways[v + 1] + z * ways[v + 2]))
    }
    return most(Float32Array.from(all))
  }
  const ANY = 2, NONE = 3
  /** from the skin that each point of the cloth was cut on to where it is, how much the cloth bends, and where each point faces */
  const measured = (skin: Float32Array, cloth: Float32Array[]) => {
    const gaps = new Float32Array(looked.reduce((n, { outer }) => n + outer * 3, 0)), ways = new Float32Array(gaps.length), bends: number[] = []
    let at = 0, hem = Infinity
    for (let v = 1; v < looked[0].outer * 3; v += 3) hem = Math.min(hem, cloth[0][v])
    // the waist of the trousers lies in folds under the shirt, and how much of it is drawn is not the same for everybody
    const covered = (p: Float32Array, v: number) => p[v * 3 + 1] > hem + 0.05
    looked.forEach(({ from: { start, vertex, share }, outer, drawn: { triangles, edges, hem: ends } }, i) => {
      const p = cloth[i], face = (a: number, b: number, c: number) => {
        const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1
        return [x / l, y / l, z / l]
      }
      for (let v = 0; v < outer * 3; v++) gaps[at + v] = p[v]
      for (let v = 0; v < outer; v++) for (let i = start[v]; i < start[v + 1]; i++) for (let k = 0; k < 3; k++) gaps[at + v * 3 + k] -= share[i] * skin[vertex[i] * 3 + k]
      for (let t = 0; t < triangles.length; t += 3) {
        const n = face(triangles[t], triangles[t + 1], triangles[t + 2])
        for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) ways[at + triangles[t + c] * 3 + k] += n[k]
      }
      for (let v = 0; v < outer; v++) {
        const w = at + v * 3, l = Math.hypot(ways[w], ways[w + 1], ways[w + 2])
        if (!l || (i && covered(p, v))) ways[w] = NONE
        else if (ends.has(v)) ways[w] = ANY
        else for (let k = 0; k < 3; k++) ways[w + k] /= l
      }
      at += outer * 3
      for (let e = 0; e < edges.length; e += 4) {
        if (i && covered(p, edges[e])) continue
        const m = face(edges[e], edges[e + 1], edges[e + 2]), n = face(edges[e + 1], edges[e], edges[e + 3])
        bends.push((Math.acos(Math.min(1, Math.max(-1, m[0] * n[0] + m[1] * n[1] + m[2] * n[2]))) * 180) / Math.PI)
      }
    })
    return { gaps, ways, sharp: most(Float32Array.from(bends)) }
  }
  const drawnAs = (index: Uint32Array, outer: number): Drawn => {
    const third = new Map<number, number>(), triangles: number[] = [], edges: number[] = [], open = new Set<number>()
    for (let t = 0; t < index.length; t += 3) if (Math.max(index[t], index[t + 1], index[t + 2]) < outer) for (let k = 0; k < 3; k++) {
      const a = index[t + k], b = index[t + ((k + 1) % 3)], c = index[t + ((k + 2) % 3)], other = third.get(b * 1e5 + a)
      triangles.push(a)
      if (other === undefined) open.add(a * 1e5 + b)
      else edges.push(a, b, c, other), open.delete(b * 1e5 + a)
      third.set(a * 1e5 + b, c)
    }
    return { triangles, edges, hem: new Set([...open].flatMap((edge) => [Math.floor(edge / 1e5), edge % 1e5])) }
  }
  const drawnOf = () => looked[1].mesh.geometry.index.version
  /** how far arms and legs turned since the last picture, degrees */
  let held: number[][] | undefined
  const turned = ({ skeleton }: any): number => {
    const now: number[][] = skeleton.bones.filter(({ name }: any) => /^(upperarm|lowerarm|thigh|calf)_[lr]$/.test(name)).map(({ quaternion: q }: any) => [q.x, q.y, q.z, q.w]), then = held
    held = now
    return then ? Math.max(...now.map((q, i) => (2 * Math.acos(Math.min(1, Math.abs(q.reduce((sum, v, k) => sum + v * then[i][k], 0)))) * 180) / Math.PI)) : 0
  }
  const lookAt = ({ built, body: { mesh: skin } }: any, object: any): typeof cloth & { own: typeof own } => {
    if (lookedAt !== built) {
      // nobody else's clothes are where these were
      if (seed !== built.person.seed) before = made = undefined
      seed = built.person.seed
      lookedAt = built
      const { shirt, trousers, worn } = built.outfit, meshes = object.children.filter((o: any) => o.isSkinnedMesh && o.geometry.hasAttribute('rest') && o.geometry.hasAttribute('cut'))
      looked = [[shirt, shirt.indices], [trousers, worn]].map(([g, index], i) => ({ mesh: meshes[i], from: g.from, outer: g.outer, drawn: drawnAs(index, g.outer) }))
      // what they really wear, before a finger gives this body another shape
      const { gaps, ways, sharp } = measured(built.whole.body.positions, [shirt.positions, trousers.positions])
      drawn = drawnOf()
      own = { far: length(gaps), sharp, leap: made ? jumped(gaps, made, ways) : 0 }
      made = gaps
    }
    const now = [count, skin, ...looked.map(({ mesh }) => mesh)].map((one: any) => one.geometry?.getAttribute('position').version ?? one).join()
    if (now === versions) return { ...cloth, jump: 0, own }
    versions = now
    // the trousers may be drawn with other triangles meanwhile: the versions are one after the other, the full one first
    if (drawn !== (drawn = drawnOf())) {
      const { mesh, outer } = looked[1], { index, drawRange } = mesh.geometry
      looked[1].drawn = drawnAs(index.array.subarray(0, drawRange.start || drawRange.count), outer)
    }
    const place = (mesh: any): Float32Array => mesh.geometry.getAttribute('position').array, { gaps, ways, sharp } = measured(place(skin), looked.map(({ mesh }) => place(mesh)))
    cloth = { far: length(gaps), sharp, jump: before ? jumped(gaps, before, ways) : 0 }
    before = gaps
    return { ...cloth, own }
  }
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
      const picture = { at, sent, done: 0, who: numbers.get(built), body: mesh.geometry.getAttribute('position').version, top: place(head, crown).y, sole: Math.min(...soles.map((v) => place(mesh, v).y)), face: left.distanceTo(right), up: group.scale.y, side: group.scale.x, ...(clothes && { cloth: { ...lookAt(one, object), limbs: turned(mesh) } }) }
      seen.pictures.push(picture)
      void renderer.backend.device?.queue.onSubmittedWorkDone().then(() => void (picture.done = performance.now()))
    }
  }, 5)
}
interface Picture { at: number; sent: number; done: number; /** which exact person, and which shape of them */ who: number; body: number; top: number; sole: number; face: number; up: number; side: number; cloth?: { far: number; sharp: number; jump: number; limbs: number; own: { far: number; sharp: number; leap: number } } }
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
const who = process.env.WHO ?? FIRST.id
if (!CAST.some(({ id }) => id === who)) throw new Error(`WHO is one of ${CAST.map(({ id }) => id).join(', ')}`)
let failed = false
/** The worst that was seen of the clothes in a drag, against the two bodies that it goes between. */
function clothesOf(name: string, { pictures }: Seen): string {
  const all = pictures.map((p) => p.cloth!), ends = [all[0].own, all.at(-1)!.own], top = (key: 'far' | 'sharp' | 'jump') => Math.max(...all.map((one) => one[key])), most = (key: 'far' | 'sharp') => Math.max(...ends.map((own) => own[key]))
  // a body that changes at once takes its clothes along: as far as those of the exact person before and after are apart, and only in the one picture
  const leap = Math.max(...all.map(({ own }, i) => (i && pictures[i].who !== pictures[i - 1].who ? own.leap : 0)))
  const first = pictures.findIndex(({ who, body }, i) => i && (who !== pictures[i - 1].who || (body && !pictures[i - 1].body)))
  const jumps = all.some(({ jump }, i) => jump > LIMITS.jump + (i === first ? leap : 0))
  // somebody else stands in a way of their own
  const flung = name !== 'somebody else' && all.some(({ limbs }, i) => i && limbs > LIMITS.limbs * Math.max(1, ((pictures[i].at - pictures[i - 1].at) * 60) / 1000))
  const wrong = [top('far') > most('far') + LIMITS.far && 'FAR FROM THE SKIN', top('sharp') > most('sharp') * LIMITS.sharp && 'CRUMPLED', jumps && 'JUMPS', flung && 'LIMBS JUMP'].filter(Boolean)
  failed ||= wrong.length > 0
  const say = (key: 'far' | 'sharp') => `${key} ${top(key).toFixed(1)}, at the end ${all.at(-1)![key].toFixed(1)}, exact ${most(key).toFixed(1)}`
  return `${name.padEnd(20)}  clothes: ${say('far')} | ${say('sharp')} | jump ${top('jump').toFixed(1)}, exact ${leap.toFixed(1)} | limbs ${Math.max(...all.slice(1).map(({ limbs }) => limbs)).toFixed(1)} | ${wrong.join(', ') || 'whole and smooth'}`
}
const ms = (v = NaN) => (Number.isFinite(v) ? v.toFixed(0) : '-').padStart(6), mm = (v: number) => (v * 1000).toFixed(1).padStart(6)
try {
  for (const screen of (process.env.SCREENS ?? 'wide,phone').split(',') as Screen[]) for (const story of (process.env.STORY ?? 'usual').split(',')) {
    const saved = `drag-${screen}${story === 'usual' ? '' : `-${story}`}`
    const context = await browser.newContext({ ...SCREENS[screen], ...(FILM && { recordVideo: { dir: OUT, size: SCREENS[screen].viewport } }) }), page = await context.newPage(), cdp = await context.newCDPSession(page), drag = finger(cdp, screen === 'phone'), problems: string[] = []
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    await page.addInitScript(watch, { alone: !!process.env.ALONE, clothes: !!process.env.CLOTHES })
    const all: Record<string, Seen> = {}
    await page.goto(server.base + (process.env.GL ? '/?gl=1' : ''))
    await page.waitForFunction('window.SHOWN', undefined, { timeout: 180_000, polling: 20 })
    const chosen = () => page.waitForFunction('!document.documentElement.classList.contains("changing")', undefined, { timeout: 120_000 })
    if (who !== FIRST.id) {
      await page.evaluate((id) => document.querySelector<HTMLInputElement>(`#who-${id}`)!.click(), who)
      await chosen()
    }
    // the sliders stand below the first screen
    await page.evaluate(() => scrollTo({ top: document.querySelector<HTMLElement>('.panel')!.offsetHeight + innerHeight * 0.3, behavior: 'instant' }))
    await page.waitForFunction(() => { const { top, bottom } = document.querySelector('.panel')!.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight })
    console.log(`\n== ${[screen, story, who, process.env.GL && 'WebGL 2'].filter(Boolean).join(', ')}, load ${loadavg()[0].toFixed(1)} on ${cpus().length} cores`)
    if (MANY) {
      console.log('before', await alive(page, cdp))
      for (let k = 0; k < MANY; k++) await drag(page, k % 2 ? 'weight' : 'height', [0.8, 0.7, 0.2, 0.3][k % 4], 10)
      console.log(`after ${MANY} drags`, await alive(page, cdp))
    } else {
      console.log(`${''.padEnd(20)}  touch  heard  drawn | follows, bodies |  exact, drawn |    off  floor   face`)
      for (const [k, { name, id, to, after }] of STORIES[story].entries()) {
        await page.waitForTimeout(after)
        await forget(page)
        if (id === 'another') {
          await page.evaluate(() => { const all = [...document.querySelectorAll<HTMLInputElement>('.cast input')]; all[(all.findIndex((one) => one.checked) + 1) % all.length].click() })
          await page.waitForFunction('DRAG.pictures.at(-1).who > BEFORE', undefined, { timeout: 120_000 })
          await chosen()
        } else {
          await drag(page, id, to)
          await settled(page)
        }
        await page.waitForTimeout(600)
        const seen = (all[`${k + 1}. ${name}`] = await page.evaluate<Seen>('DRAG'))
        if (process.env.CLOTHES) console.log(clothesOf(name, seen))
        if (id === 'another') continue
        const { asked, ups, pictures, makes, forgets } = seen, up = ups.at(-1)!, [{ at: first, heard }] = asked, was = pictures.filter((p) => p.at < heard).at(-1) ?? pictures[0]
        const other = (p: Picture, q: Picture) => p.who !== q.who || p.body !== q.body || p.up !== q.up || p.side !== q.side
        const answer = pictures.find((p) => p.at > heard && other(p, was)), exact = pictures.findIndex((p) => p.who === pictures.at(-1)!.who), last = pictures[exact], before = pictures[exact - 1]
        const waits = asked.slice(1).map(({ at, heard }) => { const k = pictures.findIndex((p) => p.at > heard); return (pictures.slice(k).find((p) => other(p, pictures[k - 1]))?.sent ?? NaN) - at }), slowest = Math.max(...pictures.slice(1).map((p, k) => (p.at < up ? p.at - pictures[k].at : 0))), bodies = pictures.filter((p, k) => k && p.body !== pictures[k - 1].body && p.who === was.who).length
        const faces = pictures.map((p, k) => (k && p.who === pictures[k - 1].who && p.body === pictures[k - 1].body ? Math.abs(p.face - pictures[k - 1].face) : 0))
        console.log(name.padEnd(20), ms((answer?.sent ?? NaN) - first), ms((answer?.sent ?? NaN) - heard), ms((answer?.done || NaN) - first), ' | ', ms(Math.max(...waits)), ms(bodies), ' | ', ms(last.sent - up), ms((last.done || NaN) - up), ' | ', mm(before.top - last.top), mm(Math.max(...pictures.map((p) => Math.abs(p.sole)))), mm(Math.max(...faces)), `  widest pull ${Math.max(...pictures.map((p) => Math.abs(p.side - 1))).toFixed(2)}, tallest ${Math.max(...pictures.map((p) => Math.abs(p.up - 1))).toFixed(2)}, ${pictures.length} pictures, at most ${slowest.toFixed(0)} ms apart, ${asked.length} steps in ${(up - first).toFixed(0)} ms, asked ${makes}, taken back ${forgets}`)
      }
      writeFileSync(join(OUT, `${saved}.json`), JSON.stringify(all))
    }
    if (problems.length) console.log('errors:', problems.join('\n'))
    await context.close()
    if (FILM) await page.video()!.saveAs(join(OUT, `${saved}.webm`))
  }
} finally {
  await browser.close()
  server.close()
}
if (failed) process.exitCode = 1
