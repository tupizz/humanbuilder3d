/** One person waiting with nothing happening: strings short learned pieces together by their own habits. */
import type { Arm } from '../body/joints.ts'
import { createChance, deg, Soft, type Chance } from './chance.ts'
import type { Side } from '../motion/mover.ts'
import { clamp, type Person } from '../person/person.ts'
import type { Upper } from './lay.ts'
import { free, WAYS, type Hold, type Way } from './touch.ts'
import waits from './waits.json' with { type: 'json' }

export type Rest = 'hang' | 'hips' | 'hip l' | 'hip r'
/** `lively`: from the calm, the middle or the restless third of the fifty people, 0 to 2. `holds`: what each hand lies on, nothing being '', and from which sample on */
interface Piece { from: Rest; to: Rest; lively: number; holds: Record<Side, [Way | '', number][]>; curves: number[][] }
interface Library { every: number; keys: string[]; pieces: Piece[] }
/** `steady`: the weight stays on its leg long enough to put the other foot somewhere else. */
export interface Moment { left: number; ahead: number; hips: number; upper: Upper; hold: Hold; steady: boolean }

const LIBRARY = waits as unknown as Library
const SIDES = ['l', 'r'] as const
const other = (s: Side): Side => (s === 'l' ? 'r' : 'l')
const SAY: Record<Rest, string> = { hang: 'hanging', hips: 'on the hips', 'hip l': 'on the left hip', 'hip r': 'on the right hip' }
/** seconds a pose left behind takes to be forgotten: trunk and weight, and arms */
const SETTLE = 1.6, ARMS = 1.1
/** seconds the recorded arms are softened over */
const UNHURRIED = 0.5
/** seconds in which a hand called back on its way turns round */
const ROUND = 0.25
/** seconds a foot needs to find another place */
const STEP = 2
/** pieces a person does not come back to at once: fewer for the old, whom only the calm ones suit */
const FRESH = { young: 8, old: 5 }
/** seconds without a change of leg or arms that nobody minds, and how many more make a piece about three times less likely */
const CALM = 8, DULL = 3
/**
 * Seconds both arms are left as they are, for the calm, the middle and the restless third of the fifty people:
 * the shortest, nine that part each hundred of rests into ten, and the longest we take.
 */
const STAYS = [
  [0.7, 1.4, 2.1, 3.1, 4.9, 8.2, 13.7, 17.2, 26.9, 48.2, 70],
  [0.7, 1.3, 1.8, 2.3, 3.1, 5, 7, 10, 14.4, 22.8, 60],
  [0.7, 1.1, 1.6, 2.2, 3.2, 4.8, 6.6, 9.6, 13.8, 24.9, 60],
]
/** how much the old would rather not have a piece for the share of it on one leg, and for every time in a second that the weight goes over: our choice, for them to shift it a third less */
const ONE_LEG = 60, SHIFTS = 15
/** how much less somebody likes to rest as the person beside them does */
const SAME = 3
/** degrees the trunk moves with one arm, half of what the recorded trunks do in such a change, which the pieces have already */
const ALONG = { flex: 1, twist: 3 }
const turned = (r: Rest): Rest => (r === 'hip l' ? 'hip r' : r === 'hip r' ? 'hip l' : r)

/** Where each curve goes when left and right change places, and with which sign. */
const mirror = (keys: string[]) => keys.map((k) => {
  const other = k.startsWith('l ') ? `r ${k.slice(2)}` : k.startsWith('r ') ? `l ${k.slice(2)}` : k
  return { from: keys.indexOf(other), sign: ['hips', 'twist', 'side', 'head yaw', 'head side'].includes(k) ? -1 : 1, plus: k === 'left' ? 100 : 0 }
})

/** Between chest and head the neck turns 35 degrees freely and never past 49, the middle of the recordings; the chest takes over the rest, up to `CHEST`. */
const held = (v: number) => (Math.abs(v) < 35 ? v : Math.sign(v) * (35 + 14 * Math.tanh((Math.abs(v) - 35) / 14)))
const CHEST = 18

