/**
 * What a visitor of the life tab meets when groups take their time to come: the blind pairs, leaving and coming back, the two sides, one still moment, a group that fails.
 * The view, the group, the blind pairs, the bench and the sending of bodies are real. The clock, the document, the threads, the making of people and their drawing are not.
 */
import * as THREE from 'three/webgpu'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Stage } from '../../render/stage.ts'
import type { Group } from './group.ts'
import type { Start, Tick, Told } from './group.worker.ts'

/** milliseconds until a group can be drawn, alive and still, until a person is made, and until their hands are worked out */
const TAKES = { alive: 1400, still: 300, person: 600, hands: 900 }, SLOW = 8000
const people = vi.hoisted(() => ({ made: 0, drawn: 0 }))

vi.mock('../person/builder.ts', () => ({
  make(person: object, later: { lids(v: object): void; moves(v: object): void }) {
    people.made++
    const points = () => ({ positions: new Float32Array(300) })
    const built = new Promise((done) => setTimeout(done, TAKES.person)).then(() => {
      setTimeout(() => (later.lids({}), later.moves({})), 1)
      return { person, whole: { body: points(), measures: {}, scale: 1 }, outfit: { shirt: points(), trousers: points() } }
    })
    return { built, wanted() {}, forget() {} }
  },
}))
vi.mock('../person/figure.ts', () => ({
  figure: () => (people.drawn++, { object: new THREE.Group(), learn() {}, wear() {}, prepare() {}, prepared: async () => {}, express() {}, look() {}, dispose: () => void people.drawn-- }),
}))
vi.mock('./figure.ts', () => ({ figure: (_: object, shown: { object: THREE.Group }) => ({ object: shown.object, pose() {} }) }))
vi.mock('../../three/compiled.ts', () => ({ compiled: async () => {}, drawn: async () => {} }))

/** a device that keeps the hands of everybody, of nobody, or a thread that fails before its first pose */
let device: 'knows' | 'new' | 'fails' = 'knows', threads: Thread[] = []

/** The thread of a group, with a clock in place of people, or the one that works hands out. */
class Thread {
  onmessage?: (e: { data: unknown }) => void
  onerror?: (e: { message: string }) => void
  ended = false
  start?: Start
  /** the hands it was given, by person, and where the ball was sent, by the second on the page */
  readonly hands: unknown[] = []
  readonly rolls: number[] = []
  private time = 0
  readonly group: boolean
  constructor(url: URL) {
    this.group = /group\.worker/.test(String(url))
    threads.push(this)
  }
  private after(ms: number, act: () => void) {
    setTimeout(() => this.ended || act(), ms)
  }
  private tick = (): Tick => ({ time: (this.time += 1 / 60), ball: { at: [0.4, 0.9], velocity: [0, 0] }, people: this.start!.members.map(() => ({ pose: { rotations: [], translation: [0, 0, 0] }, breath: 0, head: [0, 1.6, 0], feet: [0, 0] })), cost: { life: 0, move: 0 } })
  private say(data: unknown) {
    this.onmessage?.({ data })
  }
  postMessage(told: Told | { all?: true }) {
    if (!this.group) return void ('all' in told && this.after(TAKES.hands, () => (this.say({ fit: 'hands' }), this.after(1, () => this.say({ done: true })))))
    if ('start' in told) {
      this.start = told.start
      this.time = told.start.from + told.start.later - 1 / 60
      told.start.fits?.forEach((fit, i) => fit && (this.hands[i] = fit))
      this.after(told.start.alive ? TAKES.alive : TAKES.still, () => (device === 'fails' ? this.onerror?.({ message: 'no legs' }) : this.say({ ticks: [this.tick(), this.tick()], first: true })))
    } else if ('more' in told) this.after(1, () => this.say({ ticks: Array.from({ length: told.more }, this.tick) }))
    else if ('mark' in told) this.after(1, () => this.say(device === 'knows' || this.hands[told.who] ? { who: told.who } : { who: told.who, unknown: 'v' }))
    else if ('roll' in told) this.rolls.push(this.time - 6)
  }
  terminate() {
    this.ended = true
  }
}

