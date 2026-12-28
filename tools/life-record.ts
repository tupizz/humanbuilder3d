/**
 * node tools/life-record.ts <wait|turn|behind|hip|cross|face|beside> [group 0-7 or bodies] [seconds]
 *   wait     nothing happens
 *   turn     a ball rolls behind them after a second
 *   behind   everybody keeps both hands behind the back the whole time; on the hips with `hip`, arms folded with `cross`,
 *            a hand at the chin over the other arm with `face`, both arms hanging with `beside`
 * `bodies` is a lean, an average and a heavy person instead of a group.
 * Judges the finished bodies in the clothes they wear and adds one line to out/life/records.jsonl: commit, group, seeds, seconds, what came out, and the command that gives the same again.
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import { bone } from '../src/body/skeleton.ts'
import { cast } from '../src/life/cast.ts'
import { free, WAYS, type Hold } from '../src/life/touch.ts'
import { Wait } from '../src/life/wait.ts'
import { Waiting } from '../src/life/waiting.ts'
import { slip, type Moment } from '../src/motion/analyse.ts'
import { fromQuery } from '../src/person/url.ts'
import { PEOPLE } from './clothes/clay.ts'
import { clothGap } from './cloth-gap.ts'
import { fitted } from './life-clay.ts'
import { figure } from './preview/subjects/learned.ts'
import { outfitOf, wear } from './worn.ts'

/** millimetres into the cloth that nobody sees, and off it that still looks like lying on it */
const INTO = 3, OFF = 8
const [kind = 'wait', group = '0', seconds = '20'] = process.argv.slice(2), SIDES = ['l', 'r'] as const
const HELD: Record<string, Pick<Hold, 'l' | 'r'>> = {
  ...Object.fromEntries((['behind', 'hip', 'cross'] as const).map((w) => [w, { l: { ...free(), [w]: 1 }, r: { ...free(), [w]: 1 } }])),
  face: { l: { ...free(), face: 1 }, r: { ...free(), cross: 1 } }, beside: { l: free(), r: free() },
}
if (!['wait', 'turn', ...Object.keys(HELD)].includes(kind)) throw new Error(`no scenario called ${kind}`)
if (HELD[kind]) {
  const step = Wait.prototype.step
  Wait.prototype.step = function (...given) {
    const moment = step.apply(this, given)
    return { ...moment, hold: { ...HELD[kind], over: kind === 'face' ? 'l' : moment.hold.over } }
  }
}

const members = group === 'bodies' ? cast(0).map((m, i) => ({ ...m, person: fromQuery(PEOPLE[['lean', 'average', 'heavy'][i]]) })) : cast(Number(group))
const bodies = members.map((m) => figure(m.person)), waiting = new Waiting(members, true, undefined, bodies.map(fitted))
const clothes = bodies.map((b) => { const outfit = outfitOf(b); return { put: wear(b, outfit), gap: clothGap(b, outfit) } })
const moments: Moment[][] = members.map(() => []), fast = members.map(() => 0)
/** of each hand and forearm in turn: the gap, where, when, and whether the hand rests on something */
const seen = members.map(() => [[], []] as { hand: number; fore: number; on: string; at: number; way: string }[][])
for (let i = 0; i < 360; i++) waiting.step()
const start = waiting.people.map((p) => p.frame.world.position[bone('pelvis')][1])
for (let i = 0; i < Number(seconds) * 60; i++) {
  if (kind === 'turn' && i === 60) waiting.roll(-1.2, -1.5)
  waiting.step()
  waiting.people.forEach(({ frame, before, mover, life }, k) => {
    moments[k].push({ frame, soles: mover.soles(), clearance: { l: 0, r: 0 }, leg: {} as Moment['leg'] })
    for (const s of SIDES) {
      const from = (f: typeof frame) => f.world.position[bone(`hand_${s}`)].map((v, a) => v - f.world.position[bone('spine_03')][a])
      const was = from(before)
      fast[k] = Math.max(fast[k], Math.hypot(...from(frame).map((v, a) => v - was[a])) * 60)
    }
    if (i % 30) return
    const { hold } = life!['moment']
    clothes[k].gap(clothes[k].put(frame.pose)).forEach((g, n) => seen[k][n].push({ ...g, at: i / 60, way: WAYS.find((w) => hold[SIDES[n]][w] > 0.99) ?? '' }))
  })
}

const round = (v: number, digits = 1) => Number(v.toFixed(digits))
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const people = members.map(({ id, person }, k) => {
  const all = moments[k], turn = all.map((m) => m.frame.angles.pelvis!.turn! * (180 / Math.PI))
  return {
    id, seed: person.seed, age: person.age,
    fell: all.some(({ frame }) => frame.world.position[bone('pelvis')][1] < start[k] - 0.05),
    footSlides: round(slip(all) * 1000), fastestHand: round(fast[k], 2),
    // millimetres from the nearest cloth or bare skin of trunk, legs, head and the other arm, below nothing inside; 50 stands for further away
    hands: seen[k].map((all) => {
      const deep = all.reduce((a, b) => (b.hand < a.hand ? b : a)), resting = all.filter((m) => m.way), off = resting.reduce((a, b) => (b.hand > a.hand ? b : a), { hand: 0, way: '', at: 0 })
      return { into: round(deep.hand), on: deep.on, way: deep.way, at: deep.at, off: round(off.hand), offWay: off.way, offAt: off.at, fore: round(Math.min(...all.map((m) => m.fore))) }
    }),
    hipsTurned: round(Math.max(...turn) - Math.min(...turn)),
  }
})
const record = {
  commit: git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--', 'src', 'tools') ? ' with changes' : ''),
  scenario: kind, group, seconds: Number(seconds),
  passed: people.every((p) => !p.fell && p.footSlides < 1 && p.hands.every((h) => h.into >= -INTO && h.off <= OFF)),
  people, again: `node tools/life-record.ts ${kind} ${group} ${seconds}`,
}
mkdirSync('out/life', { recursive: true })
appendFileSync('out/life/records.jsonl', `${JSON.stringify(record)}\n`)
console.log(JSON.stringify(record, null, 1))