/** The share of a piece with two thirds of the weight on one leg. */
const loaded = ({ curves: [left] }: Piece) => left.filter((v) => v > 66 || v < 34).length / left.length

/** How often in a second at least 15 % of the weight goes over from one leg towards the other. */
const shifting = ({ curves: [left] }: Piece) => {
  let from = left[0], way = 0, count = 0
  for (const v of left) {
    if (way * (v - from) > 0) from = v
    else if (Math.abs(v - from) > 15) (count++, (way = Math.sign(v - from)), (from = v))
  }
  return count / (left.length * LIBRARY.every)
}

/** Samples of a piece until a hand goes to another place, without end when none does. */
const kept = ({ holds }: Piece) => Math.min(...SIDES.flatMap((s) => holds[s].slice(1).map(([, i]) => i)))

/** Samples of a piece until the weight goes over to the other leg or a hand to another place. */
const calm = (piece: Piece) => {
  const [left] = piece.curves, over = left.findIndex((v, i) => i > 0 && (left[0] > 50 ? v < 42 : v > 58))
  return Math.min(over < 0 ? left.length : over, kept(piece))
}

/** Both hands hang from the first to the last. */
const bare = ({ holds }: Piece) => [...holds.l, ...holds.r].every(([way]) => way === '')

/** degrees an elbow bends at most in a hand that comes near nothing */
const LIMP = 60
/** Both hands hang, and none comes up before the body on its own. */
const limp = (piece: Piece) => bare(piece) && LIBRARY.keys.every((k, i) => !k.endsWith('elbow') || Math.max(...piece.curves[i]) < LIMP)

/** What a hand lies on at a sample of a piece. */
const wayAt = (piece: Piece, mirrored: boolean, side: Side, i: number): Way | '' => {
  let way: Way | '' = ''
  for (const [w, from] of piece.holds[mirrored ? other(side) : side]) if (from <= i) way = w
  return way
}

/** The side of the hand that goes to the chin: that arm is over the one that props it. */
const chinOf = ({ holds }: Piece, mirrored: boolean) => SIDES.find((s) => holds[mirrored ? other(s) : s].some(([way]) => way === 'face'))

/** seconds two hands need between them for one change, and seconds that make a place on the way a rest of its own */
const CHANGE = 0.8, REST = 2.5
/**
 * A change that stops halfway: one hand alone where it takes two, in the air, or a place on the way
 * left again before it was a rest. A hand at the face is there for a moment by nature.
 */
const halfway = (piece: Piece) => {
  const last = piece.curves[0].length - 1, hands = (i: number) => SIDES.map((s) => wayAt(piece, false, s, i))
  for (let i = 0, from = 0; i <= last; i++) {
    const [a, b] = hands(i), end = i === last || hands(i + 1).join() !== `${a},${b}`
    if (!end) continue
    const long = (i + 1 - from) * LIBRARY.every, inside = from > 0 && i < last, face = a === 'face' || b === 'face'
    from = i + 1
    if (long <= CHANGE) continue
    if (!face && ((a === 'cross') !== (b === 'cross') || (inside && long < REST))) return true
  }
  return false
}
const PIECES = LIBRARY.pieces.filter((p) => !halfway(p))

