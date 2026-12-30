/** The movement of the near person, made by the engine on its own body and read on the bones of the far one: one long film, cut into clips that fit each other. */
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mul, rotate } from '../../src/body/quat.ts'
import { forward, type World } from '../../src/body/pose.ts'
import { grounded } from '../../src/body/poses.ts'
import { bone } from '../../src/body/skeleton.ts'
import type { Clip, Frame } from '../../src/crowd/format.ts'
import { FAR_BONES } from '../../src/crowd/skeleton.ts'
import { atEase } from '../../src/life/ease.ts'
import type { Measures } from '../../src/person/measure.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import type { Near } from './near.ts'
import { WALKING } from './walking.ts'

/** A checkout whose `src/motion` holds the recorded movement, such as this one; without it people only stand still. */
const ENGINE = process.env.CROWD_ENGINE
const from = (path: string) => import(pathToFileURL(resolve(ENGINE!, path)).href)
const engine = ENGINE ? { ...(await from('src/motion/solver.ts')), ...(await from('src/motion/analyse.ts')) } : undefined

type Turn = Frame['turn'][number]
type Side = 'l' | 'r'
const SIDES = ['l', 'r'] as const
const ids = FAR_BONES.map(bone), far = (name: string) => FAR_BONES.indexOf(name), ROOT = far('root'), PELVIS = far('pelvis')
const frameOf = ({ rotation, position }: World): Frame => ({ turn: ids.map((b) => [...rotation[b]] as Turn), place: ids.map((b) => [...position[b]] as Vec3) })

export const mixed = (a: Frame, b: Frame, t: number): Frame => ({
  turn: a.turn.map((q, i) => {
    const r = b.turn[i], same = q[0] * r[0] + q[1] * r[1] + q[2] * r[2] + q[3] * r[3] < 0 ? -1 : 1, m = q.map((v, k) => v * (1 - t) + same * r[k] * t), l = Math.hypot(...m)
    return m.map((v) => v / l) as Turn
  }),
  place: a.place.map((p, i) => p.map((v, k) => v + (b.place[i][k] - v) * t) as Vec3),
})
const less = (f: Frame, by: number[]): Frame => ({ turn: f.turn, place: f.place.map((p) => p.map((v, k) => v - by[k]) as Vec3) })
const soft = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * u * (10 + u * (6 * u - 15)) }

/** Ticks of the engine in a second. */
const TICK = 60
/** Seconds in which one clip runs over into the next. */
const OVER = 0.45
/** Meters over the floor under which a sole is taken to touch it. */
const SKIM = 0.005
/** Moments between two frames at which a toe may meet the corner of a tread. */
const CROSSING = Array.from({ length: 15 }, (_, i) => (i + 1) / 16)
/** Landings of the left foot that a loop is chosen from: a turn and the one after it that it runs into. If no turn begins calmly, up to MORE. */
const STRIDES = 3, MORE = 8
/** Meters a second by which a joint may miss its speed where a turn begins, and what that weighs against meters between the poses. */
const CALM = 0.07, WEIGHS = 1
/** Share of the flight after which somebody climbs it steadily. */
const STEADY = 0.2
const BOX = { size: [0.32, 0.24, 0.24] as Vec3, mass: 4 }

const LANDS = new Set((['calf_l', 'foot_l', 'ball_l'] as const).map(far))

interface Tick { frame: Frame; down: Record<Side, boolean>; box?: Vec3 }
interface Command { action: string; speed?: number; depth?: number; direction?: string; count?: number; riser?: number }
interface Ask { stand?: { left: number; free?: { ahead: number; out: number; turn: number } }; rest?: Record<Side, { kind: string; loose: number }> }
interface Flight { z: number; tread: number; riser: number }
interface People { flights: Flight[]; command(c: Command): unknown; advance(dt: number, ask?: Ask): { world: World; contact: Record<Side, boolean> }; prepare(kind: string, thing: object): { thing: { at: Vec3 }; done: boolean }; act(): boolean }