/** As much of a document as buttons need. */
class Element extends EventTarget {
  className = ''
  type = ''
  private text = ''
  private children: (Element | string)[] = []
  private readonly attributes = new Map<string, string>()
  readonly tag: string
  constructor(tag: string) {
    super()
    this.tag = tag
  }
  get textContent(): string {
    return this.text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(' | ')
  }
  set textContent(text) {
    this.text = text
    this.children = []
  }
  append(...more: (Element | string)[]) {
    this.children.push(...more)
  }
  replaceChildren(...now: (Element | string)[]) {
    this.textContent = ''
    this.children = now
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null
  }
  get all(): Element[] {
    return this.children.flatMap((c) => (typeof c === 'string' ? [] : [c, ...c.all]))
  }
  querySelector(name: string) {
    return this.all.find((e) => e.className === name.slice(1))
  }
  scrollIntoView() {}
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

/** The tab as the page opens and leaves it. */
async function tab(query = '') {
  globalThis.location = { search: `?view=life&lang=pt${query}` } as Location
  const { view } = await import('./view.ts'), updates = new Set<(time: number, delta: number) => void>(), panel = new Element('div')
  const stage = { renderer: { domElement: new EventTarget(), backend: {} }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(30, 0.5), stats: {}, reframe() {}, look() {}, onFrame: (each: () => void) => (updates.add(each), () => updates.delete(each)) } as unknown as Stage
  setInterval(() => [...updates].forEach((each) => each(0, 1 / 60)), 1000 / 60)
  const buttons = () => panel.all.filter((e) => e.tag === 'button')
  let arrivals = 0, unmount = () => {}
  return {
    panel,
    enter: () => void (unmount = view.mount({ stage, store: {} as never, panel: panel as unknown as HTMLElement, arrived: () => arrivals++ })),
    leave: () => unmount(),
    press: (label: string) => void buttons().find((b) => b.textContent === label)!.dispatchEvent(new Event('click')),
    get pressed() {
      return buttons().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent).join()
    },
    get arrivals() {
      return arrivals
    },
    get group() {
      return (globalThis as unknown as { LIFE(): Group | undefined }).LIFE()
    },
  }
}
const aliveOn = (group: Group | undefined) => (group!.start.alive ? 'Vivas' : 'Paradas')
beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  device = 'knows'
  threads = []
  TAKES.hands = 900
  people.made = people.drawn = 0
  Object.assign(globalThis, { window: globalThis, Worker: Thread, document: { createElement: (tag: string) => new Element(tag), querySelector: () => null }, requestAnimationFrame: (then: () => void) => setTimeout(then, 16) })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('shows both scenes of every blind pair from their start to 15 s before it asks, and the ball once in each', async () => {
  const page = await tab('&prova=1')
  page.enter()
  for (let pair = 1; pair <= 8; pair++) {
    const seen = new Map<string, [number, number]>()
    for (let ms = 0; ms < 60_000 && !page.panel.textContent.includes('Qual parece'); ms += 100) {
      await wait(100)
      // a scene counts from when its button says that it runs
      if (!page.pressed || !page.group) continue
      const at = page.group.now.time - 6, [from, to] = seen.get(page.pressed) ?? [at, at]
      seen.set(page.pressed, [Math.min(from, at), Math.max(to, at)])
      expect(page.group.start.members[0].id).toBe(`a${[2, 5, 6, 7, 8, 10, 12, 13][pair - 1]}`)
    }
    expect([...seen.keys()]).toEqual(['Ver 1', 'Ver 2'])
    for (const [from, to] of seen.values()) {
      expect(from).toBeLessThan(0.2)
      expect(to).toBeGreaterThan(14.8)
    }
    // one of each side, and nothing was sent to a group that had had its turn
    const two = threads.filter((t) => t.rolls.length).slice(-2)
    expect(two.map((t) => t.start!.alive).sort()).toEqual([false, true])
    for (const { rolls } of two) expect(rolls.map((at) => Math.round(at))).toEqual([6])
    // watched again, and answered
    if (pair === 1) {
      page.press('Ver 2')
      await wait(4000)
      expect(page.pressed).toBe('Ver 2')
      await wait(15_000)
    }
    page.press('É a 1')
  }
  await wait(5000)
  expect(page.panel.textContent).toMatch(/^Depois: \d de 8/)
  expect(threads.filter((t) => t.rolls.length)).toHaveLength(17)
})

it('gives the people back when somebody leaves before the group is there', async () => {
  const page = await tab()
  page.enter()
  await wait(5000)
  expect(people).toEqual({ made: 3, drawn: 3 })
  for (const ms of [0, 50, 700, 1390]) {
    page.leave()
    await wait(100)
    page.enter()
    await wait(ms)
    page.leave()
    page.enter()
    await wait(3000)
    expect(page.group!.start.members).toHaveLength(3)
  }
  expect(people).toEqual({ made: 3, drawn: 3 })
  // no thread goes on for a group that nobody will see
  expect(threads.filter((t) => t.group && !t.ended)).toHaveLength(1)
})