export class Wait {
  rest: Rest = 'hang'
  /** a new piece began in this tick */
  began = false
  why = ''
  private readonly library = LIBRARY
  private readonly draw: Chance
  /** how lively this person is among the fifty, 0 to 1 */
  readonly lively: number
  private readonly old: boolean
  private readonly fond: Record<Rest, number>
  private readonly swap: ReturnType<typeof mirror>
  private piece!: Piece
  private mirrored = false
  private time = 0
  private pace = 1
  private readonly seen: Piece[] = []
  /** what is left of the pose before this piece, and how fast it was changing */
  private left!: { gap: number; speed: number }[]
  private last: number[]
  private before: number[]
  private dt = 1 / 60
  /** seconds a hand takes from one place to another: 0.7 to 0.9 in the middle of the recordings, more in the old (our choice) */
  private readonly travel: number
  private readonly hold: Hold = { l: free(), r: free(), over: 'l' }
  /** which way each of them goes: 1 to its place, -1 away, and through 0 where it turns round */
  private readonly goes: Record<Side, Record<Way, number>> = { l: free(), r: free() }
  /** how fast the piece goes on: nearly not at all while somebody beside is moving and this person was about to */
  private readonly flow = new Soft(1, 0.6)
  /** the recorded arms, without the haste of a hand that goes up to the face in a third of a second */
  private follow!: Record<Side, Record<'flex' | 'abd' | 'rot' | 'elbow', Soft>>
  private beside: Rest[] = []
  /** seconds since the weight went to the other leg or a hand to another place */
  private idle = 0
  /** seconds the arms have been left as they are, and how long they are to be */
  private rested = 0
  private stay = 0
  private from: Rest = 'hang'
  /** both hands hang whatever else happens */
  private hanging = false

  constructor(person: Person, id: string, beside: Rest[] = []) {
    this.beside = beside
    const { library } = this
    this.draw = createChance(person.seed, `${id}/wait`)
    const { draw } = this
    // nobody told us how old each of the fifty was; that old people shift their weight four times less is Prado 2011
    this.old = person.age > 65
    this.lively = this.old ? draw.range(0.05, 0.25) : draw.range(0.3, 0.85)
    const like = () => 0.35 + 1.3 * draw.next() ** 2
    const hip = like()
    this.fond = { hang: 0.7 + like(), hips: hip, 'hip l': hip * 0.7, 'hip r': hip * 0.7 }
    this.swap = mirror(library.keys)
    this.travel = draw.range(0.75, 0.95) + (this.old ? 0.2 : 0)
    this.last = this.before = library.keys.map(() => 0)
    this.begin()
  }

  /** Somewhere in a first piece. */
  private begin(): void {
    const { library, draw } = this
    this.left = library.keys.map(() => ({ gap: 0, speed: 0 }))
    this.next(true, this.hanging)
    this.why = `standing with the arms ${SAY[this.rest]}`
    this.time = this.length * draw.range(0, 0.6)
    this.last = this.before = this.sample(this.time)
    for (const s of SIDES) for (const w of WAYS) this.hold[s][w] = this.way(s, 0) === w ? 1 : 0
    this.stay = this.long()
    this.rested = this.stay * draw.next()
    const start = (s: Side, k: string) => new Soft(this.last[library.keys.indexOf(`${s} ${k}`)] * deg, UNHURRIED), arm = (s: Side) => ({ flex: start(s, 'flex'), abd: start(s, 'abd'), rot: start(s, 'rot'), elbow: start(s, 'elbow') })
    this.follow = { l: arm('l'), r: arm('r') }
  }

  /** Both hands hang from the start, until they may go anywhere. */
  loose(): void {
    this.rest = 'hang'
    this.hanging = true
    this.seen.length = 0
    this.begin()
  }

  /** Both hands come down with the next piece, and stay there until they may go anywhere. */
  lower(): void {
    this.hanging = true
  }

  anywhere(): void {
    this.hanging = false
  }

  /** Something happens in the arms right now. */
  get moving() {
    return SIDES.some((s) => WAYS.some((w) => this.hold[s][w] > 0.02 && this.hold[s][w] < 0.98))
  }

  /** An arm is about to change what it does. */
  get soon() {
    return !this.moving && SIDES.some((s) => this.way(s, this.travel / 2) !== this.way(s, this.travel / 2 + 0.5))
  }

  /** A hand still lies on something, or is on the way. */
  get holding() {
    return SIDES.some((s) => WAYS.some((w) => this.hold[s][w] > 0.02))
  }

  /** What a hand lies on, `ahead` seconds from now. */
  private way(side: Side, ahead: number): Way | '' {
    return wayAt(this.piece, this.mirrored, side, (this.time + ahead * this.pace) / this.library.every)
  }

