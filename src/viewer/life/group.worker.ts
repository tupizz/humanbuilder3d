/** One group of people waiting, in a thread of their own: the page only draws the poses it is sent. */
import type { Pose } from '../../body/pose.ts'
import { bone } from '../../body/skeleton.ts'
import type { Member } from '../../life/cast.ts'
import { keyOf, same, type Kept } from '../../life/kept.ts'
import type { Fit } from '../../life/touch.ts'
import { TICK, Waiting } from '../../life/waiting.ts'
import { shared } from '../../motion/files.ts'
import type { Vec3 } from '../../person/vec.ts'
import { kept, version } from './store.ts'

/** What is drawn of one person: `head` in the frame they move in, `looking` at the ball or at one of the others by number. */
export interface Shot { pose: Pose; breath: number; head: Vec3; looking?: 'ball' | number; resting?: string; feet: [number, number] }
export interface Tick { time: number; ball: { at: [number, number]; velocity: [number, number] }; people: Shot[]; cost: { life: number; move: number } }
/** `from`: seconds they have already waited when first seen */
export interface Start { members: Member[]; alive: boolean; from: number; dressed: boolean; measuring: boolean }
/** `first`: a group from its start, whatever had been asked for before; `missing`: why nobody can take a step */
export type Sent = { ticks: Tick[]; first?: true; missing?: string } | { who: number; unknown?: string }
export type Told = { start: Start } | { more: number } | { roll: [number, number] } | { who: number; fit: Fit } | { who: number; mark: number[] }

const HEAD = bone('head')
let start: Start, waiting: Waiting | undefined, known: (Kept | undefined)[] = []
/** the fits the page made, by person, and who lies by one already */
const made = new Map<number, Fit>()
let had: boolean[] = []

const tick = (w: Waiting): Tick => ({
  time: w.time,
  ball: { at: [...w.ball.at], velocity: [...w.ball.velocity] },
  people: w.people.map((p) => {
    const looking = p.life?.now.looking, other = w.people.findIndex(({ id }) => id === looking)
    return {
      pose: { rotations: p.frame.pose.rotations, translation: p.frame.pose.translation }, breath: p.frame.breath, head: p.frame.world.position[HEAD] as Vec3,
      looking: looking === 'ball' ? looking : other < 0 ? undefined : other, resting: p.life?.now.resting, feet: w.feet(p),
    }
  }),
  cost: { ...w.cost },
})
const further = (w: Waiting) => (w.step(), tick(w))

async function begin() {
  const { members, alive, from, dressed, measuring } = start
  const curves = shared().bring('walk').then(() => undefined, (why: Error) => why.message)
  known = await Promise.all(members.map((m) => (alive ? kept(keyOf(m.person, dressed)) : undefined)))
  const missing = await curves, fits = members.map((_, i) => made.get(i) ?? known[i]?.fit)
  had = fits.map(Boolean)
  const w = new Waiting(members, alive, measuring ? () => performance.now() : undefined, fits as Fit[])
  w.people.forEach(({ life }, i) => had[i] || life?.loose())
  while (w.time < from - TICK / 2) w.step()
  postMessage({ ticks: [tick(w), further(w)], first: true, missing } satisfies Sent)
  waiting = w
}

self.onmessage = ({ data }: MessageEvent<Told>) => {
  if ('start' in data) {
    start = data.start
    return void begin()
  }
  if ('fit' in data) {
    made.set(data.who, data.fit)
    if (!waiting) return
    if (!had[data.who]) {
      had[data.who] = true
      waiting.people[data.who].life?.hands(data.fit)
    } else {
      // what was kept is of another body
      waiting = undefined
      void begin()
    }
    return
  }
  if ('mark' in data) {
    const { who, mark } = data, own = known[who]
    return void version.then((v) => postMessage((own && same(own.mark, mark) ? { who } : { who, unknown: v }) satisfies Sent))
  }
  if (!waiting) return
  if ('roll' in data) waiting.roll(...data.roll)
  else postMessage({ ticks: Array.from({ length: data.more }, () => further(waiting!)) } satisfies Sent)
}
