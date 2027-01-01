/**
 * node tools/life-check.ts [rests,arms,turns,together,floor]  -  the numbers of people waiting, from the finished poses.
 *   rests     hours of standing with a stub in place of the engine: time on one leg, shifts, arms, no hidden beat
 *   arms      how often both arms of 24 people change what they do, in a minute each
 *   turns     when head, chest, hips and feet start after the ball moved, over many people
 *   together  how often two of three heads start as one
 *   floor     slide, sinking, force and limbs over ninety seconds of the real three, with taps
 */
import { bone } from '../src/body/skeleton.ts'
import { cast } from '../src/life/cast.ts'
import { wrap } from '../src/life/chance.ts'
import { Life, type Seen } from '../src/life/life.ts'
import { changesOf, lived, windows } from '../src/life/testing-arms.ts'
import { TICK } from '../src/life/tick.ts'
import { Waiting } from '../src/life/waiting.ts'
import { here, moves, groundForce, intrusion, slip, type Moment } from '../src/motion/analyse.ts'
import { Mover, type Frame } from '../src/motion/mover.ts'
import { createRig } from '../src/motion/solver.ts'
import { measure } from '../src/person/measure.ts'
import { createPerson } from '../src/person/person.ts'
import { fitted, onPage } from './life-clay.ts'
import { outfitOf } from './worn.ts'


const deg = Math.PI / 180
const wanted = (process.argv[2] ?? 'rests,arms,turns,together,floor').split(',')
const say = (name: string, value: Record<string, unknown>) => {
  console.log(name.padEnd(16), Object.entries(value).map(([k, v]) => `${k} ${typeof v === 'number' ? Number(v.toFixed(2)) : v}`).join(' | '))
}
const quantile = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(q * v.length))]
const yaw = (f: Frame, name: string) => {
  const q = f.world.rotation[bone(name)]
  return Math.atan2(2 * (q[0] * q[2] + q[3] * q[1]), 1 - 2 * (q[0] * q[0] + q[1] * q[1]))
}

/** The strongest beat between 5 and 60 s, as the share of the variance a sine of that period explains. */
function beat(signal: number[], every: number): { share: number; period: number } {
  const mean = signal.reduce((a, b) => a + b, 0) / signal.length
  const total = signal.reduce((a, b) => a + (b - mean) ** 2, 0) || 1
  let best = { share: 0, period: 0 }
  for (let period = 5; period <= 60; period *= 1.02) {
    let c = 0, s = 0
    signal.forEach((v, i) => {
      const a = (2 * Math.PI * i * every) / period
      c += (v - mean) * Math.cos(a)
      s += (v - mean) * Math.sin(a)
    })
    const share = (2 * (c * c + s * s)) / signal.length / total
    if (share > best.share) best = { share, period }
  }
  return best
}

if (wanted.includes('rests')) for (const [name, age] of [['young', 30], ['old', 72]] as const) {
  const HOURS = 0.5
  let leg = 0, ticks = 0, shifts = 0, arms = 0, crowded = 0, silent = 0, worst = 0
  for (let seed = 0; seed < 8; seed++) {
    const person = createPerson(seed, { age })
    const still = new Mover(createRig(measure(person)), person).current
    const life = new Life(person, measure(person), { id: 'stub', attention: 0.7 })
    const minute: number[] = []
    let event = -9, from = 0.5, way = 0
    for (let i = 0; i < HOURS * 3600 * 60; i++) {
      const { left } = life.step(TICK, still, []).stand!
      ticks++
      if (left > 2 / 3 || left < 1 / 3) leg++
      if (way * (left - from) > 0) from = left
      else if (Math.abs(left - from) > 0.15) shifts++, (way = Math.sign(left - from)), (from = left)
      if (life.began !== undefined) {
        if (!life.began) silent++
        if (/arms had been/.test(life.began)) arms++
        if (i * TICK - event < 1.99) crowded++
        event = i * TICK
      }
      if (i % 30 === 0) minute.push(left)
    }
    worst = Math.max(worst, beat(minute, 0.5).share)
  }
  say(`rests ${name}`, { 'on one leg %': (100 * leg) / ticks, 'shifts a minute': (shifts / ticks) * 3600, 'arms change a minute': (arms / ticks) * 3600, 'events under 2 s apart': crowded, 'without a reason': silent, 'strongest beat share': worst })
}