  /** How long both arms are left alone this time. */
  private long(): number {
    const row = STAYS[Math.min(2, Math.floor(this.lively * 3))], at = this.draw.range(0, 10), i = Math.min(9, Math.floor(at))
    return row[i] + (row[i + 1] - row[i]) * (at - i)
  }

  private get length() {
    return (this.piece.curves[0].length - 1) * this.library.every
  }

  private value(piece: Piece, mirrored: boolean, k: number, i: number) {
    if (!mirrored) return piece.curves[k][i]
    const s = this.swap[k]
    return s.plus + (s.plus ? -1 : s.sign) * piece.curves[s.from][i]
  }

  /** Every curve at a time of the piece, through the samples with a smooth cubic. */
  private sample(time: number): number[] {
    const { piece, mirrored, library } = this, n = piece.curves[0].length
    const at = Math.min(n - 1.000001, Math.max(0, time / library.every)), i = Math.floor(at), f = at - i
    return library.keys.map((_, k) => {
      const v = (j: number) => this.value(piece, mirrored, k, Math.min(n - 1, Math.max(0, j)))
      const a = v(i - 1), b = v(i), c = v(i + 1), d = v(i + 2)
      return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
    })
  }

  /** `free`: only what leaves the hands alone. */
  private next(first = false, free = false): void {
    const { library, draw, rest, seen } = this
    let best: { piece: Piece; mirrored: boolean } | undefined, top = -Infinity
    for (const piece of PIECES) for (const mirrored of [false, true]) {
      const from = mirrored ? turned(piece.from) : piece.from, to = mirrored ? turned(piece.to) : piece.to
      if (from !== rest || seen.includes(piece) || (free && !bare(piece)) || (this.hanging && !limp(piece))) continue
      const same = this.beside.filter((r) => r === to).length * (to === 'hang' ? SAME / 4 : SAME)
      // how far the arms and the trunk would have to jump
      const jump = first ? 0 : library.keys.reduce((s, k, i) => s + ((this.value(piece, mirrored, i, 0) - this.last[i]) * (k === 'left' || / rot$/.test(k) ? 0.5 : 1)) ** 2, 0) ** 0.5
      const legs = this.old ? loaded(piece) * ONE_LEG + shifting(piece) * SHIFTS : 0
      // the arms change when their time is over: too early is worse than too late
      const change = from === rest ? kept(piece) : 0
      const wait = Math.min(piece.curves[0].length, change) * library.every - (this.stay - this.rested)
      const arms = change === Infinity ? Math.max(0, wait) / DULL : Math.max(-wait, wait / DULL)
      const score = -jump / 22 - legs - (first ? 0 : arms) - same - Math.abs((piece.lively + 0.5) / 3 - this.lively) * 5 + Math.log(this.fond[to]) + (this.old ? 0 : Math.min(0, CALM - this.idle - calm(piece) * library.every) / DULL) - Math.log(-Math.log(draw.next() || 1e-9))
      if (score > top) (top = score), (best = { piece, mirrored })
    }
    if (!best) {
      seen.splice(0, Math.max(1, seen.length >> 1))
      return this.next(first, free)
    }
    this.piece = best.piece
    this.mirrored = best.mirrored
    this.from = rest
    this.rest = best.mirrored ? turned(best.piece.to) : best.piece.to
    this.hold.over = chinOf(best.piece, best.mirrored) ?? this.hold.over
    this.pace = draw.range(0.85, 1.08)
    this.time = 0
    seen.push(best.piece)
    if (seen.length > (this.old ? FRESH.old : FRESH.young)) seen.shift()
    this.why = this.from === this.rest ? `with the arms ${SAY[rest]}, the weight had stayed long enough` : `the arms had been ${SAY[this.from]} long enough`
    if (first) return
    const now = this.sample(0), soon = this.sample(this.dt)
    this.left = now.map((v, k) => ({ gap: this.last[k] - v, speed: (this.last[k] - this.before[k] - (soon[k] - v)) / this.dt }))
  }

  /** The arms come down, for a turn or whatever else needs them. */
  hang(): void {
    if (bare(this.piece)) return
    this.rest = 'hang'
    this.next(false, true)
  }

