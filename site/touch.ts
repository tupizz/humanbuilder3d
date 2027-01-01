/**
 * node site/touch.ts <built folder> [<another one>] : how long the first touch waits on a page that was just opened, and what the page is still doing then.
 * WHAT=weight,another,three : a finger that takes the weight up within a second, a tap on somebody else, or three of them in a row, of which only the last one counts. PAGES=/,/demo and SCREENS=wide,phone say where.
 * The touch comes AFTER milliseconds (0) after the page can be used. With two folders the visits alternate between them, TIMES rounds (5), so that a busy computer is as unkind to both.
 * `opens` is the first picture of the person, `answer` from the touch to the first picture with another body, or with the last person who was asked for, and `exact` to the person that was asked for.
 * TRACE=1 prints what went to the workers and came back, from the touch on. All of it goes to out/touch.json, or to the folder OUT.
 */
import { cpus, loadavg } from 'node:os'
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { fromLink } from '../src/index.ts'
import { CAST, FIRST } from './home/cast.ts'
import { serve } from './serve.ts'

const folders = process.argv.slice(2), OUT = process.env.OUT ?? 'out', TIMES = Number(process.env.TIMES ?? 5), AFTER = Number(process.env.AFTER ?? 0), list = (name: string, usual: string) => (process.env[name] ?? usual).split(',')
if (!folders.length) folders.push(join(import.meta.dirname, '../dist'))
const SCREENS = { wide: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } }
type Screen = keyof typeof SCREENS
interface Said { at: number; worker: number; way: 'to' | 'from'; what: string; id?: number; seed?: number }
interface Seen { said: Said[]; pictures: { at: number; seed: number; body: string; exact: boolean }[]; touched: number; taps: number; before?: string }

/** Who comes on the start after so many taps: its cast, one after the other. */
const after = (taps: number): number => CAST[(CAST.indexOf(FIRST) + taps) % CAST.length].character.person.seed
/** milliseconds between two taps in a row */
const TAPS = 150

/** In the page: what the workers are asked and say, and which body every picture shows. */
function watch({ what, after, taps }: { what: string; after: number; taps: number }): void {
  const seen: Seen = { said: [], pictures: [], touched: NaN, taps: 0 }, workers: Worker[] = [], page = window as any
  page.TOUCH = seen
  const note = (worker: Worker, way: Said['way'], data: any) => {
    if (!workers.includes(worker)) {
      workers.push(worker)
      worker.addEventListener('message', ({ data }) => note(worker, 'from', data))
    }
    const key = Object.keys(data).find((k) => k !== 'id')!
    seen.said.push({ at: performance.now(), worker: workers.indexOf(worker), way, what: key + (data.expected ? ' (expected)' : '') + (data.now ? ' (now)' : ''), id: data.id ?? (typeof data[key] === 'number' ? data[key] : undefined), seed: data[key]?.seed })
  }
  const say = Worker.prototype.postMessage as (...what: unknown[]) => void
  Worker.prototype.postMessage = function (...what: unknown[]) {
    note(this, 'to', what[0])
    say.apply(this, what)
  }
  const numbers = new WeakMap<object, number>()
  let count = 0
  const wait = setInterval(() => {
    const stage = page.PERSONVIEW?.stage
    if (!stage) return
    clearInterval(wait)
    const { renderer, scene } = stage, render = renderer.render.bind(renderer)
    let inside = false
    renderer.render = (...what: unknown[]) => {
      if (inside) return render(...what)
      inside = true
      try { render(...what) } finally { inside = false }
      for (const { built, body } of Object.values(page.ONSTAGE ?? {}) as any[]) {
        let top = body.object
        while (top.parent) top = top.parent
        if (top !== scene) continue
        if (!numbers.has(built)) numbers.set(built, ++count)
        const { version } = body.mesh.geometry.getAttribute('position'), scale = scene.getObjectByName('people')?.scale.y ?? 1
        seen.pictures.push({ at: performance.now(), seed: built.person.seed, body: [numbers.get(built), version, scale].join(), exact: version === 0 && scale === 1 })
      }
    }
  }, 2)
  const editor = () => document.querySelector('main > div')?.shadowRoot
  const touch = () => {
    const shadow = editor()
    seen.touched = performance.now()
    if (what !== 'weight') {
      const dice = shadow?.querySelector<HTMLButtonElement>('button[aria-label="Randomize all"], button[aria-label="Sortear tudo"]')
      const tap = () => {
        const cast = [...document.querySelectorAll<HTMLInputElement>('.cast input')]
        seen.before = location.search
        ;(dice ?? cast[(cast.findIndex((one) => one.checked) + 1) % cast.length]).click()
        seen.taps++
      }
      tap()
      if (what === 'three') setTimeout(tap, taps), setTimeout(tap, 2 * taps)
      return
    }
    const input = shadow?.querySelector<HTMLInputElement>('input[aria-label="Weight"], input[aria-label="Peso"]') ?? document.querySelector<HTMLInputElement>('#weight')!
    const from = Number(input.value), to = Number(input.min) + 0.9 * (Number(input.max) - Number(input.min))
    let step = 0
    const move = () => {
      input.value = String(Math.round(from + ((to - from) * ++step) / 30))
      input.dispatchEvent(new Event('input', { bubbles: true }))
      if (step < 30) setTimeout(move, 33)
      else input.dispatchEvent(new Event('change', { bubbles: true }))
    }
    move()
  }
  const ready = setInterval(() => {
    if (page.SHOWN === undefined || !seen.pictures.length) return
    if (location.pathname === '/demo' && !editor()?.querySelector('canvas[aria-busy=false]')) return
    clearInterval(ready)
    setTimeout(touch, after)
  }, 2)
}