/** Somebody before the camera. */
class Film {
  readonly ticks: Tick[] = []
  private readonly who: People
  private doing?: { thing: { at: Vec3 }; done: boolean }
  constructor({ whole, person }: Near) { this.who = engine!.moves(engine!.createRig(whole.measures), person) }
  get flight() { return this.who.flights[0] }
  /** share of the flight behind them */
  get climbed() { const y = (i: number) => this.ticks.at(i)!.frame.place[PELVIS][1]; return (y(-1) - y(0)) / (14 * this.flight.riser) }
  get now() { return this.ticks.length / TICK }
  go(seconds: number, ask?: Ask) {
    for (let i = 0; i < Math.round(seconds * TICK); i++) {
      const { world, contact } = this.who.advance(1 / TICK, ask)
      this.ticks.push({ frame: frameOf(world), down: { ...contact }, box: this.doing && !this.doing.done ? [...this.doing.thing.at] : undefined })
    }
    return this
  }
  tell(c: Command) { this.who.command(c); return this }
  take(size: Vec3, mass: number) { this.doing = this.who.prepare('lift', { size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }); this.who.act(); return this }
  /** The pose at a time, calmed over a tick to each side: a clip of 30 frames would keep a jerk of one tick and lose the way out of it. */
  at(t: number): Frame { return mixed(this.tick(t), mixed(this.tick(t - 1 / TICK), this.tick(t + 1 / TICK), 0.5), 0.5) }
  private tick(t: number): Frame {
    const x = Math.min(this.ticks.length - 1.001, Math.max(0, t * TICK)), i = Math.floor(x)
    return mixed(this.ticks[i].frame, this.ticks[i + 1].frame, x - i)
  }
  /** Goes on until the left foot has landed so often after `from`, and a little longer. */
  strides(from: number, landings: number): this {
    const limit = this.now + 60
    for (let t = from, n = 0; this.now < limit; ) { const next = this.lands(t); if (next === Infinity) this.go(0.1); else if (++n === landings) return this.go(0.25); else t = next + 0.1 }
    throw new Error(`no ${landings} landings after ${from.toFixed(1)} s`)
  }
  /** Goes on until somebody who was told to stop has stood still for a moment. */
  still(): this {
    this.go(1.5)
    const limit = this.now + 3
    while (this.now < limit && this.drift(this.now - 0.15) > 0.0004) this.go(0.1)
    return this.go(OVER + 0.2)
  }
  /** meters the pelvis goes in a tenth of a second */
  drift(t: number) { const [a, b] = [this.at(t).place[PELVIS], this.at(t + 0.1).place[PELVIS]]; return Math.hypot(...a.map((v, k) => v - b[k])) }
  /** meters a second by which a joint misses the speed it has before and after `t`; the left leg, which lands, does so at every step */
  jerk(t: number) {
    const [a, b, c, d, e] = [-2, -1, 0, 1, 2].map((k) => this.at(t + k / 30).place)
    return Math.max(...c.map((p, i) => (LANDS.has(i) ? 0 : 15 * Math.hypot(...p.map((v, k) => 6 * v - 4 * (b[i][k] + d[i][k]) + a[i][k] + e[i][k])))))
  }
  /** Goes on until the box is up. */
  lifted(): this {
    this.go(2)
    const limit = this.now + 3
    while (this.now < limit && this.ticks.at(-1)!.box) this.go(0.1)
    return this.go(0.2)
  }
  down(t: number, s: Side) { return this.ticks[Math.min(this.ticks.length - 1, Math.max(0, Math.round(t * TICK)))].down[s] }
  /** when the left foot comes down for the first time after `t` */
  lands(t: number): number {
    for (let i = Math.max(1, Math.ceil(t * TICK)); i < this.ticks.length; i++) if (this.ticks[i].down.l && !this.ticks[i - 1].down.l) return i / TICK
    return Infinity
  }
}

/** A clip before it is written: places on the spot, and the way gone at each frame. */
interface Cut { list: Frame[]; edge?: number; gone: Vec3[]; down: Record<Side, boolean[]>; seconds: number; loops: boolean; box?: Vec3[]; /** second of the film */ from?: number; film?: Frame[] }
/** `film`: what the clip was cut from around the moment where it meets itself, seven frames with the planted feet held, for the judge alone. */
export type Made = Omit<Clip, 'at'> & { list: Frame[]; film?: Frame[] }

/** How far two poses are apart, the way ahead aside. */
const apart = (a: Frame, b: Frame) => a.place.reduce((s, p, i) => s + Math.hypot(...p.map((v, k) => v - a.place[PELVIS][k] - b.place[i][k] + b.place[PELVIS][k])), 0)

/**
 * One turn of a steady gait from the left foot's landing. Two strides one after the other run into each other: the turn begins as
 * the second one does and ends as the first one did, which is the same moment of the film. So place and speed go on across the seam.
 */