  /** `may`: something new can begin now. Until then the last quiet moment is held. `beside`: how the people beside rest, `stirred`: one of them is moving. */
  step(dt: number, may: boolean, beside: Rest[] = [], stirred = false): Moment {
    this.dt = dt
    this.beside = beside
    this.began = may && this.time >= this.length
    if (this.began) {
      if (this.hanging) this.rest = 'hang'
      this.next(false, this.hanging)
    }
    this.time += dt * this.pace * this.flow.step(stirred && this.soon ? 0.1 : 1, dt)
    this.reach(dt)
    const { keys } = this.library, now = this.sample(this.time), side = Number(this.last[keys.indexOf('left')] > 50)
    const c = Object.fromEntries(keys.map((k, i) => {
      // what is left over dies away like a spring that never swings back
      const l = this.left[i], w = 5.8 / (/^[lr] /.test(k) ? ARMS : SETTLE), pull = l.speed + w * l.gap, fade = Math.exp(-w * dt)
      l.gap = (l.gap + pull * dt) * fade
      l.speed = (l.speed - w * pull * dt) * fade
      return [k, now[i] + l.gap]
    })) as Record<string, number>
    this.before = this.last
    this.last = keys.map((k) => c[k])
    if (this.moving) this.rested = 0
    else if (!this.rested) this.stay = this.long(), this.rested = dt
    else this.rested += dt
    this.idle = this.moving || Number(c.left > 50) !== side ? 0 : this.idle + dt
    const leg = keys.indexOf('left'), share = (t: number) => this.sample(this.time + t)[leg] + this.left[leg].gap
    const steady = this.time + STEP < this.length && [0, 0.5, 1, 1.5, STEP].every((t) => (c.left > 50 ? share(t) > 70 : share(t) < 30))
    const arm = (s: Side): Arm => Object.fromEntries((['flex', 'abd', 'rot', 'elbow'] as const).map((k) => [k, this.follow[s][k].step(c[`${s} ${k}`] * deg, dt)]))
    // the trunk goes along with an arm on its way: that shoulder forward for what is ahead, back for the hip
    let flex = 0, twist = 0
    for (const s of SIDES) for (const w of WAYS) {
      const go = 4 * this.hold[s][w] * (1 - this.hold[s][w])
      flex = Math.max(flex, go)
      twist += go * (s === 'l' ? -1 : 1) * (w === 'hip' ? -1 : 1)
    }
    const head = held(c['head yaw']), over = CHEST * Math.tanh((c['head yaw'] - head) / CHEST)
    return {
      left: c.left / 100, ahead: c.ahead / 100, hips: c.hips * deg, hold: this.hold, steady,
      upper: { trunk: { flex: (c.flex + ALONG.flex * flex) * deg, side: c.side * deg, twist: (c.twist + ALONG.twist * twist + over) * deg }, head: { yaw: head * deg, pitch: c['head pitch'] * deg, side: c['head side'] * deg }, l: arm('l'), r: arm('r') },
    }
  }

  /** The hands on their way to what the piece has them lie on. */
  private reach(dt: number): void {
    const { hold, goes, travel } = this, ahead = travel / 2
    for (const s of SIDES) for (const w of WAYS) {
      let to = Number(this.way(s, ahead) === w)
      // a hand goes under an elbow once that arm is up
      if (w === 'cross' && !hold[s].cross && this.way(other(s), ahead) === 'face' && hold[other(s)].face < 0.6) to = 0
      // and is out from under it before that arm comes down
      if (w === 'face' && hold[s].face === 1 && hold[other(s)].cross > 0.5 && this.way(other(s), ahead) !== 'cross') to = 1
      const way = to ? 1 : -1, by = (2 * dt) / ROUND
      goes[s][w] = hold[s][w] === 0 || hold[s][w] === 1 ? way : goes[s][w] + clamp(way - goes[s][w], -by, by)
      hold[s][w] = clamp(hold[s][w] + (goes[s][w] * dt) / travel, 0, 1)
    }
  }
}