mkdirSync(OUT, { recursive: true })
const servers = await Promise.all(folders.map((folder) => serve(folder))), browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--enable-gpu'] })
const all: object[] = [], answers = new Map<string, number[]>()
try {
  for (const what of list('WHAT', 'weight,another')) for (const path of list('PAGES', '/,/demo')) for (const screen of list('SCREENS', 'wide,phone') as Screen[]) for (let round = 0; round < TIMES; round++) for (const [k, folder] of folders.entries()) {
    const context = await browser.newContext(SCREENS[screen]), page = await context.newPage(), problems: string[] = [], load = loadavg()[0]
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    await page.addInitScript(watch, { what, after: AFTER, taps: TAPS })
    await page.goto(servers[k].base + path)
    let seed: number | undefined
    if (what !== 'weight') {
      const taps = what === 'three' ? 3 : 1
      if (path === '/demo') {
        // A prepared roll has a random seed. Wait for the address written by the last tap.
        await page.waitForFunction((n) => {
          const seen = (window as any).TOUCH as Seen
          return seen.taps === n && location.search !== seen.before
        }, taps, { timeout: 180_000 })
        seed = fromLink(page.url()).person.seed
      } else seed = after(taps)
    }
    // the finger is up for as long as the page needs to make whom it asked for
    await page.waitForFunction(({ what, seed }) => { const { pictures, touched, said } = (window as any).TOUCH as Seen, last = pictures.at(-1); if (!last || !(last.at > touched)) return false; const was = pictures.findLast(({ at }) => at < touched)!; return what !== 'weight' ? last.seed === seed : last.at > touched + 1500 && last.exact && last.body !== was.body && !said.some(({ way, what, at }) => way === 'to' && what === 'make' && at > last.at) }, { what, seed }, { timeout: 180_000, polling: 50 })
    const seen = await page.evaluate<Seen>('TOUCH'), { touched, pictures, said } = seen, was = pictures.findLast(({ at }) => at < touched)!, last = pictures.at(-1)!
    const answer = pictures.find((one) => one.at > touched && (seed === undefined ? one.body !== was.body : one.seed === seed))!.at - touched, exact = pictures.find(({ body }) => body === last.body)!.at - touched
    const name = `${what} ${path} ${screen} ${folder}`
    answers.set(name, [...(answers.get(name) ?? []), answer])
    all.push({ what, path, screen, folder, round, load, seed, opens: pictures[0].at, shown: touched - AFTER, answer, exact, ...seen, pictures: pictures.filter((p, i) => !i || p.body !== pictures[i - 1].body || p.seed !== pictures[i - 1].seed) })
    console.log(`${name.padEnd(46)} round ${round + 1}, load ${load.toFixed(0)} on ${cpus().length} cores | opens ${pictures[0].at.toFixed(0)}, in use ${(touched - AFTER).toFixed(0)} | answer ${answer.toFixed(0)}, exact ${exact.toFixed(0)} ms${problems.length ? ` | errors: ${problems.join(' ')}` : ''}`)
    if (process.env.TRACE) for (const { at, worker, way, what, id, seed } of said) if (!['loaded', 'near'].includes(what)) console.log(`   ${(at - touched).toFixed(0).padStart(7)} ms  ${way === 'to' ? '->' : '<-'} worker ${worker}  ${what}${id === undefined ? '' : ` #${id}`}${seed === undefined ? '' : ` seed ${seed}`}`)
    await context.close()
  }
} finally {
  await browser.close()
  for (const server of servers) server.close()
  writeFileSync(join(OUT, 'touch.json'), JSON.stringify(all))
}
console.log('')
for (const [name, ms] of answers) console.log(`${name.padEnd(46)} ${ms.map((v) => v.toFixed(0)).join(' ')} | median ${[...ms].sort((a, b) => a - b)[ms.length >> 1].toFixed(0)}, worst ${Math.max(...ms).toFixed(0)}`)