function cycle(film: Film, from: number, rate: number, stairs?: Flight): Cut {
  let best = { start: 0, turn: 0, off: Infinity, jerk: Infinity }
  const most = stairs ? STRIDES + 1 : MORE
  film.strides(from, STRIDES)
  for (let start = film.lands(from), landings = STRIDES; ; ) {
    const next = film.lands(start + 0.1), last = film.lands(next + 0.1)
    if (last === Infinity) {
      if (best.jerk < CALM || landings === most) break
      film.strides(from, ++landings)
      continue
    }
    const jerk = film.jerk(next)
    // it lands between two ticks
    for (let d = -1; d <= 1; d += 0.1) { const off = apart(film.at(start), film.at(next + d / TICK)) + apart(film.at(next + d / TICK), film.at(last + (2 * d) / TICK)) + WEIGHS * jerk; if (off < best.off) best = { start, turn: next + d / TICK - start, off, jerk } }
    start = next
  }
  if (!best.turn) throw new Error(`no steady stride from ${from.toFixed(1)} s`)
  const { start, turn } = best, seconds = turn, n = Math.max(8, Math.round(seconds * rate)), root = (t: number) => film.at(t).place[PELVIS], [a, b, c] = [root(start), root(start + turn), root(start + 2 * turn)]
  // the middle of its sway, for a straight way ahead
  const middle = Array.from({ length: 32 }, (_, i) => root(start + (turn * i) / 32)[0]).reduce((s, x) => s + x, 0) / 32 - (b[0] - a[0]) / 2
  const ground = Array.from({ length: 32 }, (_, i) => root(start + (turn * i) / 32)[2] - ((b[2] - a[2]) * i) / 32).reduce((s, x) => s + x, 0) / 32
  // on stairs a turn is two steps, no more and no less, and the left foot lands at height 0
  const high = (t: number) => film.at(t).place[far('foot_l')][1], level = stairs ? Math.round((high(start + 0.2 * turn) - high(0)) / stairs.riser) : 0, floor = level * (stairs?.riser ?? 0), rise = 2 * (stairs?.riser ?? 0)
  const first = stairs ? 2 * stairs.tread : b[2] - a[2], second = stairs ? 2 * stairs.tread : c[2] - b[2], way = [0, rise, (first + second) / 2], list: Frame[] = [], gone: Vec3[] = [], down = { l: [] as boolean[], r: [] as boolean[] }
  for (let i = 0; i < n; i++) {
    const u = i / n, t = start + u * turn, one = less(film.at(t), [middle + (b[0] - a[0]) * u, floor + rise * u, ground + first * u]), two = less(film.at(t + turn), [middle + b[0] - a[0] + (c[0] - b[0]) * u, floor + rise * (1 + u), ground + first + second * u])
    list.push(mixed(two, one, soft(u)))
    gone.push([0, way[1] * u, way[2] * u])
    // at first the pose is the second stride's, and so are the feet that stand
    for (const s of SIDES) down[s].push(film.down(u < 0.25 ? t + turn : t, s))
  }
  return { list, gone, down, seconds, loops: true, from: start, edge: stairs && stairs.z + (level - 1) * stairs.tread - ground }
}
const wayOf = (c: Cut) => { const n = c.list.length, last = c.gone[n - 1]; return last.map((v) => (n > 1 ? (v * n) / (n - 1) : 0)) as Vec3 }

/** A stretch of the film as it is, on the spot where it begins. */
function stretch(film: Film, start: number, end: number, rate: number, origin: Vec3): Cut {
  const n = Math.max(2, Math.round((end - start) * rate) + 1), at = (i: number) => start + ((end - start) * i) / (n - 1), times = Array.from({ length: n }, (_, i) => at(i))
  const box = film.ticks[Math.round(start * TICK)].box ? times.map((t) => film.ticks[Math.min(film.ticks.length - 1, Math.round(t * TICK))].box!.map((v, k) => v - origin[k]) as Vec3) : undefined
  return { list: times.map((t) => less(film.at(t), origin)), gone: times.map(() => [0, 0, 0]), down: { l: times.map((t) => film.down(t, 'l')), r: times.map((t) => film.down(t, 'r')) }, seconds: end - start, loops: false, box }
}
/** Somebody who stays where they are, as a loop: what little the end differs from the beginning goes bit by bit. */
function stay(film: Film, start: number, end: number, rate: number, origin: Vec3): Cut {
  const c = stretch(film, start, end, rate, origin), n = c.list.length - 1, first = c.list[0], last = c.list[n], half = mixed(last, first, 0.5)
  // both ends meet halfway
  const list = c.list.slice(0, n).map((f, i) => { const u = i / n, w = soft(1 - u / 0.5) * 0.5, z = soft((u - 0.5) / 0.5) * 0.5; return add(f, first, last, half, w, z) })
  return { list, gone: c.gone.slice(0, n), down: { l: c.down.l.slice(0, n), r: c.down.r.slice(0, n) }, seconds: c.seconds, loops: true }
}
/** Moves a pose by a share of the way from one end to the other: at the beginning towards the end and at the end towards the beginning. */
function add(f: Frame, first: Frame, last: Frame, _half: Frame, w: number, z: number): Frame {
  const by = w - z
  return {
    turn: f.turn.map((q, i) => { const same = first.turn[i].reduce((s, v, k) => s + v * last.turn[i][k], 0) < 0 ? -1 : 1, m = q.map((v, k) => v + by * (same * last.turn[i][k] - first.turn[i][k])), l = Math.hypot(...m); return m.map((v) => v / l) as Turn }),
    place: f.place.map((p, i) => p.map((v, k) => v + by * (last.place[i][k] - first.place[i][k])) as Vec3),
  }
}