if (wanted.includes('arms')) {
  const people = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(lived).map(changesOf), share = (seconds: number, is: (n: number) => boolean) => { const all = windows(people, seconds); return (100 * all.filter(is).length) / all.length }
  say('arms', { people: people.length, 'changes a minute': people.flat().length / people.length, 'none in 5 s %': share(5, (n) => !n), 'none in 10 s %': share(10, (n) => !n), 'three or more in 5 s %': share(5, (n) => n >= 3) })
}

interface Start { head: number; chest: number; hips: number; first: number; second: number; steps: number; seconds: number }
/** One person and a ball that starts to move somewhere behind them. */
function noticing(seed: number, age: number, angle: number): Start | undefined {
  const person = createPerson(seed, { age })
  const rig = createRig(measure(person)), mover = moves(rig, person)
  const life = new Life(person, measure(person), { id: 'one', attention: 0.9 })
  let frame = mover.current
  const START = 3 * 60
  const now = (f: Frame) => ({ head: yaw(f, 'head'), chest: yaw(f, 'spine_03'), hips: yaw(f, 'pelvis') })
  let was = now(frame), speed = { head: 0, chest: 0, hips: 0 }
  const at: Partial<Record<string, number>> = {}
  const lifts: number[] = []
  let steps = 0, arrived = 0
  let down = { ...frame.contact }
  for (let i = 0; i < START + 60 * 8; i++) {
    const moving = i >= START && i < START + 60
    const a = angle, r = 1.4
    const seen: Seen[] = [{ id: 'ball', at: [Math.sin(a) * r, 0.11, Math.cos(a) * r], velocity: moving ? [0.1, 0, 0] : [0, 0, 0], since: i < START ? 9 : (i - START) * TICK }]
    // before it moves nobody has anything to look at
    frame = life.finish(TICK, rig, mover.advance(TICK, life.step(TICK, frame, i < START ? [] : seen)))
    const is = now(frame)
    if (i > START) for (const k of ['head', 'chest', 'hips'] as const) {
      speed[k] = wrap(is[k] - was[k]) / TICK
      if (at[k] === undefined && Math.sign(speed[k]) === Math.sign(angle) && Math.abs(speed[k]) > 12 * deg) at[k] = (i - START) * TICK
    }
    was = is
    if (i > START && at.head !== undefined) {
      for (const s of ['l', 'r'] as const) if (down[s] && !frame.contact[s] && !arrived) lifts.push((i - START) * TICK), steps++
      if (!arrived && steps && mover.told.arrived) arrived = (i - START) * TICK
    }
    down = { ...frame.contact }
  }
  if (process.env.WHY) console.log(seed, at, lifts.length, arrived, life.now)
  if (at.head === undefined || at.chest === undefined || at.hips === undefined || !arrived) return undefined
  return { head: at.head, chest: at.chest - at.head, hips: at.hips - at.head, first: lifts[0] - at.head, second: lifts[1] - at.head, steps, seconds: arrived - at.head }
}
if (wanted.includes('turns')) for (const [name, age] of [['young', 28], ['old', 72]] as const) {
  const starts = Array.from({ length: 12 }, (_, k) => noticing(k + 1, age, (k % 2 ? 1 : -1) * (150 + 2 * k) * deg)).filter((s) => !!s)
  const spread = (key: keyof Start) => [0.1, 0.5, 0.9].map((q) => quantile(starts.map((s) => s[key]), q).toFixed(2)).join('/')
  say(`half turn ${name}`, { noticed: `${starts.length} of 12`, head: spread('head'), 'then chest': spread('chest'), hips: spread('hips'), 'first foot': spread('first'), 'second foot': spread('second'), steps: spread('steps'), seconds: spread('seconds') })
}

