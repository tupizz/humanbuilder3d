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
import { here, slip, type Moment } from '../src/motion/analyse.ts'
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
const bodies = members.map((m) => figure(m.person)), outfits = bodies.map(outfitOf), waiting = new Waiting(members, true, undefined, bodies.map((b, k) => fitted(b, outfits[k])), here)
const clothes = bodies.map((b, k) => ({ put: wear(b, outfits[k]), gap: clothGap(b, outfits[k]) }))
const moments: Moment[][] = members.map(() => []), paths = members.map(() => [[], []] as number[][][])
/** of each hand and forearm in turn: the gap, where, when, and whether the hand rests on something */
const seen = members.map(() => [[], []] as { hand: number; off: number; fore: number; on: string; at: number; way: string }[][])
const lately: string[][] = members.map(() => ['', ''])
for (let i = 0; i < 360; i++) waiting.step()
const start = waiting.people.map((p) => p.frame.world.position[bone('pelvis')][1])
for (let i = 0; i < Number(seconds) * 60; i++) {
  if (kind === 'turn' && i === 60) waiting.roll(-1.2, -1.5)
  waiting.step()
  waiting.people.forEach(({ frame, mover, life }, k) => {
    moments[k].push({ frame, soles: mover.soles(), clearance: { l: 0, r: 0 }, leg: {} as Moment['leg'] })
    if (i % 2 === 0) SIDES.forEach((s, n) => {
      const at = (b: string) => frame.world.position[bone(b)], [a, b, c, hand] = [at('upperarm_l'), at('upperarm_r'), at('neck_01'), at(`hand_${s}`)]
      paths[k][n].push(hand.map((v, x) => v - (a[x] + b[x] + c[x]) / 3))
    })
    if (i % 30) return
    const { hold } = life!['moment'], full = SIDES.map((s) => WAYS.find((w) => hold[s][w] > 0.99) ?? '')
    clothes[k].gap(clothes[k].put(frame.pose)).forEach((g, n) => {
      // at rest: there for half a second already, and the other hand too where one holds the other
      const way = full[n] === lately[k][n] && (full[n] === full[1 - n] || !['front', 'behind'].includes(full[n])) ? full[n] : '', under = hold.over !== SIDES[n]
      // behind, the hand below lies on the back; the one on top hangs from it by the wrist, as both do in front
      seen[k][n].push({ hand: g.hand, on: g.on, fore: g.fore, off: way === 'behind' && under ? g.worn : way === 'behind' || way === 'front' ? g.held : g.hand, at: i / 60, way })
    })
    lately[k] = full
  })
}

/** Metres a second, by the ruler of tools/base-espera/stays.py: 30 times a second, against shoulders and neck, without what is faster than 10 Hz. */
function fastest(path: number[][]): number {
  const weights = [-2, -1, 0, 1, 2].map((d) => Math.exp(-0.5 * (d / 0.3975) ** 2)), sum = weights.reduce((a, b) => a + b)
  const soft = path.slice(2, -2).map((_, i) => [0, 1, 2].map((x) => weights.reduce((t, w, d) => t + w * path[i + d][x], 0) / sum))
  return soft.slice(2).reduce((most, p, i) => Math.max(most, Math.hypot(...p.map((v, x) => v - soft[i][x])) * 15), 0)
}

const round = (v: number, digits = 1) => Number(v.toFixed(digits))
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const people = members.map(({ id, person }, k) => {
  const all = moments[k], turn = all.map((m) => m.frame.angles.pelvis!.turn! * (180 / Math.PI))
  return {
    id, seed: person.seed, age: person.age,
    fell: all.some(({ frame }) => frame.world.position[bone('pelvis')][1] < start[k] - 0.05),
    footSlides: round(slip(all) * 1000), fastestHand: round(Math.max(...paths[k].map(fastest)), 2),
    // millimetres from the nearest cloth or bare skin of trunk, legs, head and the other arm, below nothing inside; 50 stands for further away; `well` of the looks at a resting hand find it within both limits
    hands: seen[k].map((all) => {
      const deep = all.reduce((a, b) => (b.hand < a.hand ? b : a)), resting = all.filter((m) => m.way), off = resting.reduce((a, b) => (b.off > a.off ? b : a), { off: 0, way: '', at: 0 })
      return { into: round(deep.hand), on: deep.on, way: deep.way, at: deep.at, off: round(off.off), offWay: off.way, offAt: off.at, rests: resting.length, well: resting.filter((m) => m.hand >= -INTO && m.off <= OFF).length, fore: round(Math.min(...all.map((m) => m.fore))) }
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