/** The pose of a loop at any time, before its beginning too, with the way gone. */
const loopAt = (c: Cut, t: number): Frame => { const n = c.list.length, x = (((t / c.seconds) % 1) + 1) % 1 * n, i = Math.floor(x) % n; return mixed(c.list[i], c.list[(i + 1) % n], x - Math.floor(x)) }

/** Lets a stretch begin as one loop goes on and end as another one comes to its beginning. What it covers of ground goes into `gone`. */
function joined(c: Cut, before: Cut, after: Cut): Cut {
  const n = c.list.length, step = c.seconds / (n - 1), first = before.list[0].place[PELVIS], end = after.list[0].place[PELVIS], speed = [before, after].map((l) => wayOf(l)[2] / l.seconds)
  const root = c.list.map((f) => f.place[PELVIS]), still = Math.abs(speed[0]) < 0.01 && Math.abs(speed[1]) < 0.01, side = still ? [0, 0] : [root[0][0] - first[0], root[n - 1][0] - end[0]]
  // into a gait it is over before the other foot lands, so that one stands as the gait has it
  const early = speed[1] > 0.01 ? after.seconds / 2 : 0
  const free: number[] = [], gone: Vec3[] = [], list = c.list.map((f, i) => {
    const t = i * step, left = c.seconds - t, w = soft(1 - t / OVER), z = soft(1 - (left - early) / OVER), here = loopAt(before, t), there = loopAt(after, -left)
    // the body stays where the loop would have it, and the ground goes by: as fast as the loop has it, or as fast as the film
    const own = first[2] + (end[2] - first[2]) * soft(t / c.seconds)
    free.push(still ? 0 : root[i][2] - own)
    const film = i ? free[i] - free[i - 1] : 0, calm = film + (speed[0] * step - film) * w
    gone.push([0, 0, i && !still ? gone[i - 1][2] + calm + (speed[1] * step - calm) * z : 0])
    return mixed(mixed(less(f, [side[0] + (side[1] - side[0]) * soft(t / c.seconds), 0, free[i]]), here, w), there, z)
  })
  // it begins in the pose of the loop, so on the feet of the loop: one that lands there may still be a moment above the floor
  const down = { l: [before.down.l[0], ...c.down.l.slice(1)], r: [before.down.r[0], ...c.down.r.slice(1)] }
  return { ...c, list, gone, down }
}