it.each([
  ['in and out while the first group comes', [700, 850]],
  ['three times', [700, 850, 500]],
  ['still, and nothing more', [300]],
  ['another three, and the side as they come', ['Outras três', 1000, 500]],
  ['another three, and the side three times', ['Outras três', 1000, 500, 400]],
] as [string, (number | string)[]][])('has on the stage what the button says: %s', async (_, steps) => {
  const page = await tab()
  page.enter()
  await wait(5000)
  if (typeof steps[0] === 'number') {
    page.leave()
    page.enter()
  }
  let side = 'Vivas'
  for (const step of steps) {
    if (typeof step === 'string') {
      page.press(step)
      continue
    }
    await wait(step)
    page.press((side = side === 'Vivas' ? 'Paradas' : 'Vivas'))
  }
  await wait(10_000)
  expect(page.pressed).toBe(side)
  expect(aliveOn(page.group)).toBe(side)
})

it('shows one moment of people it does not know only once their hands are known, as on the next visit', async () => {
  device = 'new'
  const page = await tab('&n=3&t=4')
  page.enter()
  await wait(10_000)
  expect(page.arrivals).toBe(1)
  expect(page.group!.now.time).toBeCloseTo(10, 0)
  // from its first second on, not handed to it afterwards
  expect(page.group!.start.fits).toEqual(['hands', 'hands', 'hands'])
  expect(threads.filter((t) => !t.group)).toHaveLength(3)
})

/** the threads that still work out hands */
const working = () => threads.filter((t) => !t.group && !t.ended).length

it('works out no hands any more once somebody has left the tab', async () => {
  device = 'new'
  TAKES.hands = SLOW
  const page = await tab('&n=3')
  page.enter()
  await wait(TAKES.person + TAKES.alive + 300)
  expect(working()).toBe(3)
  page.leave()
  await wait(100)
  expect(working()).toBe(0)
})

it.each([['', 1], ['&t=4', 0]] as const)('works out hands for three people at a time, however often another three are asked for: %s', async (query, arrived) => {
  device = 'new'
  TAKES.hands = SLOW
  const page = await tab(`&n=3${query}`)
  page.enter()
  let most = 0
  const pass = async (ms: number) => { for (let at = 0; at < ms; at += 50) (await wait(50), (most = Math.max(most, working()))) }
  // each three are asked for as the hands of those before are worked out
  for (let i = 0; i < 3; i++) {
    await pass(TAKES.person + TAKES.alive + 300)
    expect(working()).toBe(3)
    expect(page.arrivals).toBe(arrived * (i + 1))
    page.press('Outras três')
  }
  await pass(SLOW + 5000)
  expect(most).toBe(3)
  expect(working()).toBe(0)
  expect(page.group!.start.members[0].person.seed).toBe((await import('../../life/cast.ts')).cast(6)[0].person.seed)
})

it('goes on with the hands of those on the stage when another three do not come', async () => {
  device = 'new'
  TAKES.hands = SLOW
  const page = await tab('&n=3')
  page.enter()
  await wait(TAKES.person + TAKES.alive + 300)
  device = 'fails'
  page.press('Outras três')
  await wait(TAKES.person + 100)
  expect(working()).toBe(3)
})

it('people who move do not wait for their hands', async () => {
  device = 'new'
  const page = await tab('&n=3')
  page.enter()
  await wait(TAKES.person + TAKES.alive + 300)
  expect(page.arrivals).toBe(1)
  expect(page.group!.start.fits?.some(Boolean) ?? false).toBe(false)
})

it('says so when a group fails before its first pose, and keeps the people', async () => {
  const page = await tab()
  page.enter()
  await wait(5000)
  page.leave()
  device = 'fails'
  page.enter()
  await wait(5000)
  expect(page.panel.textContent).toBe('O movimento não carregou (no legs).')
  page.leave()
  device = 'knows'
  page.enter()
  await wait(5000)
  expect(people.made).toBe(3)
  device = 'fails'
  page.press('Paradas')
  await wait(5000)
  expect(page.panel.textContent).toBe('O movimento não carregou (no legs).')
  // whoever was there goes on
  expect(aliveOn(page.group)).toBe('Vivas')
})