if (wanted.includes('together')) {
  // two of three heads together, over many groups: only the noticing, no engine needed
  let together = 0
  const SEEDS = 200
  for (let seed = 0; seed < SEEDS; seed++) {
    const people = cast(seed)
    const heads = people.map(({ id, person, attention }) => {
      const still = new Mover(createRig(measure(person)), person).current
      const life = new Life(person, measure(person), { id, attention })
      for (let i = 0; i < 60 * 8; i++) {
        life.step(TICK, still, [{ id: 'ball', at: [0.6, 0.11, 1.2], velocity: i > 60 ? [1, 0, 0] : [0, 0, 0], since: i > 60 ? (i - 60) * TICK : 9 }])
        if (life.now.looking === 'ball') return i
      }
      return -99 * Number(id.charCodeAt(0))
    })
    if (heads.some((a, i) => heads.some((b, j) => j > i && Math.abs(a - b) <= 2))) together++
  }
  say('not one machine', { 'groups with two heads within 2 ticks %': (100 * together) / SEEDS })
}

if (wanted.includes('floor')) {
  const waiting = new Waiting(cast(0), true, undefined, cast(0).map((m) => { const body = onPage(m.person); return fitted(body, outfitOf(body)) }), here)
  const taps: [number, number, number][] = [[20, -0.9, -1.3], [28, 1.1, 0.9], [36, 0, 0], [37, 1.4, -1], [46, -1.2, 1.2], [47.2, -0.4, -1.6], [60, 0.5, 1.5]]
  const moments: Moment[][] = waiting.people.map(() => [])
  for (let i = 0; i < 90 * 60; i++) {
    while (taps.length && taps[0][0] <= i / 60) waiting.roll(taps[0][1], taps.shift()![2])
    waiting.step()
    waiting.people.forEach((p, k) => {
      const soles = p.mover.soles()
      const low = (s: 'l' | 'r') => Math.min(soles[s].heel[1], soles[s].ball[1], soles[s].toe[1])
      moments[k].push({ frame: p.frame, soles, clearance: { l: low('l'), r: low('r') }, leg: {} as Moment['leg'] })
    })
  }
  waiting.people.forEach((p, k) => {
    const all = moments[k]
    const force = groundForce(p.rig, all)
    let hit = { depth: 0, where: '' }, jolt = 0, twist = 0
    all.forEach((m, i) => {
      if (i % 3 === 0) {
        const h = intrusion(p.rig, m.frame)
        if (h.depth > hit.depth) hit = h
      }
      if (i > 1) jolt = Math.max(jolt, Math.hypot(...[0, 1, 2].map((c) => (m.frame.com[c] - 2 * all[i - 1].frame.com[c] + all[i - 2].frame.com[c]) * 60)))
      twist = Math.max(twist, Math.abs(wrap(yaw(m.frame, 'head') - yaw(m.frame, 'spine_03'))) / deg)
    })
    const outside = Math.max(...force.map((f) => f.outside))
    const f = p.frame.step, away = Math.hypot((f.l.x + f.r.x) / 2, (f.l.z + f.r.z) / 2)
    say(`90 s ${p.person.sex ? 'man' : 'woman'} ${p.person.age}`, { 'slide mm': slip(all) * 1000, 'sinks mm': -1000 * Math.min(...all.flatMap((m) => [m.clearance.l, m.clearance.r])), 'force outside cm': outside * 100, 'at s': (force.findIndex((x) => x.outside === outside) + 3) / 60, jolt, 'limb inside cm': `${(hit.depth * 100).toFixed(1)} ${hit.where}`, 'head past chest deg': twist, 'drifted cm': away * 100 })
  })
}