type Rig = { measures: Measures; rest: Vec3[] }
/** Heel, ball and toe on the sole of a far foot. */
export function soleOf(rig: Rig, f: Frame, s: Side): Vec3[] {
  const j = rig.measures.joints, at = (name: string, y: number, z: number) => { const k = far(`${name}_${s}`), r = rig.rest[bone(`${name}_${s}`)], q = rotate(f.turn[k], [0, y - r[1], z - r[2]]); return f.place[k].map((v, i) => v + q[i]) as Vec3 }, ball = f.place[far(`ball_${s}`)]
  return [at('foot', 0, j.heel[2] + 0.018), [ball[0], ball[1] - j.ball[1], ball[2]], at('ball', 0, j.toe[2])]
}
/** Fastest that a knee may bend, degrees a second: what people were recorded to do, and a third more. */
const KNEE = { walk: 432 * 1.33, run: 816 * 1.33 }
/** Who takes the foot off with a straight knee bends it in a jerk: the frames around that share it out, for that leg alone. */
function calmed(c: Cut, rate: number, most: number): Cut {
  const list = c.list.map((f) => ({ turn: [...f.turn], place: [...f.place] })), n = list.length
  // the frames at both ends are those of the clip beside this one
  const edge = c.loops ? 0 : 2
  for (const s of SIDES) {
    const [hip, knee, foot, ball] = ['thigh', 'calf', 'foot', 'ball'].map((b) => far(`${b}_${s}`)), bend = ({ place: p }: Frame) => { const [a, b] = [[hip, knee], [knee, foot]].map(([x, y]) => p[y].map((v, k) => v - p[x][k])), l = Math.hypot(...a) * Math.hypot(...b); return (Math.acos(Math.min(1, a.reduce((t, v, k) => t + v * b[k], 0) / l)) * 180) / Math.PI }
    for (let pass = 0; pass < 6; pass++) {
      const bends = list.map(bend), near = new Set<number>()
      for (let i = 1; i < n; i++) if (Math.abs(bends[i] - bends[i - 1]) * rate > most) for (let k = i - 3; k <= i + 2; k++) if (k > edge && k < n - 1 - edge) near.add(k)
      // nor does a knee turn back for a frame or two and go on
      for (let i = 1; i + 2 < n; i++) {
        const [a, b, ...on] = [0, 1, 2, 3].map((k) => (i + k < n ? bends[i + k] - bends[i + k - 1] : 0)), back = Math.sign(b)
        if (Math.min(-a * back, Math.abs(b), Math.max(...on.map((v) => -v * back))) > 1.5) for (let k = i - 1; k <= i + 3; k++) if (k > edge && k < n - 1 - edge) near.add(k)
      }
      if (!near.size) break
      const was = list.map((f) => ({ turn: [...f.turn], place: [...f.place] }))
      for (const i of near) { const m = mixed(was[i], mixed(was[i - 1], was[i + 1], 0.5), 0.5); for (const b of [knee, foot, ball]) { list[i].turn[b] = m.turn[b]; list[i].place[b] = m.place[b] } }
    }
  }
  return { ...c, list }
}
/** Height of the floor under a point: 0, or the tread it is over. */
const floorOf = (c: Cut) => { const [, rise, way] = wayOf(c); return c.edge === undefined ? () => 0 : (z: number) => (rise / 2) * Math.floor((z - c.edge!) / (way / 2) + 1e-6) }
/** A foot that skims the floor just before it lands counts as down: seen on the floor, it must not travel. */
function touching(c: Cut, heights: number[], s: Side): boolean[] {
  const n = heights.length, was = c.down[s], down = [...was]
  for (let i = 0; i < n; i++) if (was[i]) for (let k = 1; k <= 2; k++) {
    const j = i - k
    if ((!c.loops && j < 0) || was[(j + n) % n] || heights[(j + n) % n] > SKIM) break
    down[(j + n) % n] = true
  }
  return down
}
/** While a foot is planted it points one way: turns it back around its ball, softly on the way there and off. */
function unturned(c: Cut, list: Frame[], rig: Rig, s: Side) {
  const n = list.length, down = c.down[s], [foot, ball] = ['foot', 'ball'].map((b) => far(`${b}_${s}`)), yaw = list.map((f) => { const [heel, front] = soleOf(rig, f, s); return Math.atan2(front[0] - heel[0], front[2] - heel[2]) }), by: (number | undefined)[] = Array(n).fill(undefined)
  for (let b = 0; b < n; b++) if (down[b] && (!b || !down[b - 1])) {
    let e = b
    while (e + 1 < n && down[e + 1]) e++
    // a run that goes over the seam of a loop, or on into the clip beside this one, keeps what it has there
    const open = b === 0, shut = e === n - 1
    for (let i = b; i <= e; i++) by[i] = open && shut ? 0 : (open ? yaw[0] : shut ? yaw[n - 1] : yaw[(b + e) >> 1]) - yaw[i]
  }
  for (let i = 0; i < n; i++) {
    let v = by[i]
    if (v === undefined) {
      let a = i, z = i
      while (a >= 0 && by[a] === undefined) a--
      while (z < n && by[z] === undefined) z++
      v = (by[a] ?? 0) + ((by[z] ?? 0) - (by[a] ?? 0)) * soft((i - a) / (z - a))
    }
    if (!v) continue
    const q: Turn = [0, Math.sin(v / 2), 0, Math.cos(v / 2)], f = list[i], [x, , z] = f.place[ball], at = f.place[foot], [X, , Z] = rotate(q, [at[0] - x, 0, at[2] - z])
    for (const b of [foot, ball]) f.turn[b] = mul(q, f.turn[b])
    f.place[foot] = [x + X, at[1], z + Z]
  }
}
/** Keeps every planted foot in its place: foot and toes go back by what they slid and turned, the knee by half of it. */
function pinned(c: Cut, rig: Rig): Cut {
  const n = c.list.length, way = c.loops ? wayOf(c) : [0, 0, 0], floor = floorOf(c), list = c.list.map((f) => ({ turn: [...f.turn], place: f.place.map((p) => [...p] as Vec3) }))
  for (const s of SIDES) {
    unturned(c, list, rig, s)
    const soles = list.map((f, i) => soleOf(rig, f, s).map((p) => p.map((v, k) => v + c.gone[i][k]) as Vec3)), lowest = (i: number) => soles[i].reduce((a, p, k) => (p[1] < soles[i][a][1] ? k : a), 0), heights = soles.map((f) => Math.min(...f.map((p) => p[1] - floor(p[2])))), bears = (i: number, k: number) => soles[i][k][1] < soles[i][lowest(i)][1] + 0.004, down = touching(c, heights, s), by: ([number, number] | undefined)[] = Array(n).fill(undefined)
    if (down.every(Boolean) && c.loops && Math.hypot(way[0], way[2]) > 0.01) continue
    const begins = down.flatMap((d, i) => (d && (!down[(i + n - 1) % n] || (!c.loops && !i)) ? [i] : [])), starts = begins.length ? begins : down[0] ? [0] : []
    for (const b of starts) {
      const run: number[] = []
      for (let i = b; run.length < n && (c.loops || i < n) && down[i % n]; i++) run.push(i)
      // how far the points that carry have slid since the foot came down
      const slid: [number, number][] = [[0, 0]]
      for (let k = 1; k < run.length; k++) {
        const now = run[k] % n, was = run[k - 1] % n, wrap = now === 0 && run[k] ? way : [0, 0, 0], both = [0, 1, 2].filter((p) => bears(now, p) && bears(was, p)), parts = both.length ? both : [lowest(now)], went = (x: number) => parts.reduce((s, p) => s + soles[now][p][x] + wrap[x] - soles[was][p][x], 0) / parts.length
        slid.push([slid[k - 1][0] + went(0), slid[k - 1][1] + went(2)])
      }
      // who already stood there at the beginning, or still does at the end, stands as the clip beside this one has them
      const open = !c.loops && b < 2, shut = !c.loops && run.at(-1) === n - 1, mid = slid[slid.length >> 1], still = open ? slid[0] : shut ? slid.at(-1)! : mid
      run.forEach((i, k) => (by[i % n] = open && shut ? [0, 0] : [still[0] - slid[k][0], still[1] - slid[k][1]]))
    }
    if (by.every((v) => !v)) continue
    // in the air it goes over softly from the one place to the next
    for (let i = 0; i < n; i++) if (!by[i]) {
      let a = 1, z = 1
      while (a < n && (c.loops || i - a >= 0) && !down[(i - a + n) % n]) a++
      while (z < n && (c.loops || i + z < n) && !down[(i + z) % n]) z++
      const one = (c.loops || i - a >= 0 ? by[(i - a + n) % n] : undefined) ?? [0, 0], two = (c.loops || i + z < n ? by[(i + z) % n] : undefined) ?? [0, 0], u = soft(a / (a + z))
      by[i] = [one[0] + (two[0] - one[0]) * u, one[1] + (two[1] - one[1]) * u]
    }
    // and it leaves the floor for good, not along it; on stairs a toe may cut the corner of a tread between two frames
    const at = (i: number) => { const j = (i + n) % n; return soles[j].map((p) => p.map((v, k) => v + (k === 2 ? by[j]![1] : 0) + (i >= n ? way[k] : i < 0 ? -way[k] : 0))) }, corner = (i: number) => (c.edge === undefined ? 0 : Math.max(0, ...CROSSING.flatMap((u) => at(i).map((p, k) => { const q = at(i + 1)[k]; return floor(p[2] + (q[2] - p[2]) * u) - p[1] - (q[1] - p[1]) * u }))))
    // nor does it skim the tread that it leaves or comes to, halfway between a frame that stands and one that does not
    const skims = (i: number, on: number) => (c.edge === undefined || !down[(on + n) % n] || (!c.loops && (on < 0 || on >= n)) ? 0 : 2 * Math.max(0, ...at(i).map((p, k) => { const q = at(on)[k]; return SKIM - (p[1] + q[1]) / 2 + floor((p[2] + q[2]) / 2) })))
    const low = down.map((_, i) => { const h = Math.min(...at(i).map((p) => p[1] - floor(p[2]))), cut = Math.max(corner(i), corner(i - 1)); return down[i] ? 0 : Math.max(0, SKIM + 0.001 - h, cut > 0.001 ? cut + 0.002 : 0, skims(i, i - 1), skims(i, i + 1)) }), near = (i: number) => (c.loops || (i >= 0 && i < n) ? low[(i + n) % n] : 0)
    const reach = c.edge === undefined ? [0.5] : [0.75, 0.5, 0.25], up = low.map((v, i) => (down[i] ? 0 : Math.max(v, ...reach.map((share, d) => Math.max(near(i - d - 1), near(i + d + 1)) * share))))
    by.forEach((v, i) => { for (const [name, share] of [['calf', 0.5], ['foot', 1], ['ball', 1]] as const) { const p = list[i].place[far(`${name}_${s}`)]; p[0] += v![0] * share; p[1] += up[i] * share; p[2] += v![1] * share } })
  }
  return { ...c, list }
}

/** From and to, in seconds of the clip, that a foot is on the floor. */
function stands(down: boolean[], seconds: number, loops: boolean): [number, number][] {
  const out: [number, number][] = [], step = seconds / (loops ? down.length : down.length - 1)
  down.forEach((d, i) => { if (d) { if (i && down[i - 1]) out.at(-1)![1] = Math.min(seconds, (i + 1) * step); else out.push([i * step, Math.min(seconds, (i + 1) * step)]) } })
  return out.map(([a, b]) => [+a.toFixed(3), +b.toFixed(3)])
}
function finished(name: string, cut: Cut, rig: Rig): Made {
  const c = pinned(cut, rig)
  // the root carries nothing: it stays on the floor where the person is
  for (const f of c.list) { f.turn[ROOT] = [0, 0, 0, 1]; f.place[ROOT] = [0, 0, 0] }
  const way = c.loops ? wayOf(c) : c.gone.at(-1)!, round = (v: number) => +v.toFixed(4)
  return {
    name, frames: c.list.length, seconds: round(c.seconds), loops: c.loops, metres: round(way[2]), ...(c.edge === undefined ? {} : { rise: round(way[1]), edge: round(c.edge) }), left: stands(cut.down.l, c.seconds, c.loops), right: stands(cut.down.r, c.seconds, c.loops),
    ...(!c.loops && Math.abs(way[2]) > 0.01 ? { gone: c.gone.map((g) => round(g[2])) } : {}), ...(c.box ? { box: { size: BOX.size, places: c.box.map((p) => p.map(round)) } } : {}), list: c.list, ...(c.film ? { film: c.film } : {}),
  }
}
const backwards = (c: Cut): Cut => ({ ...c, list: [...c.list].reverse(), gone: [...c.gone].reverse(), down: { l: [...c.down.l].reverse(), r: [...c.down.r].reverse() }, box: c.box && [...c.box].reverse() })

/** The clips of one person. `rate` is frames in a second of what moves; who only breathes needs a third. `walking` films WALKING and nothing else: nobody runs, crouches, lifts or climbs. */
export function moves(who: Near, rate = 30, walking = false): Made[] {
  const { whole, person, rest } = who
  if (!engine) return [{ name: 'pose', frames: 1, seconds: 0, loops: true, metres: 0, left: [[0, 0]], right: [[0, 0]], list: [frameOf(forward(rest, grounded(whole.measures, atEase(person))))] }]
  const rig = engine.createRig(whole.measures) as Rig, slow = rate / 3, film = new Film(who), clips: [string, Cut][] = []
  const foot = (t: number): Vec3 => { const f = film.at(t), [l, r] = SIDES.map((s) => f.place[far(`foot_${s}`)]); return [(l[0] + r[0]) / 2, 0, (l[2] + r[2]) / 2] }
  const WAIT = 4, usual = (seconds: number) => { const a = film.now; film.go(seconds); return a }

  // 1. stand, walk off, three speeds, a run, and stop from walk and run
  film.go(1)
  const a = usual(WAIT), rests = stay(film, a, a + WAIT, slow, foot(a))
  // the other way to stand: the weight on one leg and the hands before the body, the feet where they were
  const other = { stand: { left: 0.88 }, rest: { l: { kind: 'front', loose: 0.5 }, r: { kind: 'front', loose: 0.5 } } }, over = film.now, CHANGE = 2.4
  film.go(CHANGE + 1 + WAIT, other)
  const leans = stay(film, over + CHANGE + 1, film.now, slow, foot(over)), back = film.now
  film.go(CHANGE + 1)
  const off = film.now
  film.tell({ action: 'walk' }).go(3)
  // a gait stands firm on the floor before first steps and stops are led into it and out of it
  const walk = pinned(cycle(film, off + 3, rate), rig), halt = film.now
  film.tell({ action: 'stop' }).still()
  const pace = wayOf(walk)[2] / walk.seconds, gaits: [string, Cut][] = [['walk', walk]]
  const rested = film.now
  let t = rested
  film.tell({ action: 'walk' }).go(3)
  for (const [name, c] of [['walk-slow', { action: 'walk', speed: pace * 0.72 }], ['walk-fast', { action: 'walk', speed: pace * 1.28 }], ...(walking ? [] : [['run', { action: 'run' }]] as const)] as const) {
    t = film.now
    film.tell(c).go(2.5)
    const gait = cycle(film, t + 2.5, rate), n = gait.list.length
    // two turns of the film as they are, with nothing but the feet held: there a turn ends without a seam
    const held = name === 'walk-slow' ? {} : { film: pinned(stretch(film, gait.from!, gait.from! + 2 * gait.seconds, n / gait.seconds, [0, 0, 0]), rig).list.slice(n - 3, n + 4) }
    gaits.push([name, { ...pinned(gait, rig), ...held }])
  }
  const run = gaits.at(-1)![1], sprint = film.now
  film.tell({ action: 'stop' }).still()
  clips.push(['stand', rests], ['stand-other', leans], ['to-other', joined(stretch(film, over, over + CHANGE, rate, foot(over)), rests, leans)], ['from-other', joined(stretch(film, back, back + CHANGE, rate, foot(over)), leans, rests)], ...gaits)
  const stop = (name: string, order: number, until: number, loop: Cut) => {
    // from the last landing of the left foot before the word is given
    let start = 0
    for (let i = Math.floor(order * TICK); !start; i--) if (film.ticks[i].down.l && !film.ticks[i - 1].down.l) start = i / TICK
    let end = order + 1
    while (end < order + 4.3 && end + OVER < until && film.drift(end) > 0.0004) end += 0.05
    clips.push([name, joined(stretch(film, start, end + OVER, rate, foot(start)), loop, rests)])
  }
  stop('stop', halt, rested, walk)
  if (!walking) stop('stop-run', sprint, film.now, run)

  // 2. the first step, once with each foot: the weight goes to the other one first
  const start = (name: string, begin: number) => {
    // it ends at the landing of the left foot that looks most like the beginning of the walk
    const lands = [film.lands(begin + 1.5)]
    lands.push(film.lands(lands[0] + 0.1))
    const end = lands.reduce((x, y) => (apart(film.at(y), walk.list[0]) < 0.95 * apart(film.at(x), walk.list[0]) ? y : x))
    clips.push([name, joined(stretch(film, begin, end, rate, foot(begin)), rests, walk)])
  }
  for (const s of SIDES) {
    const begin = film.now
    film.go(1.2, { stand: { left: s === 'l' ? 0.1 : 0.9 } }).tell({ action: 'walk' }).go(1).strides(begin + 2.1, 2).tell({ action: 'stop' }).still()
    const first = SIDES.reduce((x, y) => (film.ticks.findIndex((q, i) => i > (begin + 1) * TICK && !q.down[x]) <= film.ticks.findIndex((q, i) => i > (begin + 1) * TICK && !q.down[y]) ? x : y))
    start(first === 'l' ? 'start-left' : 'start-right', begin + 0.6)
  }

  const finish = (list: [string, Cut][]) => list.map(([name, c]) => finished(name, /^(start|stop|stairs)/.test(name) ? calmed(c, rate, name === 'stop-run' ? KNEE.run : KNEE.walk) : c, rig))
  if (walking) return finish(clips.filter(([name]) => WALKING.includes(name)))

  // 3. down on the haunches, there, and up again
  const low = film.now
  film.tell({ action: 'crouch' }).go(7)
  let deep = low
  while (deep < low + 2.5 && Math.abs(film.at(deep).place[PELVIS][1] - film.at(low + 3).place[PELVIS][1]) > 0.003) deep += 0.05
  const crouch = stay(film, low + 3, low + 7, slow, foot(low)), up = film.now
  film.tell({ action: 'stop' }).go(3.5)
  clips.push(['crouch-down', joined(stretch(film, low, deep + OVER, rate, foot(low)), rests, crouch)], ['crouch', crouch], ['crouch-up', joined(stretch(film, up, up + 2.4, rate, foot(low)), crouch, rests)])

  // 4. a box from the floor, and the same backwards to put it down
  const grab = film.now
  film.take(BOX.size, BOX.mass).lifted()
  let held = grab + 2
  // the engine lets go of the box as soon as it is up
  while (film.ticks[Math.round((held + 0.1) * TICK)].box && film.drift(held) > 0.0005) held += 0.05
  const lift = stretch(film, grab, held, rate, foot(grab)), begun = joined(lift, rests, { ...rests, list: [lift.list.at(-1)!], gone: [[0, 0, 0]], down: { l: [true], r: [true] } })
  clips.push(['lift', begun], ['put-down', backwards(begun)])

  // 5. stairs
  for (const direction of ['up', 'down']) {
    const own = new Film(who).go(0.5).tell({ action: 'stairs', direction, riser: 0.17, count: 14 })
    // the third stair is climbed as all that follow, and some take their time
    while (own.climbed < STEADY && own.now < 60) own.go(0.1)
    clips.push([`stairs-${direction}`, climb(own, rate)])
  }
  return finish(clips)
}
/** One turn on the stairs, as soon as they are climbed steadily. */
function climb(film: Film, rate: number): Cut {
  const y = film.ticks.map((t) => t.frame.place[PELVIS][1]), total = 14 * film.flight.riser
  return cycle(film, y.findIndex((v) => (v - y[0]) / total >= STEADY) / TICK, rate, film.flight)
}
